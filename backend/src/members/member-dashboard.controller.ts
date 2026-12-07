import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { DbService } from '../database/db.service.js';
import { ci } from '../common/dotnet-json.js';
import { Require } from '../auth/auth.decorators.js';

const M = 'gymkhana.TblMember';
/** Membership status codes: the old dashboard's counters. */
const STATUS_FIELDS: [string, number][] = [['activeMember', 1], ['suspended', 5], ['closeBlock', 2], ['freeze', 3], ['terminate', 4], ['waitingInterview', 6], ['defer', 7], ['absent', 8], ['reject', 9]];

@Controller('api/MemberDashboard')
export class MemberDashboardController {
  constructor(private repo: EntityRepo, private db: DbService) {}

  /** Members grouped by occupation (blank = "Unknown"), biggest group first. */
  @Require('MEMBER', 'view') @Get('occupation-members-all')
  async occupations() {
    const rows = await this.db.query('gymkhana', `SELECT [Id] AS id, ${this.repo.col(M, 'MemberId')} AS memberId, ${this.repo.col(M, 'FullName')} AS fullName, ${this.repo.col(M, 'Phone')} AS phone, ${this.repo.col(M, 'Nic')} AS nic, ${this.repo.col(M, 'MemberShipStatus')} AS memberShipStatus, ${this.repo.col(M, 'BOccupation')} AS occupation FROM dbo.[${this.repo.desc(M).table}]`);
    const groups = new Map<string, any[]>(); // case-insensitive grouping, first spelling wins
    const spell = new Map<string, string>();
    for (const r of rows) {
      const occ = r.occupation && String(r.occupation).trim() ? String(r.occupation).trim() : 'Unknown';
      r.occupation = occ;
      const k = occ.toLowerCase();
      if (!groups.has(k)) { groups.set(k, []); spell.set(k, occ); }
      groups.get(k)!.push(r);
    }
    const cmp = (a: any, b: any) => String(a ?? '').localeCompare(String(b ?? ''), 'en', { sensitivity: 'variant' });
    const data = [...groups.entries()].map(([k, members]) => ({ occupation: spell.get(k), count: members.length, members: members.sort((x, y) => cmp(x.fullName, y.fullName) || cmp(x.memberId, y.memberId)) })).sort((a, b) => b.count - a.count);
    return { isSuccess: true, message: 'Occupation-wise members loaded', data, totalMembers: rows.length, totalOccupations: data.length };
  }

  /**
   * Member counters (status, type, gender) for the Member dashboard. selectType 0 = member detail.
   * The billing figures (selectType 1) need the payments tables and arrive with Day 5.
   */
  @Require('MEMBER', 'view') @Post('getMemberInfo') @HttpCode(200)
  async info(@Body() body: any) {
    const b = ci(body ?? {});
    const t = String(b.selecttype ?? '0').toLowerCase();
    if (t === '1' || t === 'billing') return { isSuccess: false, message: 'Billing figures are not available yet (arrive with the payments screens).' };
    const out: any = {};
    const stat = await this.db.query('gymkhana', `SELECT ${this.repo.col(M, 'MemberShipStatus')} AS s, COUNT(*) AS n FROM dbo.[${this.repo.desc(M).table}] GROUP BY ${this.repo.col(M, 'MemberShipStatus')}`);
    let total = 0;
    for (const [name, code] of STATUS_FIELDS) { out[name] = stat.find((r) => r.s === code)?.n ?? 0; total += out[name]; }
    out.totalMember = total;
    const mt = 'gymkhana.MemberType';
    const types = await this.repo.list(mt);
    const counts = await this.db.query('gymkhana', `SELECT ${this.repo.col(M, 'MemberType')} AS t, COUNT(*) AS n FROM dbo.[${this.repo.desc(M).table}] GROUP BY ${this.repo.col(M, 'MemberType')}`);
    out.memberTypeCount = types.map((x: any) => ({ typeName: x.memberDescription, count: counts.find((c) => c.t === x.memberId)?.n ?? 0 }));
    const g = await this.db.query('gymkhana', `SELECT LOWER(${this.repo.col(M, 'PGender')}) AS g, COUNT(*) AS n FROM dbo.[${this.repo.desc(M).table}] GROUP BY LOWER(${this.repo.col(M, 'PGender')})`);
    out.male = g.find((r) => r.g === 'male')?.n ?? 0;
    out.female = g.find((r) => r.g === 'female')?.n ?? 0;
    return { isSuccess: true, message: 'Record fetched successfully', memberDetail: out };
  }
}
