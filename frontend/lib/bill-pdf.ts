import { API_URL, ApiError, readToken } from './api';
import { MONTHS } from './members';

/** Fetches the member's bill PDF from the server (the bill the screen is showing). */
export async function fetchBillPdf(memberId: string, billId?: number): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/Reception/member-bill-pdf?memberId=${encodeURIComponent(memberId)}${billId ? `&billId=${billId}` : ''}`, { headers: { Authorization: `Bearer ${readToken() ?? ''}` } });
  } catch { throw new ApiError('Cannot reach the server. Check your network connection and try again.'); }
  if (res.status === 403) throw new ApiError('You do not have permission to print bills.');
  if (res.status === 401) throw new ApiError('Your session has ended. Please sign in again.');
  if (!res.ok) throw new ApiError((await res.text().catch(() => '')) || 'The bill could not be created.');
  return res.blob();
}

/** "Ramiz Bashir - November 2026 Bill.pdf" */
export const billFileName = (memberName: string, month: number | null | undefined, year: number | null | undefined) =>
  `${(memberName || 'Member').replace(/[\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()} - ${MONTHS[(month ?? 1) - 1]} ${year ?? ''} Bill.pdf`;

export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Opens the browser's print dialog for the PDF without leaving the page. */
export function printBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.src = url;
  frame.onload = () => { setTimeout(() => { frame.contentWindow?.focus(); frame.contentWindow?.print(); }, 300); };
  document.body.appendChild(frame);
  setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 120000);
}
