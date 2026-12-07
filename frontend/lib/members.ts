import { z } from 'zod';
import { API_URL, ApiError, readToken } from './api';

/** Membership status codes (same numbers the database and the old software use). */
export const STATUS: Record<number, string> = { 0: 'Not set', 1: 'Active', 2: 'Closed', 3: 'Frozen', 4: 'Terminated', 5: 'Suspended', 6: 'Waiting interview', 7: 'Deferred', 8: 'Absent', 9: 'Rejected' };
export const STATUS_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => ({ value: v, label: STATUS[v] }));
/** Chip colours: green when active, dark when ended, amber for in-between. */
export const statusTone = (s: number | null | undefined) => (s === 1 ? 'bg-ok/10 text-ok' : s === 4 || s === 9 || s === 2 ? 'bg-ink text-white' : s === 0 || s == null ? 'bg-paper text-muted' : 'bg-warn/15 text-warn');

export const TITLES = ['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Col', 'Maj', 'Brig', 'Capt'];

/** The photo or scan of a member: the server stores only the file name; the address is built from the folder it lives in. */
export const FOLDERS = { memberpic: 'MemberPhotos', associatepic: 'AssociatePhotos', bankcheque: 'BankCheques', document: 'MemberDocuments' } as const;
export type UploadKind = keyof typeof FOLDERS;
export const fileUrl = (kind: UploadKind, memberId: string, name?: string | null) => (name && name !== '-' ? `${API_URL}/Upload/${FOLDERS[kind]}/${encodeURIComponent(memberId)}/${encodeURIComponent(name)}` : '');

/** Sends a photo / scan / PDF; resolves with the stored file name. */
export async function uploadMemberFile(memberId: string, kind: UploadKind, file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new ApiError('That file is too large. Please choose one under 10 MB.');
  const fd = new FormData();
  fd.append('file', file);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/FileUpload/upload-member-file?memberId=${encodeURIComponent(memberId)}&category=${kind}`, { method: 'POST', headers: { Authorization: `Bearer ${readToken() ?? ''}` }, body: fd });
  } catch { throw new ApiError('Cannot reach the server. Check your network connection and try again.'); }
  const j = await res.json().catch(() => null);
  if (res.status === 403) throw new ApiError('You do not have permission to upload files.');
  if (!res.ok || j?.responseCode !== 200) throw new ApiError(j?.responseMessage ?? j?.message ?? 'The file could not be uploaded.');
  return String(j.responseMessage).split('/').pop() as string; // the server answers with the path
}

// ---------------------------------------------------------------- validation (rules taken from the old registration form)
const phone = /^(\+923\d{9}|03\d{9})$/;
const req = (label: string, max = 100) => z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
const opt = (max = 150) => z.string().trim().max(max, 'Too long').optional().or(z.literal(''));
const optPhone = z.string().trim().optional().or(z.literal('')).refine((v) => !v || phone.test(v), 'Use 03001234567 or +923001234567');
const optEmail = z.string().trim().optional().or(z.literal('')).refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Enter a valid e-mail address');
const money = (label: string) => z.preprocess((v) => (v === '' || v == null ? 0 : v), z.coerce.number({ error: `${label} must be a number` }).min(0, `${label} cannot be below 0`));
const optMoney = z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number({ error: 'Must be a number' }).min(0, 'Cannot be below 0').optional());
const day = (label: string) => z.string().min(1, `${label} is required`).refine((v) => !Number.isNaN(Date.parse(v)), `${label} is not a valid date`);
const optDay = z.string().optional().or(z.literal('')).refine((v) => !v || !Number.isNaN(Date.parse(v)), 'Not a valid date');

export const step1Schema = z.object({
  memberId: z.string().trim().regex(/^\d{2}-\d{6}-\d{2}$/, 'Use the format 01-000123-00'),
  memberType: z.string().min(1, 'Choose a member type'),
  title: z.string().min(1, 'Choose a title'),
  fullName: req('Full name', 150),
  dateOfBirth: day('Date of birth'),
  joiningDate: day('Joining date'),
  memberShipAmount: money('Membership amount'),
  openingBalance: money('Opening balance'),
  effectiveDate: optDay,
  expirationDate: optDay,
  stopBillGeneration: z.boolean(),
  bankDetails: z.array(z.object({ bankName: req('Bank name', 100), chequeDate: optDay, chequeNo: opt(40), amount: optMoney, filePath: z.string().optional() })),
}).refine((v) => !v.expirationDate || !v.effectiveDate || v.expirationDate >= v.effectiveDate, { message: 'Expiry cannot be before the effective date', path: ['expirationDate'] });

export const step2Schema = z.object({ memberShipStatus: z.coerce.number().int().min(1, 'Choose a status').max(9) });

export const step3Schema = z.object({
  fatherName: z.string().trim().max(100).optional().or(z.literal('')).refine((v) => !v || /^[A-Za-z .'-]+$/.test(v), 'Use letters only'),
  gender: z.string().min(1, 'Choose a gender'),
  marriedStatus: opt(30), marriageAnniversary: optDay,
  nIC: z.string().trim().optional().or(z.literal('')).refine((v) => !v || /^\d{5}-\d{7}-\d$/.test(v), 'Use the format 12345-1234567-1'),
  phone: optPhone, fax: opt(30), email: optEmail, city: opt(60), country: opt(60),
  pin: z.string().trim().max(10).optional().or(z.literal('')).refine((v) => !v || /^\d{4,10}$/.test(v), 'Use 4 to 10 digits'),
  bOccupation: opt(80), bCompanyName: opt(100), bJobTitle: opt(80),
  memberShipCardNo: opt(40), cardExpiryDate: optDay, deviceId: opt(100), referenceMemberId: opt(20), mdMemberShipManager: opt(80), limit: optMoney,
  mName: opt(100), mPhone: optPhone, mEmail: optEmail, mCity: opt(60), mFax: opt(30), mAccountNo: opt(30), mContactInfo: opt(150), mBillingAddress: opt(200),
});

export const associateSchema = z.object({
  memberName: req('Name', 100), relationToMainAccount: req('Relation', 40), memberRelationId: z.string().optional(), memberGender: z.string().min(1, 'Choose'),
  memberDob: optDay, memberJoiningDate: optDay, cnic: opt(20), rfcode: opt(40), associatePhotoPath: z.string().optional(),
  ageLimit: optMoney, memberAge: optMoney,
});
export const step4Schema = z.object({ associates: z.array(associateSchema) });
export const step5Schema = z.object({ documents: z.array(z.object({ documentName: req('Document name', 100), documentPath: z.string().min(1, 'Upload the file') })) });
export const step6Schema = z.object({
  facilities: z.array(z.object({ facilityCode: z.string().min(1), facilityDescription: z.string().optional(), facilityRate: optMoney, customizeRate: money('Rate'), activeDocDate: optDay, deActiveDocDate: optDay, isActive: z.boolean(), isAssociateMembers: z.boolean() })),
  familyPackage: z.boolean(),
});

export const statusSchema = z.object({ memberId: z.string().min(1, 'Choose a member'), membershipStatus: z.coerce.number().int().min(1, 'Choose a status').max(9, 'Choose a status') });
export const letterRejectSchema = z.object({ remarks: z.string().trim().min(3, 'Please give a reason (at least 3 characters)').max(300, 'Too long') });

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** "2026-12-01T00:00:00" -> "2026-12-01" for a date input. */
export const dayOf = (v: unknown) => (typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : '');
export const money0 = (n: unknown) => (n == null || n === '' ? '-' : Number(n).toLocaleString('en-PK', { maximumFractionDigits: 0 }));
export const showDay = (v: unknown) => { const s = dayOf(v); if (!s) return '-'; const [y, m, d] = s.split('-'); return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]}-${y}`; };

/** Rupee amounts as the club writes them: 12,500 (no decimals unless there are some). */
export const rs = (n: unknown) => (n == null || n === '' || Number.isNaN(Number(n)) ? '-' : Number(n).toLocaleString('en-PK', { maximumFractionDigits: 2 }));
export const nowLocal = () => { const d = new Date(), p = (x: number) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
