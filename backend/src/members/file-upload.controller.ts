import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Post, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { existsSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { memoryStorage } from 'multer';
import { BaseResponse } from '../common/base-response.js';
import { LoggedIn, type AuthUser } from '../auth/auth.decorators.js';
import { PermissionService } from '../auth/permission.service.js';
import { ensureDir, isAllowedUpload, safeUploadPath } from '../common/files.js';

const MAX_BYTES = 10 * 1024 * 1024;
const upload = () => FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });
const SAFE_ID = /^[A-Za-z0-9._ -]{1,64}$/;
const lower = (v: unknown) => String(v ?? '').toLowerCase();

const MEMBER_FOLDER: Record<string, [string, string]> = { memberpic: ['MemberPhotos', 'member_'], associatepic: ['AssociatePhotos', 'associate_'], bankcheque: ['BankCheques', 'cheque_'], document: ['MemberDocuments', 'doc_'], paymentslip: ['PaymentSlips', 'slip_'] };
const LOGO_FOLDER: Record<string, [string, string]> = { item: ['Images/Items', 'item_'], club: ['Images/ClubLogos', 'club_'], mainhead: ['Images/MainHeads', 'mainhead_'], deal: ['Images/Deals', 'deal_'], discountbank: ['DiscountCards/BankLogos', 'file_'], discountcard: ['DiscountCards/Cards', 'file_'], logo: ['Logo', 'logo_'], 'card-front': ['Cards', 'cardfront_'], 'card-back': ['Cards', 'cardback_'] };
const FILES_FOLDER: Record<string, [string, string]> = { item: ['Images/Items', 'item_'], mainhead: ['Images/MainHeads', 'mainhead_'], club: ['Images/ClubLogos', 'club_'], deal: ['Images/Deals', 'deal_'], discountbank: ['DiscountCards/BankLogos', 'bank_'], discountcard: ['DiscountCards/Cards', 'card_'], profile: ['Users/ProfilePhotos', 'profile_'] };

/**
 * Photos, cheque scans and documents. Same addresses and answers as before; additions: only photo / scan / PDF files up
 * to 10 MB are accepted, names can never point outside the upload folder, and a login is required.
 */
@Controller('api/FileUpload')
export class FileUploadController {
  constructor(private perms: PermissionService) {}

  private store(folder: string, prefix: string, file: Express.Multer.File | undefined, ...sub: string[]) {
    if (!file || !file.size) return { error: BaseResponse.badRequest('No file received.') };
    if (!isAllowedUpload(file.originalname)) return { error: BaseResponse.badRequest('Only photos (jpg, png, gif, webp, bmp) and PDF files can be uploaded.') };
    const dir = safeUploadPath(folder, ...sub);
    if (!dir) return { error: BaseResponse.badRequest('Invalid category specified.') };
    ensureDir(dir);
    const name = `${prefix}${(BigInt(Date.now()) * 10000n + 621355968000000000n).toString()}${extname(file.originalname).toLowerCase()}`;
    writeFileSync(join(dir, name), file.buffer);
    return { name, url: `/Upload/${folder}/${sub.length ? sub.join('/') + '/' : ''}${name}` };
  }

  @LoggedIn() @Post('upload-member-file') @HttpCode(200) @UseInterceptors(upload())
  async member(@Query('memberId') qMember: string, @Query('category') qCat: string, @Body() body: any, @UploadedFile() file: Express.Multer.File, @Req() req: { user: AuthUser }) {
    const memberId = String(qMember ?? body?.memberId ?? ''), category = String(qCat ?? body?.category ?? '');
    if (!(await this.perms.can(req.user, 'REGISTERATION', 'create')) && !(await this.perms.can(req.user, 'REGISTERATION', 'edit')) && !(await this.perms.can(req.user, 'PAYMENT', 'create'))) throw new ForbiddenException('You do not have permission to upload member files.');
    if (!SAFE_ID.test(memberId)) return BaseResponse.badRequest('A valid member id is required.');
    const [folder, prefix] = MEMBER_FOLDER[lower(category)] ?? ['MiscUploads', 'file_'];
    const r = this.store(folder, prefix, file, memberId);
    // the old API answered Success(data = text, message = path): the dashboard reads the path from the message
    return r.error ?? BaseResponse.success('File uploaded successfully.', r.url);
  }

  @LoggedIn() @Post('upload-logo/card-file') @HttpCode(200) @UseInterceptors(upload())
  async logo(@Query('category') category: string, @UploadedFile() file: Express.Multer.File) {
    const [folder, prefix] = LOGO_FOLDER[lower(category)] ?? ['MiscUploads', 'file_'];
    const r = this.store(folder, prefix, file);
    return r.error ?? BaseResponse.success('Files uploaded successfully.', r.url);
  }

  @LoggedIn() @Post('upload-files') @HttpCode(200) @UseInterceptors(upload())
  async files(@Query('category') category: string, @UploadedFile() file: Express.Multer.File) {
    const [folder, prefix] = FILES_FOLDER[lower(category)] ?? ['MiscUploads', 'file_'];
    const r = this.store(folder, prefix, file);
    return r.error ?? BaseResponse.success('File uploaded successfully.', r.url);
  }

  @LoggedIn() @Get('get-uploaded-files')
  getFiles(@Query('memberId') memberId?: string, @Query('category') category?: string) {
    const list = (folder: string, url: string, ...sub: string[]) => {
      const dir = safeUploadPath(folder, ...sub);
      if (!dir || !existsSync(dir)) return null;
      const names = readdirSync(dir).filter((n) => statSync(join(dir, n)).isFile());
      return names.length ? names.map((n) => `${url}${n}`) : [];
    };
    if (!memberId || !memberId.trim()) {
      const c = lower(category), folder = c === 'logo' ? 'Logo' : c === 'card' ? 'Cards' : 'MiscUploads';
      const r = list(folder, `/Upload/${folder}/`);
      if (r === null) return BaseResponse.fail(204, 'No files found for the specified category.');
      return r.length ? BaseResponse.success(r, 'Files retrieved successfully.') : BaseResponse.fail(204, 'No files found in the specified folder.');
    }
    if (!SAFE_ID.test(memberId)) return BaseResponse.badRequest('A valid member id is required.');
    const [folder] = MEMBER_FOLDER[lower(category)] ?? ['MiscUploads'];
    const r = list(folder, `/Upload/${folder}/${memberId}/`, memberId);
    if (r === null) return BaseResponse.fail(204, 'No files found for the specified member and category.');
    return r.length ? BaseResponse.success(r, 'Files retrieved successfully.') : BaseResponse.fail(204, 'No files found in the specified folder.');
  }

  /** Deletes one uploaded file. Paths are checked: anything outside the upload folder is refused (the old API accepted "..\\..\\"). */
  @LoggedIn() @Delete('delete-file')
  deleteFile(@Query('filePath') filePath: string) {
    if (!filePath || !filePath.trim()) return BaseResponse.badRequest('File path cannot be empty.');
    const rel = filePath.replace(/^[/\\]+/, '').replace(/^upload[/\\]/i, '');
    const p = safeUploadPath(rel);
    if (!p) return BaseResponse.badRequest('Invalid file path.');
    if (!existsSync(p) || !statSync(p).isFile()) return BaseResponse.notFound('File not found.');
    try { unlinkSync(p); return BaseResponse.success('File deleted successfully.'); } catch (e) { return BaseResponse.error('Error deleting file: ' + String((e as Error).message)); }
  }
}
