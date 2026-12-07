import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { blank, ci } from '../common/dotnet-json.js';
import { AuditService, LogTable } from '../common/audit.service.js';
import { Act, RightFor } from '../auth/auth.decorators.js';
import { config } from '../config.js';

const msg = (e: any) => String(e?.message ?? e);
const noContent = (m = 'No content found') => BaseResponse.fail(204, m);
const pascal = (repo: EntityRepo, key: string, row: any) => {
  const out: any = {};
  for (const p of repo.desc(key).props) out[p.pascal] = row?.[p.json];
  return out;
};
const logsAs = (repo: EntityRepo, key: string | null, logs: any[]) =>
  logs.map((l) => ({
    tableId: l.tableId, action: l.action, performedAt: l.performedAt,
    data: key ? (() => { const b = ci(l.data); const o: any = {}; for (const p of repo.desc(key).props) o[p.json] = b[p.pascal.toLowerCase()] ?? null; return o; })() : { id: 0, tableId: null, logDescription: null },
  }));
/** Next two-digit code: highest existing numeric code + 1 ("01" when none), as the old controllers did. */
const nextCode2 = (codes: (string | null)[]) => {
  const max = codes.filter((c): c is string => !!c).sort().pop();
  const n = max === undefined ? NaN : parseInt(max, 10);
  return Number.isNaN(n) ? '01' : n + 1 < 10 ? '0' + (n + 1) : String(n + 1);
};

// ----------------------------------------------------------------- Facilities (the main facility list)
const FACILITY_CATEGORIES = [1, 2, 3, 4, 5]; // Games, Festivals, Charges, Gym, Others

@RightFor('FACILITY')
@Controller('api/Facilities')
export class FacilitiesController {
  constructor(private repo: EntityRepo, private db: DbService, private audit: AuditService) {}
  private K = 'gymkhana.Facility';

  @Act('view') @Get('get-gl-accounts')
  async gl() {
    try {
      // The chart of accounts lives in a separate accounts database (CompAccounts) on the club server.
      const rows = await this.db.query('gymkhana', `SELECT gl_code, gl_desc FROM ${config.db.compAccounts}.dbo.ChartofAcct
          WHERE (RIGHT(gl_code, 4) <> '0000') AND (gl_Year = @y) ORDER BY gl_desc`, { y: config.glYear });
      const list = rows.map((r) => ({ glCode: (r.gl_code ?? '').toString().trim(), glDesc: (r.gl_desc ?? '').toString().trim() }));
      return list.length ? BaseResponse.success(list) : noContent('No GL accounts found.');
    } catch (e) { return BaseResponse.error('Failed to fetch GL accounts: ' + msg(e)); }
  }
  @Act('view') @Get('get-all-facilities')
  async all() {
    try { const l = await this.repo.list(this.K); return l.length ? BaseResponse.success(l, 'Facilities retrieved successfully.') : noContent('No facilities found.'); } catch (e) { return BaseResponse.error('Failed to get facilities: ' + msg(e)); }
  }
  @Act('view') @Get('get-facility')
  async one(@Query('id') id: string) {
    try { const f = await this.repo.first(this.K, `${this.repo.col(this.K, 'Id')} = @id`, { id: Number(id) || 0 }); return f ? BaseResponse.success(f, 'Facility retrieved successfully.') : noContent('Facility not found.'); } catch (e) { return BaseResponse.error('Failed to get facility: ' + msg(e)); }
  }
  @Act('view') @Get('get-facility-logs')
  async logs() {
    try { const l = await this.audit.getLogs(LogTable.FacilitiesMaster); return l.length ? BaseResponse.success(logsAs(this.repo, this.K, l), 'Facility logs retrieved successfully.') : noContent('No logs found for facilities.'); } catch (e) { return BaseResponse.error('Failed to get facility logs: ' + msg(e)); }
  }
  @Act('view') @Get('get-facility-logs-by-id')
  async logsById(@Query('Id') id: string) {
    try { const l = await this.audit.getLogs(LogTable.FacilitiesMaster, String(Number(id) || 0)); return l.length ? BaseResponse.success(logsAs(this.repo, this.K, l), 'Facility logs retrieved successfully.') : noContent('No logs found for this facility.'); } catch (e) { return BaseResponse.error('Failed to get facility logs: ' + msg(e)); }
  }
  @Act('create') @Post('create-facility') @HttpCode(200)
  async save(@Body() body: any) {
    const b = ci(body);
    const id = Number(b.id) || 0;
    try {
      if (!FACILITY_CATEGORIES.includes(Number(b.category))) return BaseResponse.error('Invalid facility category provided.');
      const idCol = this.repo.col(this.K, 'Id'), codeCol = this.repo.col(this.K, 'FacilityCode');
      let result: any, existing = false;
      if (id > 0) {
        const cur: any = await this.repo.first(this.K, `${idCol} = @id`, { id });
        if (!cur) return BaseResponse.notFound('Facility not found for update.');
        existing = true;
        result = await this.repo.update(this.K, `${idCol} = @id`, { id }, body, { FacilityCode: cur.facilityCode });
      } else {
        const code = nextCode2((await this.repo.list<any>(this.K, { where: `${codeCol} <> ''` })).map((r) => r.facilityCode));
        result = await this.repo.insert(this.K, body, { FacilityCode: code, IsDelete: 0 });
      }
      await this.audit.log(LogTable.FacilitiesMaster, pascal(this.repo, this.K, result), existing ? 'Update' : 'Create');
      return BaseResponse.success(result, `Facility ${existing ? 'updated' : 'created'} successfully.`);
    } catch (e) { return BaseResponse.error(`Failed to ${id > 0 ? 'update' : 'create'} facility: ` + msg(e)); }
  }
  @Act('delete') @Delete('delete-facility/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists(this.K, `${this.repo.col(this.K, 'Id')} = @id`, { id }))) return BaseResponse.notFound('Facility not found for deletion.');
      await this.repo.remove(this.K, `${this.repo.col(this.K, 'Id')} = @id`, { id });
      return BaseResponse.success<any>(null, 'Facility deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete facility: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------- Facility details (facility segments with their rate lines)
@RightFor('FACILITY_DETAILS')
@Controller('api/FacilityDetails')
export class FacilityDetailsController {
  constructor(private repo: EntityRepo, private db: DbService, private audit: AuditService) {}
  private M = 'gymkhana.TblFacilitySegmentMaster';
  private D = 'gymkhana.TblFacilitySegmentDetail';

  @Act('view') @Get('get-all-facility-details')
  async all() {
    try { const l = await this.repo.list(this.M, { where: `${this.repo.col(this.M, 'IsDeleted')} = 0`, orderBy: `${this.repo.col(this.M, 'Id')} DESC` }); return l.length ? BaseResponse.success(l, 'Facility segment details retrieved.') : noContent('No records found.'); } catch (e) { return BaseResponse.error('Error: ' + msg(e)); }
  }
  @Act('view') @Get('get-detail')
  async detail(@Query('id') id: string) {
    try {
      const master: any = await this.repo.first(this.M, `${this.repo.col(this.M, 'Id')} = @id AND ${this.repo.col(this.M, 'IsDeleted')} = 0`, { id: Number(id) || 0 });
      if (!master) return noContent('Facility segment not found.');
      const segmentDetails = await this.repo.list(this.D, { where: `${this.repo.col(this.D, 'FacilityCode')} = @c AND ${this.repo.col(this.D, 'IsDeleted')} = 0`, params: { c: master.facilityCode } });
      return BaseResponse.success({ master, segmentDetails }, 'Facility segment and details retrieved successfully.');
    } catch (e) { return BaseResponse.error('Error fetching facility segment: ' + msg(e)); }
  }
  @Act('view') @Get('get-facility-segment-logs')
  async logs() {
    try { const l = await this.audit.getLogs(LogTable.FacilitySegmentMaster); return l.length ? BaseResponse.success(logsAs(this.repo, null, l), 'Facility segment logs retrieved successfully.') : noContent('No facility segment logs found.'); } catch (e) { return BaseResponse.error('Error fetching facility segment logs: ' + msg(e)); }
  }
  @Act('view') @Get('get-facility-segment-log-by-id/:id')
  async logById(@Param('id', ParseIntPipe) id: number) {
    try { const l = await this.audit.getLogs(LogTable.FacilitySegmentMaster, String(id)); return BaseResponse.success(logsAs(this.repo, null, l), 'Facility segment log retrieved successfully.'); } catch (e) { return BaseResponse.error('Error fetching facility segment log: ' + msg(e)); }
  }
  @Act('create') @Post('create-facility') @HttpCode(200)
  async save(@Body() body: any) {
    const dto = ci(body);
    try {
      const master = dto.tblfacilitysegmentmaster;
      if (!master) return BaseResponse.badRequest('Invalid request.');
      const m = ci(master);
      const mid = Number(m.id) || 0, isUpdate = mid > 0;
      const details: any[] = Array.isArray(dto.tblfacilitysegmentdetails) ? dto.tblfacilitysegmentdetails : [];
      const idCol = this.repo.col(this.M, 'Id');
      let resultId = 0;
      await this.db.tx('gymkhana', async (tx) => {
        let code: string;
        if (isUpdate) {
          const cur = (await tx.query(`SELECT ${this.repo.col(this.M, 'FacilityCode')} AS c FROM dbo.[${this.repo.desc(this.M).table}] WHERE ${idCol} = @id`, { id: mid }))[0];
          if (!cur) throw new Error('FACILITY_NOT_FOUND');
          code = cur.c;
          await this.repo.update(this.M, `${idCol} = @id`, { id: mid }, master, { FacilityCode: code }, undefined, tx);
          resultId = mid;
        } else {
          const main = String(m.mainfacilitycode ?? '');
          const n = (await tx.query(`SELECT COUNT(*) AS n FROM dbo.[${this.repo.desc(this.M).table}] WHERE ${this.repo.col(this.M, 'MainFacilityCode')} = @m`, { m: main }))[0].n;
          code = main + String(n + 1).padStart(3, '0');
          const fac = (await tx.query(`SELECT ${this.repo.col('gymkhana.Facility', 'FacilityDescription')} AS d FROM dbo.[${this.repo.desc('gymkhana.Facility').table}] WHERE ${this.repo.col('gymkhana.Facility', 'FacilityCode')} = @c`, { c: main }))[0];
          const row = await this.repo.insert(this.M, master, { FacilityCode: code, FacilityName: fac?.d ?? '', IsDeleted: 0 }, tx);
          resultId = row.id;
        }
        await this.repo.remove(this.D, `${this.repo.col(this.D, 'FacilityCode')} = @c`, { c: code }, tx);
        for (const d of details) await this.repo.insert(this.D, d, { FacilityCode: code, IsDeleted: 0 }, tx);
      });
      const result: any = await this.repo.first(this.M, `${idCol} = @id`, { id: resultId });
      await this.audit.log(LogTable.FacilitySegmentMaster, { SegmentMaster: pascal(this.repo, this.M, result), SegmentDetails: details }, isUpdate ? 'Update' : 'Create');
      return BaseResponse.success(result, isUpdate ? 'Facility segment updated successfully.' : 'Facility segment created successfully.');
    } catch (e) {
      if (msg(e) === 'FACILITY_NOT_FOUND') return BaseResponse.badRequest('Facility segment not found for update.');
      return BaseResponse.error('Error saving facility segment: ' + msg(e));
    }
  }
  @Act('delete') @Delete('delete/:facilityCode')
  async remove(@Param('facilityCode') code: string) {
    try {
      // soft delete: the rows stay for old bills and reports
      for (const k of [this.M, this.D])
        await this.repo.update(k, `${this.repo.col(k, 'FacilityCode')} = @c`, { c: code }, {}, { IsDeleted: 1 }, ['IsDeleted']);
      return BaseResponse.success<any>(null, 'Facility detail deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------- Menu categories (Hotel.MCate)
@RightFor('MENU_CATEGORY')
@Controller('api/Mcates')
export class McatesController {
  constructor(private repo: EntityRepo) {}
  private K = 'hotel.Mcate';
  private n = () => this.repo.col(this.K, 'Mcate1');

  @Act('view') @Get('list')
  async list(@Query('search') search?: string) {
    try {
      const where = blank(search) ? undefined : `${this.n()} LIKE @s`;
      const rows = await this.repo.list<any>(this.K, { where, params: { s: `%${String(search ?? '').trim()}%` }, orderBy: this.n() });
      const data = rows.map((r) => ({ name: r.mcate1, imageUrl: r.imageUrl }));
      return BaseResponse.success({ count: data.length, data }, 'Categories loaded.');
    } catch (e) { return BaseResponse.error('Failed to load categories: ' + msg(e)); }
  }
  @Act('view') @Get('single')
  async single(@Query('name') name?: string) {
    try {
      if (blank(name)) return BaseResponse.badRequest('name is required.');
      const r = await this.repo.first(this.K, `${this.n()} = @n`, { n: name!.trim() });
      return r ? BaseResponse.success(r, 'Category loaded.') : BaseResponse.badRequest('Category not found.');
    } catch (e) { return BaseResponse.error('Failed to load category: ' + msg(e)); }
  }
  @Act('create') @Post('create') @HttpCode(200)
  async create(@Body() body: any) {
    const b = ci(body);
    try {
      if (!body) return BaseResponse.badRequest('Invalid request.');
      if (blank(b.name)) return BaseResponse.badRequest('Name is required.');
      const name = String(b.name).trim();
      if (await this.repo.exists(this.K, `${this.n()} = @n`, { n: name })) return BaseResponse.badRequest('Category already exists.');
      return BaseResponse.success(await this.repo.insert(this.K, {}, { Mcate1: name, ImageUrl: blank(b.imageurl) ? null : String(b.imageurl).trim() }), 'Category created.');
    } catch (e) { return BaseResponse.error('Failed to create category: ' + msg(e)); }
  }
  @Act('edit') @Put('update')
  async update(@Query('name') name: string | undefined, @Body() body: any) {
    const b = ci(body);
    try {
      if (blank(name)) return BaseResponse.badRequest('name is required.');
      if (!body) return BaseResponse.badRequest('Invalid request.');
      const n = name!.trim();
      if (!(await this.repo.exists(this.K, `${this.n()} = @n`, { n }))) return BaseResponse.badRequest('Category not found.');
      return BaseResponse.success(await this.repo.update(this.K, `${this.n()} = @n`, { n }, {}, { ImageUrl: blank(b.imageurl) ? null : String(b.imageurl).trim() }, ['ImageUrl']), 'Category updated.');
    } catch (e) { return BaseResponse.error('Failed to update category: ' + msg(e)); }
  }
  @Act('edit') @Put('rename')
  async rename(@Query('name') name: string | undefined, @Body() body: any) {
    const b = ci(body);
    try {
      if (blank(name)) return BaseResponse.badRequest('name is required.');
      if (!body || blank(b.newname)) return BaseResponse.badRequest('newName is required.');
      const oldName = name!.trim(), newName = String(b.newname).trim();
      if (oldName.toLowerCase() === newName.toLowerCase()) return BaseResponse.badRequest('Old name and new name are the same.');
      const cur: any = await this.repo.first(this.K, `${this.n()} = @n`, { n: oldName });
      if (!cur) return BaseResponse.badRequest('Category not found.');
      if (await this.repo.exists(this.K, `${this.n()} = @n`, { n: newName })) return BaseResponse.badRequest('A category with newName already exists.');
      await this.repo.insert(this.K, {}, { Mcate1: newName, ImageUrl: cur.imageUrl });
      await this.repo.remove(this.K, `${this.n()} = @n`, { n: oldName });
      return BaseResponse.success('OK', 'Category renamed.');
    } catch (e) { return BaseResponse.error('Failed to rename category: ' + msg(e)); }
  }
  @Act('delete') @Delete('delete')
  async remove(@Query('name') name?: string) {
    try {
      if (blank(name)) return BaseResponse.badRequest('name is required.');
      const n = name!.trim();
      if (!(await this.repo.exists(this.K, `${this.n()} = @n`, { n }))) return BaseResponse.badRequest('Category not found.');
      await this.repo.remove(this.K, `${this.n()} = @n`, { n });
      return BaseResponse.success('OK', 'Category deleted.');
    } catch (e) { return BaseResponse.error('Failed to delete category: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------- Restaurant menu items + recipes (Hotel.Item, Hotel.ItemDetail1)
const ITEM_FIELDS = ['code', 'resId', 'menuId', 'userName', 'mainHead', 'name', 'dept', 'priceF', 'priceH', 'priceS', 'xl', 'deal', 'ustatus', 'status', 'showF', 'showH', 'showS', 'showXl', 'imageUrl'];
const ITEM_FIELDS_SINGLE = ['code', 'resId', 'menuId', 'userName', 'mainHead', 'name', 'dept', 'cookingTime', 'priceF', 'priceH', 'priceS', 'xl', 'deal', 'ustatus', 'status', 'showF', 'showH', 'showS', 'showXl', 'imageUrl'];
const pick = (r: any, f: string[]) => Object.fromEntries(f.map((k) => [k, r[k]]));
const tr = (v: any) => (v == null ? null : String(v).trim());
const num = (v: any) => (v === undefined || v === null || v === '' ? undefined : Number(v));

@RightFor('MENU_ITEM')
@Controller('api/Items')
export class ItemsController {
  constructor(private repo: EntityRepo, private db: DbService) {}
  private K = 'hotel.Item';
  private c = (p: string) => this.repo.col(this.K, p);
  private where3 = () => `${this.c('ResId')} = @r AND ${this.c('MenuId')} = @m AND ${this.c('Code')} = @c`;

  @Act('view') @Get('list')
  async list(@Query('resId') resId?: string, @Query('menuId') menuId?: string, @Query('dept') dept?: string, @Query('search') search?: string) {
    try {
      const w: string[] = [], p: Record<string, unknown> = {};
      if (Number(resId) > 0) { w.push(`${this.c('ResId')} = @r`); p.r = Number(resId); }
      if (Number(menuId) > 0) { w.push(`${this.c('MenuId')} = @m`); p.m = Number(menuId); }
      if (!blank(dept)) { w.push(`${this.c('Dept')} = @d`); p.d = dept!.trim(); }
      if (!blank(search)) { w.push(`(${this.c('Name')} LIKE @s OR ${this.c('MainHead')} LIKE @s)`); p.s = `%${search!.trim()}%`; }
      const rows = await this.repo.list<any>(this.K, { where: w.join(' AND ') || undefined, params: p, orderBy: this.c('Name') });
      const items = rows.map((r) => ({ ...pick(r, ITEM_FIELDS), cookingTime: null })); // the old list DTO carried this field, always empty
      return BaseResponse.success({ count: items.length, items }, 'Items loaded.');
    } catch (e) { return BaseResponse.error('Failed to load items: ' + msg(e)); }
  }
  @Act('view') @Get('single')
  async single(@Query('resId') resId: string, @Query('menuId') menuId: string, @Query('code') code: string) {
    try {
      if (!(Number(resId) > 0 && Number(menuId) > 0 && Number(code) > 0)) return BaseResponse.badRequest('resId, menuId and code are required.');
      const r = await this.repo.first(this.K, this.where3(), { r: Number(resId), m: Number(menuId), c: Number(code) });
      return r ? BaseResponse.success(pick(r, ITEM_FIELDS_SINGLE), 'Item loaded.') : BaseResponse.badRequest('Item not found.');
    } catch (e) { return BaseResponse.error('Failed to load item: ' + msg(e)); }
  }
  @Act('view') @Get('store-items')
  async storeItems(@Query('resId') resId: string, @Query('menuId') menuId: string) {
    try {
      if (!(Number(resId) > 0 && Number(menuId) > 0)) return BaseResponse.badRequest('resId and menuId are required.');
      const rows = await this.repo.list<any>(this.K, { where: `${this.c('ResId')} = @r AND ${this.c('MenuId')} = @m`, params: { r: Number(resId), m: Number(menuId) }, orderBy: this.c('Name') });
      const items = rows.map((r) => ({ ...pick(r, ITEM_FIELDS), cookingTime: null })); // the old list DTO carried this field, always empty
      return BaseResponse.success({ count: items.length, items }, 'Store items loaded.');
    } catch (e) { return BaseResponse.error('Failed to load store items: ' + msg(e)); }
  }
  @Act('create') @Post('create') @HttpCode(200)
  async create(@Body() body: any) {
    const b = ci(body);
    try {
      if (!body) return BaseResponse.badRequest('Invalid request.');
      if (!(Number(b.resid) > 0 && Number(b.menuid) > 0 && Number(b.code) > 0)) return BaseResponse.badRequest('ResId, MenuId and Code are required.');
      if (blank(b.name)) return BaseResponse.badRequest('Name is required.');
      if (await this.repo.exists(this.K, this.where3(), { r: Number(b.resid), m: Number(b.menuid), c: Number(b.code) })) return BaseResponse.badRequest('Item already exists with same ResId/MenuId/Code.');
      const force = {
        ResId: Number(b.resid), MenuId: Number(b.menuid), Code: Number(b.code), UserName: tr(b.username), Name: String(b.name).trim(),
        MainHead: tr(b.mainhead), Dept: tr(b.dept), PriceF: num(b.pricef) ?? null, PriceH: num(b.priceh) ?? null, PriceS: num(b.prices) ?? null,
        CostF: num(b.costf) ?? null, CostH: num(b.costh) ?? null, CostS: num(b.costs) ?? null, Deal: num(b.deal) ?? null, Xl: num(b.xl) ?? null,
        CookingTime: num(b.cookingtime) ?? null, Ustatus: num(b.ustatus) ?? null, ShowF: tr(b.showf), ShowH: tr(b.showh), ShowS: tr(b.shows), ShowXl: tr(b.showxl),
        Status: b.status ?? null, ImageUrl: b.imageurl ?? null,
      };
      return BaseResponse.success(await this.repo.insert(this.K, {}, force), 'Item created.');
    } catch (e) { return BaseResponse.error('Failed to create item: ' + msg(e)); }
  }
  @Act('edit') @Put('update')
  async update(@Query('resId') resId: string, @Query('menuId') menuId: string, @Query('code') code: string, @Body() body: any) {
    const b = ci(body);
    try {
      if (!body) return BaseResponse.badRequest('Invalid request.');
      if (!(Number(resId) > 0 && Number(menuId) > 0 && Number(code) > 0)) return BaseResponse.badRequest('resId, menuId and code are required.');
      const w = { r: Number(resId), m: Number(menuId), c: Number(code) };
      if (!(await this.repo.exists(this.K, this.where3(), w))) return BaseResponse.badRequest('Item not found.');
      const force: Record<string, unknown> = {};
      for (const [k, p] of [['name', 'Name'], ['mainhead', 'MainHead'], ['dept', 'Dept'], ['showf', 'ShowF'], ['showh', 'ShowH'], ['shows', 'ShowS'], ['showxl', 'ShowXl'], ['status', 'Status'], ['username', 'UserName'], ['imageurl', 'ImageUrl']] as const)
        if (!blank(b[k])) force[p] = String(b[k]).trim();
      for (const [k, p] of [['pricef', 'PriceF'], ['priceh', 'PriceH'], ['prices', 'PriceS'], ['costf', 'CostF'], ['costh', 'CostH'], ['costs', 'CostS'], ['deal', 'Deal'], ['xl', 'Xl'], ['cookingtime', 'CookingTime'], ['ustatus', 'Ustatus']] as const)
        if (num(b[k]) !== undefined) force[p] = num(b[k]);
      return BaseResponse.success(await this.repo.update(this.K, this.where3(), w, {}, force, Object.keys(force)), 'Item updated.');
    } catch (e) { return BaseResponse.error('Failed to update item: ' + msg(e)); }
  }
  @Act('delete') @Delete('delete')
  async remove(@Query('resId') resId: string, @Query('menuId') menuId: string, @Query('code') code: string) {
    try {
      if (!(Number(resId) > 0 && Number(menuId) > 0 && Number(code) > 0)) return BaseResponse.badRequest('resId, menuId and code are required.');
      const w = { r: Number(resId), m: Number(menuId), c: Number(code) };
      if (!(await this.repo.exists(this.K, this.where3(), w))) return BaseResponse.badRequest('Item not found.');
      await this.repo.remove(this.K, this.where3(), w);
      return BaseResponse.success('OK', 'Item deleted.');
    } catch (e) { return BaseResponse.error('Failed to delete item: ' + msg(e)); }
  }

  // ---- recipes (ingredients of a menu item, taken from the general store)
  private R = 'hotel.ItemDetail1';
  private rWhere = () => `${this.repo.col(this.R, 'Code')} = @c AND ${this.repo.col(this.R, 'ResId')} = @r AND ${this.repo.col(this.R, 'Menuid')} = @m`;

  @Act('view') @Get('recipe')
  async recipe(@Query('code') code: string, @Query('resId') resId: string, @Query('menuId') menuId: string) {
    try {
      if (!(Number(code) > 0 && Number(resId) > 0 && Number(menuId) > 0)) return BaseResponse.badRequest('code, resId and menuId are required.');
      const w = { c: Number(code), r: Number(resId), m: Number(menuId) };
      const ing = await this.repo.list<any>(this.R, { where: this.rWhere(), params: w, orderBy: this.repo.col(this.R, 'Sno') });
      const item = await this.repo.first<any>(this.K, this.where3(), { r: w.r, m: w.m, c: w.c });
      const store = await this.repo.list<any>('store.Item');
      const lookup = new Map<string, { n: string; u: string }>();
      for (const s of store) {
        const k = s.itemcode == null ? '' : String(s.itemcode).trim().toLowerCase();
        if (k && !lookup.has(k)) lookup.set(k, { n: s.itemname ?? 'Unknown Item', u: s.unittype ?? '' });
      }
      const list = ing.map((x) => {
        const hit = x.itemCode == null ? undefined : lookup.get(String(x.itemCode).trim().toLowerCase());
        return { id: x.id, code: x.code, sno: x.sno, itemCode: x.itemCode, ingredientName: hit?.n ?? 'Unknown Item', unitType: hit?.u ?? '', consType: x.consType, usagef: x.usagef, usageh: x.usageh, usages: x.usages, usagexl: x.usagexl, menuid: x.menuid, resId: x.resId };
      });
      return BaseResponse.success({ itemCode: w.c, itemName: item?.name ?? 'Unknown', resId: w.r, menuId: w.m, ingredientCount: list.length, ingredients: list }, 'Recipe loaded.');
    } catch (e) { return BaseResponse.error('Failed to load recipe: ' + msg(e)); }
  }
  @Act('edit') @Post('recipe/save') @HttpCode(200)
  async saveRecipe(@Body() body: any) {
    const b = ci(body);
    try {
      if (!body) return BaseResponse.badRequest('Invalid request payload.');
      const code = Number(b.code), resId = Number(b.resid), menuId = Number(b.menuid);
      if (!(code > 0 && resId > 0 && menuId > 0)) return BaseResponse.badRequest('Code, ResId, and MenuId are required.');
      const item: any = await this.repo.first(this.K, this.where3(), { r: resId, m: menuId, c: code });
      if (!item) return BaseResponse.badRequest(`Parent item (Code: ${code}, ResId: ${resId}, MenuId: ${menuId}) does not exist.`);
      const inserted: any[] = [];
      await this.db.tx('hotel', async (tx) => {
        await this.repo.remove(this.R, this.rWhere(), { c: code, r: resId, m: menuId }, tx);
        let n = 1;
        for (const raw of Array.isArray(b.ingredients) ? b.ingredients : []) {
          const g = ci(raw);
          const itemCode = Number(g.itemcode);
          if (!(itemCode > 0)) continue;
          const sno = Number(g.sno) > 0 ? Number(g.sno) : n;
          const f = (v: any) => (v === undefined || v === null || Number.isNaN(Number(v)) ? 0 : Number(v));
          const row = await this.repo.insert(this.R, {}, { Code: code, Sno: sno, ItemCode: itemCode, ConsType: tr(g.constype) ?? '', Usagef: f(g.usagef), Usageh: f(g.usageh), Usages: f(g.usages), Usagexl: f(g.usagexl), Menuid: menuId, ResId: resId }, tx);
          inserted.push(row); n++;
        }
      });
      return BaseResponse.success({
        itemCode: code, itemName: item.name, resId, menuId, ingredientCount: inserted.length,
        ingredients: inserted.map((x) => ({ id: x.id, code: x.code, sno: x.sno, itemCode: x.itemCode, consType: x.consType, usagef: x.usagef, usageh: x.usageh, usages: x.usages, usagexl: x.usagexl, menuid: x.menuid, resId: x.resId })),
      }, 'Recipe saved successfully.');
    } catch (e) { return BaseResponse.error('Failed to save recipe: ' + msg(e)); }
  }
  @Act('edit') @Delete('recipe')
  async deleteRecipe(@Query('code') code: string, @Query('resId') resId: string, @Query('menuId') menuId: string) {
    try {
      if (!(Number(code) > 0 && Number(resId) > 0 && Number(menuId) > 0)) return BaseResponse.badRequest('code, resId and menuId are required.');
      const w = { c: Number(code), r: Number(resId), m: Number(menuId) };
      const n = await this.repo.count(this.R, this.rWhere(), w);
      if (!n) return BaseResponse.badRequest('No recipe found to delete.');
      await this.repo.remove(this.R, this.rWhere(), w);
      return BaseResponse.success('OK', `Deleted ${n} recipe ingredients.`);
    } catch (e) { return BaseResponse.error('Failed to delete recipe: ' + msg(e)); }
  }
}

// ----------------------------------------------------------------- General store items (read-only list for recipes)
@RightFor('MENU_ITEM')
@Controller('api/GeneralStoreItems')
export class GeneralStoreItemsController {
  constructor(private repo: EntityRepo) {}
  @Act('view') @Get('list')
  async list(@Query('search') search?: string) {
    try {
      const col = this.repo.col('store.Item', 'Itemname');
      const rows = await this.repo.list<any>('store.Item', { where: blank(search) ? undefined : `${col} LIKE @s`, params: { s: `%${String(search ?? '').trim()}%` }, orderBy: col });
      const data = rows.map((x) => ({ name: x.itemname, itemCode: x.itemcode, unitType: x.unittype }));
      return BaseResponse.success({ count: data.length, data }, 'Items loaded.');
    } catch (e) { return BaseResponse.error('Failed to load items: ' + msg(e)); }
  }
}
