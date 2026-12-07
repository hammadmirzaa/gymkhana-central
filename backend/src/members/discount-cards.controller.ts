import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { BaseResponse } from '../common/base-response.js';
import { ci, localNow } from '../common/dotnet-json.js';
import { Act, Public, RightFor } from '../auth/auth.decorators.js';

const msg = (e: any) => String(e?.message ?? e);
const BANK = 'hotel.DiscountBank', CARD = 'hotel.DiscountCard';
const str = (v: unknown) => (v == null ? '' : String(v));
const trimOrNull = (v: unknown) => (str(v).trim() === '' ? null : str(v).trim());
const truthy = (v: unknown) => v === true || v === 1 || String(v).toLowerCase() === 'true';

/** The old entities carried their navigation properties: a bank listed with an empty card list, a card with no bank. */
const bankOut = (r: any) => ({ ...r, discountCards: [] });
const cardOut = (r: any) => ({ ...r, bank: null });

/** .NET decimal Math.Round(x, 2): halves go to the even digit. */
function roundHalfEven2(v: number): number {
  const x = Number((v * 100).toPrecision(15)), fl = Math.floor(x), diff = x - fl;
  return (Math.abs(diff - 0.5) < 1e-9 ? (fl % 2 === 0 ? fl : fl + 1) : Math.round(x)) / 100;
}
/** {0:N0}: whole number, thousands separators, halves away from zero. */
const n0 = (v: number) => Math.round(v).toLocaleString('en-US');

@RightFor('DISCOUNT_CARDS')
@Controller('api/DiscountCards')
export class DiscountCardsController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  private listSql(where = '', order = 'b.[BankName], dc.[CardType]') {
    const b = this.repo.desc(BANK), c = this.repo.desc(CARD);
    const cc = (p: string) => `dc.${this.repo.col(CARD, p)}`, bc = (p: string) => `b.${this.repo.col(BANK, p)}`;
    return `SELECT dc.${this.repo.col(CARD, 'Id')} AS id, ${cc('BankId')} AS bankId, ${bc('BankName')} AS bankName, ${bc('Logo')} AS bankLogo, ${cc('CardType')} AS cardType,
              ${cc('CardNetwork')} AS cardNetwork, ${cc('DiscountPercent')} AS discountPercent, ${cc('MaxDiscountCap')} AS maxDiscountCap, ${cc('CardImage')} AS cardImage, ${cc('IsActive')} AS isActive
            FROM dbo.[${c.table}] dc JOIN dbo.[${b.table}] b ON dc.${this.repo.col(CARD, 'BankId')} = b.${this.repo.col(BANK, 'Id')} ${where} ORDER BY ${order.replace('b.[BankName]', bc('BankName')).replace('dc.[CardType]', cc('CardType'))}`;
  }

  private async cards(bankId?: number, activeOnly?: boolean) {
    const w: string[] = [], p: Record<string, unknown> = {};
    if (bankId && bankId > 0) { w.push(`dc.${this.repo.col(CARD, 'BankId')} = @b`); p.b = bankId; }
    if (activeOnly) w.push(`dc.${this.repo.col(CARD, 'IsActive')} = 1 AND b.${this.repo.col(BANK, 'IsActive')} = 1`);
    return this.db.query('hotel', this.listSql(w.length ? 'WHERE ' + w.join(' AND ') : ''), p);
  }

  // ------------------------------------------------------------------ banks
  @Act('view') @Get('discount-banks-list')
  async banks(@Query('activeOnly') activeOnly?: string) {
    try {
      const rows = await this.repo.list(BANK, { where: truthy(activeOnly) ? `${this.repo.col(BANK, 'IsActive')} = 1` : undefined, orderBy: this.repo.col(BANK, 'BankName') });
      return BaseResponse.success(rows.map(bankOut), `Discount banks loaded. Count: ${rows.length}`);
    } catch (e) { return BaseResponse.error('Failed to load discount banks: ' + msg(e)); }
  }

  @Act('create') @Post('create-discount-banks') @HttpCode(200)
  async createBank(@Body() body: any) {
    try {
      const b = ci(body);
      if (trimOrNull(b.bankname) === null) return BaseResponse.badRequest('Bank name is required.');
      const name = str(b.bankname).trim();
      if (await this.repo.exists(BANK, `${this.repo.col(BANK, 'BankName')} = @n`, { n: name })) return BaseResponse.badRequest('A discount bank with this name already exists.');
      const now = localNow();
      const row = await this.repo.insert(BANK, {}, { BankName: name, Logo: trimOrNull(b.logo), IsActive: true, CreatedAt: now, UpdatedAt: now });
      return BaseResponse.success(bankOut(row), 'Discount bank created successfully.');
    } catch (e) { return BaseResponse.error('Failed to create discount bank: ' + msg(e)); }
  }

  @Act('edit') @Put('discount-banks/:id')
  async updateBank(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request payload.');
      const b = ci(body);
      const ex = await this.repo.first(BANK, '[Id] = @id', { id });
      if (!ex) return BaseResponse.badRequest('Discount bank not found.');
      const f: Record<string, unknown> = { UpdatedAt: localNow() };
      if (trimOrNull(b.bankname) !== null) {
        const n = str(b.bankname).trim();
        if (await this.repo.exists(BANK, `[Id] <> @id AND ${this.repo.col(BANK, 'BankName')} = @n`, { id, n })) return BaseResponse.badRequest('Another bank with this name already exists.');
        f.BankName = n;
      }
      if (b.logo != null) f.Logo = trimOrNull(b.logo);
      if (b.isactive != null) f.IsActive = truthy(b.isactive);
      const row = await this.repo.update(BANK, '[Id] = @id', { id }, {}, f, Object.keys(f));
      return BaseResponse.success(bankOut(row), 'Discount bank updated successfully.');
    } catch (e) { return BaseResponse.error('Failed to update discount bank: ' + msg(e)); }
  }

  @Act('delete') @Delete('discount-banks/:id')
  async deleteBank(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists(BANK, '[Id] = @id', { id }))) return BaseResponse.badRequest('Discount bank not found.');
      if (await this.repo.exists(CARD, `${this.repo.col(CARD, 'BankId')} = @id`, { id })) return BaseResponse.badRequest('Cannot delete bank with linked discount cards. Remove cards first.');
      await this.repo.remove(BANK, '[Id] = @id', { id });
      return BaseResponse.success('OK', 'Discount bank deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete discount bank: ' + msg(e)); }
  }

  // ------------------------------------------------------------------ cards
  @Act('view') @Get('discount-cards')
  async cardList(@Query('bankId') bankId?: string, @Query('activeOnly') activeOnly?: string) {
    try {
      const rows = await this.cards(Number(bankId) || undefined, truthy(activeOnly));
      return BaseResponse.success(rows, `Discount cards loaded. Count: ${rows.length}`);
    } catch (e) { return BaseResponse.error('Failed to load discount cards: ' + msg(e)); }
  }

  /** Used by the tablet / restaurant apps, which have no staff login. */
  @Public() @Get('discount-cards/active')
  async activeCards() { return this.cardList(undefined, 'true'); }

  @Act('view') @Get('discount-cards/:id')
  async cardById(@Param('id', ParseIntPipe) id: number) {
    try {
      const rows = (await this.db.query('hotel', this.listSql(`WHERE dc.${this.repo.col(CARD, 'Id')} = @id`), { id }));
      return rows[0] ? BaseResponse.success(rows[0], 'Discount card loaded.') : BaseResponse.badRequest('Discount card not found.');
    } catch (e) { return BaseResponse.error('Failed to load card: ' + msg(e)); }
  }

  @Act('create') @Post('discount-cards') @HttpCode(200)
  async createCard(@Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body);
      const bankId = Math.trunc(Number(b.bankid) || 0);
      if (bankId <= 0) return BaseResponse.badRequest('Bank is required.');
      if (trimOrNull(b.cardtype) === null) return BaseResponse.badRequest('CardType (Debit/Credit) is required.');
      const pct = Number(b.discountpercent) || 0;
      if (pct <= 0 || pct > 100) return BaseResponse.badRequest('DiscountPercent must be between 0.01 and 100.');
      if (!(await this.repo.exists(BANK, '[Id] = @id', { id: bankId }))) return BaseResponse.badRequest('Selected bank does not exist.');
      const cap = b.maxdiscountcap == null ? null : Number(b.maxdiscountcap);
      const now = localNow();
      const row = await this.repo.insert(CARD, {}, { BankId: bankId, CardType: str(b.cardtype).trim(), CardNetwork: b.cardnetwork == null ? null : str(b.cardnetwork).trim(), DiscountPercent: pct, MaxDiscountCap: cap && cap > 0 ? cap : null, CardImage: trimOrNull(b.cardimage), IsActive: true, CreatedAt: now, UpdatedAt: now });
      return BaseResponse.success(cardOut(row), 'Discount card created successfully.');
    } catch (e) { return BaseResponse.error('Failed to create discount card: ' + msg(e)); }
  }

  @Act('edit') @Put('discount-cards/:id')
  async updateCard(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    try {
      if (body == null || typeof body !== 'object') return BaseResponse.badRequest('Invalid request.');
      const b = ci(body);
      if (!(await this.repo.exists(CARD, '[Id] = @id', { id }))) return BaseResponse.badRequest('Discount card not found.');
      const f: Record<string, unknown> = { UpdatedAt: localNow() };
      const bankId = Math.trunc(Number(b.bankid) || 0);
      if (bankId > 0) {
        if (!(await this.repo.exists(BANK, '[Id] = @id', { id: bankId }))) return BaseResponse.badRequest('Selected bank does not exist.');
        f.BankId = bankId;
      }
      if (trimOrNull(b.cardtype) !== null) f.CardType = str(b.cardtype).trim();
      if (b.cardnetwork != null) f.CardNetwork = trimOrNull(b.cardnetwork);
      if (b.discountpercent != null) {
        const pct = Number(b.discountpercent);
        if (!(pct > 0) || pct > 100) return BaseResponse.badRequest('DiscountPercent must be between 0.01 and 100.');
        f.DiscountPercent = pct;
      }
      if (b.maxdiscountcap != null) f.MaxDiscountCap = Number(b.maxdiscountcap) > 0 ? Number(b.maxdiscountcap) : null;
      if (b.cardimage != null) f.CardImage = trimOrNull(b.cardimage);
      if (b.isactive != null) f.IsActive = truthy(b.isactive);
      const row = await this.repo.update(CARD, '[Id] = @id', { id }, {}, f, Object.keys(f));
      return BaseResponse.success(cardOut(row), 'Discount card updated successfully.');
    } catch (e) { return BaseResponse.error('Failed to update discount card: ' + msg(e)); }
  }

  @Act('delete') @Delete('discount-cards/:id')
  async deleteCard(@Param('id', ParseIntPipe) id: number) {
    try {
      if (!(await this.repo.exists(CARD, '[Id] = @id', { id }))) return BaseResponse.badRequest('Discount card not found.');
      await this.repo.remove(CARD, '[Id] = @id', { id });
      return BaseResponse.success('OK', 'Discount card deleted successfully.');
    } catch (e) { return BaseResponse.error('Failed to delete discount card: ' + msg(e)); }
  }

  /** What a card takes off a bill. Used by the restaurant / tablet apps. */
  @Public() @Post('calculate-discount') @HttpCode(200)
  async calculate(@Body() body: any) {
    try {
      const b = ci(body ?? {});
      const cardId = Math.trunc(Number(b.discountcardid) || 0);
      if (cardId <= 0) return BaseResponse.badRequest('DiscountCardId is required.');
      const bill = Number(b.billamount) || 0;
      if (bill <= 0) return BaseResponse.badRequest('BillAmount must be greater than zero.');
      const c = (await this.db.query('hotel', this.listSql(`WHERE dc.${this.repo.col(CARD, 'Id')} = @id`), { id: cardId }))[0];
      if (!c) return BaseResponse.badRequest('Selected discount card not found.');
      const bankActive = (await this.repo.first(BANK, '[Id] = @id', { id: c.bankId }))?.isActive;
      const res: any = { discountCardId: c.id, bankName: c.bankName, cardType: c.cardType, cardNetwork: c.cardNetwork, discountPercent: c.discountPercent, billAmount: bill, calculatedDiscount: 0, maxDiscountCap: c.maxDiscountCap, actualDiscount: 0, netPayableAmount: 0, isEligible: false, message: '' };
      if (!c.isActive || !bankActive) {
        Object.assign(res, { isEligible: false, netPayableAmount: bill, message: 'This card discount is currently inactive.' });
        return BaseResponse.success(res, res.message);
      }
      const calc = roundHalfEven2(bill * (c.discountPercent / 100));
      const actual = c.maxDiscountCap != null && c.maxDiscountCap > 0 && calc > c.maxDiscountCap ? c.maxDiscountCap : calc;
      const label = `${c.bankName} ${c.cardType} ${(c.cardNetwork ?? '').trim()}`;
      Object.assign(res, { calculatedDiscount: calc, actualDiscount: actual, netPayableAmount: Math.max(0, bill - actual), isEligible: true, message: `${label}: ${Number(c.discountPercent).toFixed(2)}% discount applied (Rs ${n0(actual)}).` });
      return BaseResponse.success(res, res.message);
    } catch (e) { return BaseResponse.error('Failed to calculate discount: ' + msg(e)); }
  }

  @Public() @Get('discount-banks-with-cards')
  async banksWithCards() {
    try {
      const banks = await this.repo.list(BANK, { where: `${this.repo.col(BANK, 'IsActive')} = 1`, orderBy: this.repo.col(BANK, 'BankName') });
      const cards = await this.cards(undefined, true);
      const out = banks.map((b: any) => ({ bankId: b.id, bankName: b.bankName, bankLogo: b.logo, cards: cards.filter((c: any) => c.bankId === b.id) }));
      return BaseResponse.success(out, `Loaded ${out.length} banks with active cards.`);
    } catch (e) { return BaseResponse.error('Failed to load banks with cards: ' + msg(e)); }
  }
}
