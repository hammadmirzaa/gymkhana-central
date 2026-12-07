import { Body, Delete, Get, HttpCode, Post, Put, Param, ParseIntPipe, Query } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { BaseResponse } from '../common/base-response.js';
import { Act } from '../auth/auth.decorators.js';
import { localNow } from '../common/dotnet-json.js';

/**
 * Port of the old BaseCrudController<TEntity>: GET list (optional paging) / GET {id} / POST / PUT {id} / DELETE {id} / GET count.
 * A subclass supplies the entity key and the @Controller path; every route answers HTTP 200 with a responseCode inside.
 */
export abstract class BaseCrud {
  protected abstract entity: string;
  protected abstract repo: EntityRepo;

  private get idCol() {
    const d = this.repo.desc(this.entity);
    return this.repo.col(this.entity, d.props.find((p) => p.pascal === 'Id') ? 'Id' : d.key[0]);
  }
  private get hasSoftDelete() {
    return this.repo.desc(this.entity).props.some((p) => p.pascal === 'IsDeleted');
  }
  private live() {
    return this.hasSoftDelete ? `${this.repo.col(this.entity, 'IsDeleted')} = 0` : undefined;
  }
  private has(name: string) {
    return this.repo.desc(this.entity).props.some((p) => p.pascal === name);
  }

  @Act('view')
  @Get()
  async getAll(@Query('page') page = '0', @Query('pageSize') pageSize = '0') {
    try {
      const where = this.live();
      const total = await this.repo.count(this.entity, where);
      const p = Number(page) || 0, ps = Number(pageSize) || 0;
      if (p > 0 && ps > 0) {
        const all = await this.repo.list(this.entity, { where });
        return BaseResponse.success({ totalRecords: total, page: p, pageSize: ps, data: all.slice((p - 1) * ps, p * ps) }, `Records loaded. Total: ${total}`);
      }
      return BaseResponse.success(await this.repo.list(this.entity, { where }), `Records loaded. Total: ${total}`);
    } catch (e) {
      return BaseResponse.error('Failed to load records: ' + (e as any).message);
    }
  }

  @Act('view')
  @Get('count')
  async count() {
    try {
      return BaseResponse.success({ count: await this.repo.count(this.entity, this.live()) }, 'Count retrieved.');
    } catch (e) {
      return BaseResponse.error('Failed to get count: ' + (e as any).message);
    }
  }

  @Act('view')
  @Get(':id')
  async get(@Param('id', ParseIntPipe) id: number) {
    try {
      if (id <= 0) return BaseResponse.badRequest('Invalid ID.');
      const row = await this.repo.first(this.entity, `${this.idCol} = @id`, { id });
      if (!row || (this.hasSoftDelete && (row as any).isDeleted)) return BaseResponse.notFound('Record not found.');
      return BaseResponse.success(row, 'Record retrieved.');
    } catch (e) {
      return BaseResponse.error('Failed to retrieve record: ' + (e as any).message);
    }
  }

  @Act('create')
  @Post()
  @HttpCode(200)
  async create(@Body() body: any) {
    try {
      if (!body || typeof body !== 'object') return BaseResponse.badRequest('Invalid request payload.');
      const now = localNow();
      const force: Record<string, unknown> = {};
      if (this.has('CreatedAt')) force.CreatedAt = now;
      if (this.has('UpdatedAt')) force.UpdatedAt = now;
      if (this.hasSoftDelete) force.IsDeleted = false;
      return BaseResponse.success(await this.repo.insert(this.entity, body, force), 'Record created successfully.');
    } catch (e) {
      return BaseResponse.error('Failed to create record: ' + (e as any).message);
    }
  }

  @Act('edit')
  @Put(':id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    try {
      if (id <= 0) return BaseResponse.badRequest('Invalid ID.');
      if (!body || typeof body !== 'object') return BaseResponse.badRequest('Invalid request payload.');
      const existing: any = await this.repo.first(this.entity, `${this.idCol} = @id`, { id });
      if (!existing || (this.hasSoftDelete && existing.isDeleted)) return BaseResponse.notFound('Record not found.');
      const force: Record<string, unknown> = {};
      if (this.has('UpdatedAt')) force.UpdatedAt = localNow();
      // everything except the column we look the record up by
      const d = this.repo.desc(this.entity);
      const keyProp = d.props.find((p) => p.pascal === 'Id') ?? d.props.find((p) => p.pascal === d.key[0])!;
      const only = d.props.filter((p) => p !== keyProp).map((p) => p.pascal);
      return BaseResponse.success(await this.repo.update(this.entity, `${this.idCol} = @id`, { id }, body, force, only), 'Record updated successfully.');
    } catch (e) {
      return BaseResponse.error('Failed to update record: ' + (e as any).message);
    }
  }

  @Act('delete')
  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (id <= 0) return BaseResponse.badRequest('Invalid ID.');
      const existing = await this.repo.first(this.entity, `${this.idCol} = @id`, { id });
      if (!existing) return BaseResponse.notFound('Record not found.');
      if (this.hasSoftDelete) {
        await this.repo.update(this.entity, `${this.idCol} = @id`, { id }, {}, { IsDeleted: true, UpdatedAt: localNow() }, ['IsDeleted', 'UpdatedAt']);
        return BaseResponse.success('OK', 'Record deleted (soft).');
      }
      await this.repo.remove(this.entity, `${this.idCol} = @id`, { id });
      return BaseResponse.success('OK', 'Record deleted successfully.');
    } catch (e) {
      return BaseResponse.error('Failed to delete record: ' + (e as any).message);
    }
  }
}
