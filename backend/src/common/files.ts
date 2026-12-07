import { existsSync, mkdirSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';
import { config } from '../config.js';

/** The folder every upload lives under (the old API's "Upload" folder). */
export const uploadRoot = (): string => resolve(config.uploadDir || join(process.cwd(), 'Upload'));

/**
 * Joins parts under the upload folder and refuses anything that would leave it (the old delete-file accepted "..\..").
 * Returns null when the path is unsafe.
 */
export function safeUploadPath(...parts: string[]): string | null {
  const root = uploadRoot();
  const p = resolve(root, ...parts);
  return p === root || p.startsWith(root + sep) ? p : null;
}

/** Old FileDeleteService: delete one stored file by folder / member / plain file name (never a path). */
export function deleteStoredFile(folder: string, memberId: string, fileName: string | null | undefined): void {
  if (!fileName || /[\/]/.test(fileName) || !memberId || /[\/]/.test(memberId)) return;
  const p = safeUploadPath(folder, memberId, fileName);
  try {
    if (p && existsSync(p)) unlinkSync(p);
    const dir = safeUploadPath(folder, memberId); // tidy up: the member's folder goes when its last file does
    if (dir && existsSync(dir) && readdirSync(dir).length === 0) rmdirSync(dir);
  } catch { /* a locked or missing file must not break the delete */ }
}

export function ensureDir(p: string): string { mkdirSync(p, { recursive: true }); return p; }

/** Only these file kinds may be uploaded (photos, scans, PDFs). */
export const ALLOWED_UPLOAD_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.pdf']);
export const isAllowedUpload = (fileName: string): boolean => ALLOWED_UPLOAD_EXT.has(extname(fileName).toLowerCase());
export const safeBase = (n: string): string => basename(n);
