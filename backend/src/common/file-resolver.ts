import { Injectable } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DbService } from '../database/db.service.js';
import { uploadRoot } from './files.js';

const FOLDERS: Record<string, [string, string, string]> = {
  memberpic: ['MemberPhotos', 'members', 'member_photo'],
  associatepic: ['AssociatePhotos', 'associates', 'associate_files'],
  bankcheque: ['BankCheques', 'cheques', 'bank_cheques'],
  document: ['MemberDocuments', 'documents', 'member_documents'],
  paymentslip: ['PaymentSlips', 'paymentslips', 'payment_slips'],
};

/** The old "IFileResolverService": turns a stored file name into the address the apps open. Settings come from the AppSettings table, like before. */
@Injectable()
export class FileResolver {
  private cache: { at: number; map: Map<string, string> } | null = null;
  constructor(private db: DbService) {}

  private async settings(): Promise<Map<string, string>> {
    if (this.cache && Date.now() - this.cache.at < 600000) return this.cache.map;
    const map = new Map<string, string>();
    try {
      const rows = await this.db.query('gymkhana', `SELECT g.GroupName AS g, s.SettingKey AS k, s.SettingValue AS v FROM dbo.AppSettings s JOIN dbo.AppSettingGroups g ON s.GroupId = g.Id
        WHERE ISNULL(s.IsDeleted, 0) = 0 AND ISNULL(s.IsActive, 1) = 1 AND ISNULL(g.IsDeleted, 0) = 0 AND ISNULL(g.IsActive, 1) = 1`);
      for (const r of rows) map.set(`${r.g}|${r.k}`.toLowerCase(), r.v ?? '');
    } catch { /* settings unreadable: the built-in values are used */ }
    this.cache = { at: Date.now(), map };
    return map;
  }
  private async get(key: string, dflt: string): Promise<string> { const v = (await this.settings()).get(`gymkhanainformation|${key}`.toLowerCase()); return v ? v : dflt; }

  async resolve(memberId: string | null, fileName: string | null, category: string): Promise<string> {
    if (fileName == null || fileName.trim() === '') return '';
    fileName = fileName.trim();
    const baseUrl = (await this.get('URL', process.env.GYM_URL ?? 'http://182.180.113.190:153/')).replace(/\/+$/, '');
    const legacyPic = (await this.get('URLForPic', process.env.GYM_URL_FOR_PIC ?? 'http://182.180.113.190:153')).replace(/\/+$/, '');
    const mid = (await this.get('MidelPathPic', 'gymkhana')).replace(/^\/+|\/+$/g, '');
    if (/^https?:\/\//i.test(fileName)) return fileName;
    if (/^\/?Upload\//i.test(fileName)) return baseUrl + (fileName.startsWith('/') ? fileName : '/' + fileName);
    const [neu, legacy, web] = FOLDERS[category.toLowerCase()] ?? ['MiscUploads', 'misc', 'misc'];
    if (memberId && memberId.trim() !== '' && existsSync(join(uploadRoot(), neu, memberId, fileName))) return `${baseUrl}/Upload/${neu}/${memberId}/${fileName}`;
    if (!existsSync(join(uploadRoot(), legacy, fileName))) return `${legacyPic}:8080/${mid}/public/${web}/${fileName}`;
    return `${baseUrl}/Upload/${legacy}/${fileName}`;
  }
  memberPhoto(memberId: string, imagePath: string | null) { return this.resolve(memberId, imagePath, 'memberpic'); }
}
