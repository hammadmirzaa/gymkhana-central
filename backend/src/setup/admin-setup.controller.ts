import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci, localNow } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { Act, LoggedIn, Public, Require, RightFor } from '../auth/auth.decorators.js';
import { config } from '../config.js';

const msg = (e: any) => String(e?.message ?? e);
/** Entity as the old LogService stored it: PascalCase property names. */
const pascal = (repo: EntityRepo, key: string, row: any) => {
  const out: any = {};
  for (const p of repo.desc(key).props) out[p.pascal] = row[p.json];
  return out;
};
/** Log entries come back typed as the entity (camelCase JSON) or as an empty TblLog, like the old endpoints. */
const logsAs = (repo: EntityRepo, key: string | null, logs: any[]) =>
  logs.map((l) => ({
    tableId: l.tableId, action: l.action, performedAt: l.performedAt,
    data: key ? (() => { const b = ci(l.data); const o: any = {}; for (const p of repo.desc(key).props) o[p.json] = b[p.pascal.toLowerCase()] ?? null; return o; })() : { id: 0, tableId: null, logDescription: null },
  }));
const noContent = (m = 'No content found') => BaseResponse.fail(204, m);

// ----------------------------------------------------------------- Banks
@RightFor('BANK')
@Controller('api/ManageBanks')
export class ManageBanksController {
  constructor(private repo: EntityRepo, private db: DbService, private audit: AuditService) {}

  @Act('view') @Get('get-all-banks')
  async all() {
    try { const l = await this.repo.list('gymkhana.Bank'); return l.length ? BaseResponse.success(l) : noContent(); } catch (e) { return BaseResponse.error(msg(e)); }
  }
  @Act('view') @Get('get-bank/:id')
  async one(@Param('id', ParseIntPipe) id: number) {
    try { const b = await this.repo.first('gymkhana.Bank', '[id] = @id', { id }); return b ? BaseResponse.success(b) : BaseResponse.notFound('Bank not found with the specified ID.'); } catch (e) { return BaseResponse.error(msg(e)); }
  }
  @Act('view') @Get('get-bank-logs')
  async logs() {
    try { const l = await this.audit.getLogs(LogTable.Banks); return l.length ? BaseResponse.success(logsAs(this.repo, 'gymkhana.Bank', l), 'Bank logs retrieved successfully.') : noContent('No logs found for banks.'); } catch (e) { return BaseResponse.error(msg(e)); }
  }
  @Act('view') @Get('get-bank-logs/:id')
  async logsById(@Param('id', ParseIntPipe) id: number) {
    try { const l = await this.audit.getLogs(LogTable.Banks, String(id)); return l.length ? BaseResponse.success(logsAs(this.repo, 'gymkhana.Bank', l), `Bank logs for ID ${id} retrieved successfully.`) : noContent(`No logs found for bank with ID ${id}.`); } catch (e) { return BaseResponse.error(msg(e)); }
  }
  @Act('create') @Post('create-bank') @HttpCode(200)
  async save(@Body() body: any) {
    try {
      if (!body) return BaseResponse.badRequest('Bank data is required.');
      const b = ci(body);
      const id = Number(b.id) || 0, isNew = id === 0;
      if (isNew) {
        if (blank(b.bankname)) return BaseResponse.badRequest('Bank name is required.');
        if (blank(b.glcode)) return BaseResponse.badRequest('GL Code is required.');
      }
      let result: any;
      if (isNew) result = await this.repo.insert('gymkhana.Bank', body);
      else {
        if (!(await this.repo.exists('gymkhana.Bank', '[id] = @id', { id }))) return BaseResponse.notFound('Bank not found.');
        result = await this.repo.update('gymkhana.Bank', '[id] = @id', { id }, body);
      }
      await this.audit.log(LogTable.Banks, pascal(this.repo, 'gymkhana.Bank', result), isNew ? 'Added Bank' : 'Updated Bank');
      return BaseResponse.success(result, isNew ? 'Bank added successfully.' : 'Bank updated successfully.');
    } catch (e) { return BaseResponse.error('Failed to save bank: ' + msg(e)); }
  }
  @Act('delete') @Delete('delete-bank/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (id <= 0) return BaseResponse.badRequest('A valid Bank ID is required.');
      const bank: any = await this.repo.first('gymkhana.Bank', '[id] = @id', { id });
      if (!bank) return BaseResponse.notFound('Bank not found.');
      const used = await this.db.query('gymkhana', 'SELECT TOP 1 1 AS x FROM payments WHERE gl_code = @g', { g: String(bank.id) });
      if (used.length) return BaseResponse.fail(409, 'Cannot delete bank as it is associated with existing payments.');
      await this.repo.remove('gymkhana.Bank', '[id] = @id', { id });
      await this.audit.log(LogTable.Banks, pascal(this.repo, 'gymkhana.Bank', bank), 'Deleted Bank');
      return BaseResponse.success('Bank deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete bank: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------- Member types
@RightFor('MEMBERTYPE')
@Controller('api/MemberTypes')
export class MemberTypesController {
  constructor(private repo: EntityRepo, private audit: AuditService) {}

  @Act('view') @Get('get-all-member-types')
  async all() {
    try {
      const l = await this.repo.list('gymkhana.MemberType', { orderBy: '[member_id] DESC' });
      return l.length ? BaseResponse.success(l, 'Member types retrieved successfully.') : noContent('No member types found.');
    } catch (e) { return BaseResponse.error('Failed to retrieve member types: ' + msg(e)); }
  }
  @Act('view') @Get('get-member-type')
  async one(@Query('id') id: string) {
    try { const m = await this.repo.first('gymkhana.MemberType', `${this.repo.col('gymkhana.MemberType', 'Id')} = @id`, { id: Number(id) || 0 }); return m ? BaseResponse.success(m, 'Member type retrieved successfully.') : noContent('Member type not found.'); } catch (e) { return BaseResponse.error('Failed to retrieve member type: ' + msg(e)); }
  }
  @Act('view') @Get('get-membertype-logs')
  async logs() {
    try { const l = await this.audit.getLogs(LogTable.MemberTypes); return l.length ? BaseResponse.success(logsAs(this.repo, null, l), 'Member type logs retrieved successfully.') : noContent('No logs found for member types.'); } catch (e) { return BaseResponse.error('Failed to retrieve member type logs: ' + msg(e)); }
  }
  @Act('view') @Get('get-membertype-logs-by-id/:id')
  async logsById(@Param('id', ParseIntPipe) id: number) {
    try { const l = await this.audit.getLogs(LogTable.MemberTypes, String(id)); return l.length ? BaseResponse.success(logsAs(this.repo, null, l), 'Member type logs retrieved successfully.') : noContent('No logs found for this member type.'); } catch (e) { return BaseResponse.error('Failed to retrieve member type logs: ' + msg(e)); }
  }
  @Act('create') @Post('create-member-type') @HttpCode(200)
  async save(@Body() body: any) {
    const b = ci(body);
    const id = Number(b.id) || 0;
    try {
      let existing: any = null;
      if (id > 0) {
        existing = await this.repo.first('gymkhana.MemberType', '[id] = @id', { id });
        if (!existing) return noContent('Member type not found for update.');
        await this.repo.update('gymkhana.MemberType', '[id] = @id', { id }, body, { MemberId: existing.memberId });
        existing = await this.repo.first('gymkhana.MemberType', '[id] = @id', { id });
        await this.audit.log(LogTable.MemberTypes, pascal(this.repo, 'gymkhana.MemberType', existing), 'Updated Member Type');
      } else {
        const max = (await this.repo.list<any>('gymkhana.MemberType', { where: "[member_id] <> ''" })).map((r) => r.memberId as string).filter(Boolean).sort().pop();
        const n = max === undefined ? NaN : parseInt(max, 10);
        const next = Number.isNaN(n) ? '01' : n + 1 < 10 ? '0' + (n + 1) : String(n + 1);
        await this.repo.insert('gymkhana.MemberType', body, { MemberId: next });
        await this.audit.log(LogTable.MemberTypes, body, 'Created Member Type');
      }
      // The old code returned the record whose MemberId equals the *posted* MemberId (null for a new type) - kept as is.
      const data = existing ?? (blank(b.memberid) ? null : await this.repo.first('gymkhana.MemberType', '[member_id] = @m', { m: String(b.memberid) }));
      return BaseResponse.success(data, `Member type ${existing ? 'updated' : 'created'} successfully.`);
    } catch (e) { return BaseResponse.error(`Failed to ${id > 0 ? 'update' : 'create'} member type: ` + msg(e)); }
  }
  @Act('delete') @Delete('delete-member-type/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists('gymkhana.MemberType', '[id] = @id', { id }))) return noContent('Member type not found for deletion.');
      await this.repo.remove('gymkhana.MemberType', '[id] = @id', { id });
      const r = BaseResponse.success<any>(null, 'Member type deleted successfully.');
      return r;
    } catch (e) { return BaseResponse.error('Failed to delete member type: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------- Professions (real HTTP status codes, as before)
@RightFor('PROFESSION')
@Controller('api/Professions')
export class ProfessionsController {
  constructor(private repo: EntityRepo) {}
  private send(res: Response, status: number, body: object) { res.status(status); return body; }

  @Act('view') @Get()
  async all(@Query('includeDeleted') inc = 'false') {
    const withDeleted = String(inc).toLowerCase() === 'true';
    return { isSuccess: true, data: await this.repo.list('gymkhana.Profession', { where: withDeleted ? undefined : '[IsDeleted] = 0', orderBy: '[Name]' }) };
  }
  @Act('view') @Get(':id')
  async one(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    const p = await this.repo.first('gymkhana.Profession', '[Id] = @id', { id });
    return p ? { isSuccess: true, data: p } : this.send(res, 404, { isSuccess: false, message: 'Profession not found.' });
  }
  @Act('create') @Post() @HttpCode(200)
  async create(@Body() body: any, @Res({ passthrough: true }) res: Response) {
    const b = ci(body);
    if (blank(b.name)) return this.send(res, 400, { isSuccess: false, message: 'Name is required.' });
    const name = String(b.name).trim();
    if (await this.repo.exists('gymkhana.Profession', '[Name] = @n AND [IsDeleted] = 0', { n: name })) return this.send(res, 409, { isSuccess: false, message: 'Profession already exists.' });
    const now = localNow();
    const row = await this.repo.insert('gymkhana.Profession', {}, { Name: name, IsActive: b.isactive ?? true, IsDeleted: false, CreatedAt: now, UpdatedAt: now });
    return { isSuccess: true, message: 'Created', data: row };
  }
  @Act('edit') @Put(':id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Res({ passthrough: true }) res: Response) {
    const b = ci(body);
    if (!body) return this.send(res, 400, { isSuccess: false, message: 'Invalid request.' });
    if (!(await this.repo.exists('gymkhana.Profession', '[Id] = @id', { id }))) return this.send(res, 404, { isSuccess: false, message: 'Profession not found.' });
    const force: Record<string, unknown> = { UpdatedAt: localNow() };
    const only = ['UpdatedAt'];
    if (!blank(b.name)) {
      const n = String(b.name).trim();
      if (await this.repo.exists('gymkhana.Profession', '[Id] <> @id AND [Name] = @n AND [IsDeleted] = 0', { id, n })) return this.send(res, 409, { isSuccess: false, message: 'Another profession with same name already exists.' });
      force.Name = n; only.push('Name');
    }
    if (b.isactive !== undefined && b.isactive !== null) { force.IsActive = !!b.isactive; only.push('IsActive'); }
    return { isSuccess: true, message: 'Updated', data: await this.repo.update('gymkhana.Profession', '[Id] = @id', { id }, {}, force, only) };
  }
  @Act('delete') @Delete(':id/hard')
  async hard(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    if (!(await this.repo.exists('gymkhana.Profession', '[Id] = @id', { id }))) return this.send(res, 404, { isSuccess: false, message: 'Profession not found.' });
    await this.repo.remove('gymkhana.Profession', '[Id] = @id', { id });
    return { isSuccess: true, message: 'Permanently deleted' };
  }
  @Act('delete') @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    if (!(await this.repo.exists('gymkhana.Profession', '[Id] = @id', { id }))) return this.send(res, 404, { isSuccess: false, message: 'Profession not found.' });
    await this.repo.update('gymkhana.Profession', '[Id] = @id', { id }, {}, { IsDeleted: true, IsActive: false, UpdatedAt: localNow() }, ['IsDeleted', 'IsActive', 'UpdatedAt']);
    return { isSuccess: true, message: 'Deleted' };
  }
}

// ----------------------------------------------------------------- Application types
const appDto = (r: any) => ({ id: r.id, applicationName: r.applicationName, isActive: r.isActive, createdAt: r.createdAt, updatedAt: r.updatedAt });
const ok = (message: string, extra: object = {}) => ({ isSuccess: true, message, ...extra });
const bad = (message: string, extra: object = {}) => ({ isSuccess: false, message, ...extra });

@Controller('api/ApplicationTypes')
export class ApplicationTypesController {
  constructor(private repo: EntityRepo, private db: DbService) {}
  private live = '[IsDeleted] = 0';

  // Read lists feed the user/role screens, so any signed-in user may read them; changing them needs SETTINGS.
  @LoggedIn() @Get('All-List')
  async all() {
    try { const l = (await this.repo.list('gymkhana.ApplicationType', { where: this.live, orderBy: '[ApplicationName]' })).map(appDto); return ok('Application types retrieved successfully', { result: l, totalCount: l.length }); } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @LoggedIn() @Get('active-list')
  async active() {
    try { const l = (await this.repo.list('gymkhana.ApplicationType', { where: `${this.live} AND [IsActive] = 1`, orderBy: '[ApplicationName]' })).map(appDto); return ok('Active application types retrieved successfully', { result: l, totalCount: l.length }); } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @LoggedIn() @Get('with-stats')
  async stats() {
    try {
      const l = await this.repo.list<any>('gymkhana.ApplicationType', { where: this.live, orderBy: '[ApplicationName]' });
      const result = [];
      for (const a of l) {
        const u = (await this.db.query('gymkhana', 'SELECT COUNT(*) n FROM users WHERE application_id = @i', { i: a.id }))[0].n;
        const r = (await this.db.query('gymkhana', 'SELECT COUNT(*) n FROM roles WHERE application_id = @i', { i: a.id }))[0].n;
        result.push({ ...appDto(a), userCount: u, roleCount: r });
      }
      return ok('Application types with stats retrieved successfully', { result, totalCount: result.length });
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @LoggedIn() @Get('By-Id/:id')
  async one(@Param('id', ParseIntPipe) id: number) {
    try { const r = await this.repo.first('gymkhana.ApplicationType', `[Id] = @id AND ${this.live}`, { id }); return r ? ok('Application type retrieved successfully', { result: appDto(r) }) : bad('Application type not found'); } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Require('SETTINGS', 'create') @Post('create') @HttpCode(200)
  async create(@Body() body: any) {
    const b = ci(body);
    try {
      if (blank(b.applicationname)) return bad('Application name is required');
      const n = String(b.applicationname).trim();
      if (await this.repo.exists('gymkhana.ApplicationType', `LOWER([ApplicationName]) = LOWER(@n) AND ${this.live}`, { n })) return bad('Application type with this name already exists');
      const now = localNow();
      const r = await this.repo.insert('gymkhana.ApplicationType', {}, { ApplicationName: n, IsActive: true, IsDeleted: false, CreatedAt: now, UpdatedAt: now });
      return ok('Application type created successfully', { result: appDto(r) });
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Require('SETTINGS', 'edit') @Put('update/:id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    const b = ci(body);
    try {
      if (!body) return bad('Invalid request');
      if (!(await this.repo.exists('gymkhana.ApplicationType', `[Id] = @id AND ${this.live}`, { id }))) return bad('Application type not found');
      const force: Record<string, unknown> = { UpdatedAt: localNow() }; const only = ['UpdatedAt'];
      if (!blank(b.applicationname)) {
        const n = String(b.applicationname).trim();
        if (await this.repo.exists('gymkhana.ApplicationType', `LOWER([ApplicationName]) = LOWER(@n) AND [Id] <> @id AND ${this.live}`, { n, id })) return bad('Application type with this name already exists');
        force.ApplicationName = n; only.push('ApplicationName');
      }
      if (b.isactive !== undefined && b.isactive !== null) { force.IsActive = !!b.isactive; only.push('IsActive'); }
      const r = await this.repo.update('gymkhana.ApplicationType', '[Id] = @id', { id }, {}, force, only);
      return ok('Application type updated successfully', { result: appDto(r) });
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Require('SETTINGS', 'delete') @Delete('delete/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists('gymkhana.ApplicationType', `[Id] = @id AND ${this.live}`, { id }))) return bad('Application type not found');
      const usedInUsers = (await this.db.query('gymkhana', 'SELECT TOP 1 1 x FROM users WHERE application_id = @i', { i: id })).length > 0;
      const usedInRoles = (await this.db.query('gymkhana', 'SELECT TOP 1 1 x FROM roles WHERE application_id = @i', { i: id })).length > 0;
      if (usedInUsers || usedInRoles) return bad('Cannot delete. This application type is being used in Users or Roles.', { usedInUsers, usedInRoles });
      await this.repo.update('gymkhana.ApplicationType', '[Id] = @id', { id }, {}, { IsDeleted: true, IsActive: false, UpdatedAt: localNow() }, ['IsDeleted', 'IsActive', 'UpdatedAt']);
      return ok('Application type deleted successfully');
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Require('SETTINGS', 'edit') @Put('toggle-status/:id')
  async toggle(@Param('id', ParseIntPipe) id: number) {
    try {
      const r: any = await this.repo.first('gymkhana.ApplicationType', `[Id] = @id AND ${this.live}`, { id });
      if (!r) return bad('Application type not found');
      const next = !r.isActive;
      await this.repo.update('gymkhana.ApplicationType', '[Id] = @id', { id }, {}, { IsActive: next, UpdatedAt: localNow() }, ['IsActive', 'UpdatedAt']);
      return ok(next ? 'Application type activated successfully' : 'Application type deactivated successfully', { isActive: next });
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------- Cancel reasons (kitchen / restaurant, Hotel database)
const crDto = (r: any) => ({ id: r.id, reasonDescription: r.reasonDescription, isActive: r.isActive, createdAt: r.createdAt, updatedAt: r.updatedAt });

@RightFor('CANCEL_REASON')
@Controller('api/CancelReasons')
export class CancelReasonsController {
  constructor(private repo: EntityRepo) {}
  private K = 'hotel.CancelReason';

  @Act('view') @Get('All-List')
  async all() {
    try { const l = (await this.repo.list(this.K, { orderBy: '[ReasonDescription]' })).map(crDto); return ok('Cancel reasons retrieved successfully', { result: l, totalCount: l.length }); } catch (e) { return bad('Error: ' + msg(e)); }
  }
  // The restaurant/kitchen screens read the active list when cancelling an order.
  @LoggedIn() @Get('active-list')
  async active() {
    try { const l = (await this.repo.list(this.K, { where: '[IsActive] = 1', orderBy: '[ReasonDescription]' })).map(crDto); return ok('Active cancel reasons retrieved successfully', { result: l, totalCount: l.length }); } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Act('view') @Get('By-Id/:id')
  async one(@Param('id', ParseIntPipe) id: number) {
    try { const r = await this.repo.first(this.K, '[Id] = @id', { id }); return r ? ok('Cancel reason retrieved successfully', { result: crDto(r) }) : bad('Cancel reason not found'); } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Act('create') @Post('create') @HttpCode(200)
  async create(@Body() body: any) {
    const b = ci(body);
    try {
      if (blank(b.reasondescription)) return bad('ReasonDescription is required');
      const n = String(b.reasondescription).trim();
      if (await this.repo.exists(this.K, 'LOWER([ReasonDescription]) = LOWER(@n)', { n })) return bad('Cancel reason already exists');
      const now = localNow();
      return ok('Cancel reason created successfully', { result: crDto(await this.repo.insert(this.K, {}, { ReasonDescription: n, IsActive: true, CreatedAt: now, UpdatedAt: now })) });
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Act('edit') @Put('update/:id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    const b = ci(body);
    try {
      if (!body) return bad('Invalid request');
      if (!(await this.repo.exists(this.K, '[Id] = @id', { id }))) return bad('Cancel reason not found');
      const force: Record<string, unknown> = { IsActive: !!b.isactive, UpdatedAt: localNow() }; // IsActive is overwritten every time, as before
      const only = ['IsActive', 'UpdatedAt'];
      if (!blank(b.reasondescription)) { force.ReasonDescription = String(b.reasondescription).trim(); only.push('ReasonDescription'); }
      return ok('Cancel reason updated successfully', { result: crDto(await this.repo.update(this.K, '[Id] = @id', { id }, {}, force, only)) });
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Act('delete') @Delete('delete/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists(this.K, '[Id] = @id', { id }))) return bad('Cancel reason not found');
      await this.repo.remove(this.K, '[Id] = @id', { id });
      return ok('Cancel reason deleted successfully');
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
  @Act('edit') @Put('toggle-status/:id')
  async toggle(@Param('id', ParseIntPipe) id: number) {
    try {
      const r: any = await this.repo.first(this.K, '[Id] = @id', { id });
      if (!r) return bad('Cancel reason not found');
      const next = !r.isActive;
      await this.repo.update(this.K, '[Id] = @id', { id }, {}, { IsActive: next, UpdatedAt: localNow() }, ['IsActive', 'UpdatedAt']);
      return ok(next ? 'Cancel reason activated successfully' : 'Cancel reason deactivated successfully', { isActive: next });
    } catch (e) { return bad('Error: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------- Affiliated clubs (dashboard + member mobile app)
function listUploads(folder: string): string[] {
  const root = join(config.uploadDir, folder);
  if (!existsSync(root)) return [];
  const out: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : out.push(`/Upload/${folder}/` + relative(root, p).split('\\').join('/')); } };
  walk(root);
  return out;
}

@Controller('api/AffiliatedClubs')
export class AffiliatedClubsController {
  constructor(private repo: EntityRepo) {}
  private K = 'gymkhana.AffiliatedClub';

  // --- used by the members' mobile app (no staff login there)
  @Public() @Post('GetClubList') @HttpCode(200)
  async clubList() { return { isSuccess: true, message: 'Club List', affiliatedClubs: await this.repo.list(this.K) }; }
  @Public() @Get('GetContactDoc')
  contact() { return { isSuccess: true, message: 'Record get successfully', result: listUploads('Contact') }; }
  @Public() @Get('GetAffiliationDoc')
  affiliation() { return { isSuccess: true, message: 'Record get successfully', result: listUploads('Affiliation') }; }
  @Public() @Get('GetClubSOP')
  sop() { return { isSuccess: true, message: 'Record get successfully', result: listUploads('ClubSOP') }; }

  // --- dashboard
  @Require('AFFILIATED_CLUBS', 'view') @Get('Get-All')
  async all() { try { return BaseResponse.success(await this.repo.list(this.K), 'Club records retrieved successfully.'); } catch (e) { return BaseResponse.error('Failed to retrieve clubs: ' + msg(e)); } }
  @Require('AFFILIATED_CLUBS', 'view') @Get(':id')
  async one(@Param('id', ParseIntPipe) id: number) {
    try { const c = await this.repo.first(this.K, '[id] = @id', { id }); return c ? BaseResponse.success(c, 'Club record retrieved successfully.') : BaseResponse.badRequest('Affiliated club not found.'); } catch (e) { return BaseResponse.error('Failed to retrieve club: ' + msg(e)); }
  }
  @Require('AFFILIATED_CLUBS', 'create') @Post() @HttpCode(200)
  async create(@Body() body: any) {
    const b = ci(body);
    try {
      if (!body) return BaseResponse.badRequest('Invalid request payload.');
      if (blank(b.name)) return BaseResponse.badRequest('Club name is required.');
      const n = String(b.name).trim();
      if (await this.repo.exists(this.K, 'LOWER([name]) = LOWER(@n)', { n })) return BaseResponse.badRequest('A club with this name already exists.');
      const t = (v: any) => (v == null ? null : String(v).trim());
      const row = await this.repo.insert(this.K, {}, { Name: n, City: t(b.city), Address: t(b.address), Country: t(b.country), Phone: t(b.phone), Email: t(b.email), Picture: t(b.picture) });
      return BaseResponse.success(row, 'Affiliated club created successfully.');
    } catch (e) { return BaseResponse.error('Failed to create club: ' + msg(e)); }
  }
  @Require('AFFILIATED_CLUBS', 'edit') @Put(':id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    const b = ci(body);
    try {
      if (!body) return BaseResponse.badRequest('Invalid request payload.');
      if (!(await this.repo.exists(this.K, '[id] = @id', { id }))) return BaseResponse.badRequest('Affiliated club not found.');
      const force: Record<string, unknown> = {}; const only: string[] = [];
      if (!blank(b.name)) {
        const n = String(b.name).trim();
        if (await this.repo.exists(this.K, '[id] <> @id AND LOWER([name]) = LOWER(@n)', { id, n })) return BaseResponse.badRequest('Another club with this name already exists.');
        force.Name = n; only.push('Name');
      }
      for (const [k, p] of [['city', 'City'], ['address', 'Address'], ['country', 'Country'], ['phone', 'Phone'], ['email', 'Email'], ['picture', 'Picture']] as const)
        if (b[k] !== undefined && b[k] !== null) { force[p] = String(b[k]).trim(); only.push(p); }
      return BaseResponse.success(await this.repo.update(this.K, '[id] = @id', { id }, {}, force, only), 'Affiliated club updated successfully.');
    } catch (e) { return BaseResponse.error('Failed to update club: ' + msg(e)); }
  }
  @Require('AFFILIATED_CLUBS', 'delete') @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists(this.K, '[id] = @id', { id }))) return BaseResponse.badRequest('Affiliated club not found.');
      await this.repo.remove(this.K, '[id] = @id', { id });
      return BaseResponse.success('OK', 'Affiliated club deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete club: ' + msg(e)); }
  }
}
