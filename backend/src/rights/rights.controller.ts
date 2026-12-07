import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { DbService } from '../database/db.service.js';
import { blank, ci } from '../common/dotnet-json.js';
import { Require } from '../auth/auth.decorators.js';

const ok = (message: string, extra: object = {}) => ({ isSuccess: true, message, ...extra });
const bad = (message: string) => ({ isSuccess: false, message });
const err = (e: any) => bad('Error: ' + (e?.message ?? e));

const RIGHT_SQL = `SELECT Id AS id, RightName AS rightName, RightIdentifier AS rightIdentifier, Description AS description,
  IsActive AS isActive, CreatedAt AS createdAt FROM Rights`;

@Controller('api/Rights')
export class RightsController {
  constructor(private readonly db: DbService) {}

  @Require('RIGHTS', 'view')
  @Get('list')
  async list() {
    try {
      return ok('Rights retrieved successfully', { result: await this.db.query('gymkhana', RIGHT_SQL) });
    } catch (e) {
      return err(e);
    }
  }

  @Require('RIGHTS', 'view')
  @Get(':id')
  async byId(@Param('id', ParseIntPipe) id: number) {
    try {
      const rows = await this.db.query('gymkhana', `${RIGHT_SQL} WHERE Id = @id`, { id });
      return rows.length ? ok('Right retrieved successfully', { result: rows[0] }) : bad('Right not found');
    } catch (e) {
      return err(e);
    }
  }

  @Require('RIGHTS', 'create')
  @Post('create')
  @HttpCode(200)
  async create(@Body() body: any) {
    const b = ci(body);
    try {
      if (blank(b.rightname) || blank(b.rightidentifier)) return bad('Right name and identifier are required');
      const ident = String(b.rightidentifier).toUpperCase();
      if ((await this.db.query('gymkhana', 'SELECT 1 x FROM Rights WHERE UPPER(RightIdentifier) = @i', { i: ident })).length)
        return bad('Right identifier already exists');
      const rows = await this.db.query(
        'gymkhana',
        `INSERT INTO Rights (RightName, RightIdentifier, Description, IsActive, CreatedAt, UpdatedAt)
         OUTPUT INSERTED.Id AS id VALUES (@n, @i, @d, 1, GETDATE(), GETDATE())`,
        { n: String(b.rightname), i: ident, d: b.description ?? null },
      );
      return ok('Right created successfully', { rightId: rows[0].id });
    } catch (e) {
      return err(e);
    }
  }

  @Require('RIGHTS', 'edit')
  @Put('update/:id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    const b = ci(body);
    try {
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM Rights WHERE Id = @id', { id })).length) return bad('Right not found');
      const sets: string[] = [];
      const p: Record<string, any> = { id };
      if (!blank(b.rightidentifier)) {
        const ident = String(b.rightidentifier).toUpperCase();
        if ((await this.db.query('gymkhana', 'SELECT 1 x FROM Rights WHERE UPPER(RightIdentifier) = @i AND Id <> @id', { i: ident, id })).length)
          return bad('Right identifier already exists');
        sets.push('RightIdentifier = @i'); p.i = ident;
      }
      if (!blank(b.rightname)) { sets.push('RightName = @n'); p.n = String(b.rightname); }
      if (!blank(b.description)) { sets.push('Description = @d'); p.d = String(b.description); }
      if (b.isactive != null) { sets.push('IsActive = @a'); p.a = b.isactive ? 1 : 0; }
      sets.push('UpdatedAt = GETDATE()');
      await this.db.query('gymkhana', `UPDATE Rights SET ${sets.join(', ')} WHERE Id = @id`, p);
      return ok('Right updated successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('RIGHTS', 'delete')
  @Delete('delete/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.db.query('gymkhana', 'SELECT 1 x FROM Rights WHERE Id = @id', { id })).length) return bad('Right not found');
      if ((await this.db.query('gymkhana', 'SELECT 1 x FROM UserRoleRights WHERE RightId = @id', { id })).length)
        return bad('Cannot delete right. It is assigned to roles/users.');
      await this.db.query('gymkhana', 'DELETE FROM Rights WHERE Id = @id', { id });
      return ok('Right deleted successfully');
    } catch (e) {
      return err(e);
    }
  }

  @Require('RIGHTS', 'edit')
  @Put('toggle-status/:id')
  async toggle(@Param('id', ParseIntPipe) id: number) {
    try {
      const rows = await this.db.query('gymkhana', 'SELECT IsActive FROM Rights WHERE Id = @id', { id });
      if (!rows.length) return bad('Right not found');
      const next = !rows[0].IsActive;
      await this.db.query('gymkhana', 'UPDATE Rights SET IsActive = @a, UpdatedAt = GETDATE() WHERE Id = @id', { a: next ? 1 : 0, id });
      return ok(next ? 'Right activated' : 'Right deactivated');
    } catch (e) {
      return err(e);
    }
  }
}
