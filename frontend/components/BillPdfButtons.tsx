'use client';
import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { billFileName, fetchBillPdf, printBlob, saveBlob } from '@/lib/bill-pdf';

/** Print and Download for one bill (the PDF with the Office, Member and Bank copies). The file is named "<Member name> - <Month> <Year> Bill.pdf". */
export function BillPdfButtons({ memberId, memberName, billId, month, year }: { memberId: string; memberName: string; billId: number; month?: number | null; year?: number | null }) {
  const [busy, setBusy] = useState<'print' | 'download' | null>(null);
  const [error, setError] = useState('');
  const run = async (what: 'print' | 'download') => {
    setBusy(what); setError('');
    try {
      const blob = await fetchBillPdf(memberId, billId);
      if (what === 'print') printBlob(blob); else saveBlob(blob, billFileName(memberName, month, year));
    } catch (e: any) { setError(e?.message ?? 'The bill could not be created.'); } finally { setBusy(null); }
  };
  return (
    <div>
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => run('print')}><Printer className="h-4 w-4" aria-hidden /> {busy === 'print' ? 'Preparing…' : 'Print bill'}</button>
        <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => run('download')}><Download className="h-4 w-4" aria-hidden /> {busy === 'download' ? 'Preparing…' : 'Download PDF'}</button>
      </div>
      {error && <p role="alert" className="mt-2 rounded-md bg-crimson-soft px-3 py-2 text-sm text-crimson">{error}</p>}
    </div>
  );
}
