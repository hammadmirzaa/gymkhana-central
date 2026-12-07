'use client';
import { useRef, useState } from 'react';
import { FileSpreadsheet, Plus, Trash2 } from 'lucide-react';
import { api, API_URL, ApiError, call, readToken } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { nowLocal, rs, showDay, today } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { Pager } from '@/components/Pager';

const PAGE = 30;

export default function ChargesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [dlg, setDlg] = useState<null | 'charge' | 'excel'>(null);
  const [del, setDel] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const data = useAsync(async () => { const j = await api<any>(`/api/FacilityCharge/get-all-invoices?page=${page}&pageSize=${PAGE}`); return j.data as { totalRecords: number; data: any[] }; }, [page]);
  const remove = async () => { setBusy(true); setErr(''); try { await call(`/api/FacilityCharge/delete-invoice/${del.id}`, { method: 'DELETE' }); toast('ok', 'Charge deleted.'); setDel(null); data.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <>
      <PageHeader title="Facility charges" sub="Charge one facility to many members at once, by member type or from an Excel sheet." action={can('FACILITY_CHARGE', 'create') && <div className="flex gap-2"><button className="btn btn-secondary" onClick={() => setDlg('excel')}><FileSpreadsheet className="h-4 w-4" /> From Excel</button><button className="btn btn-primary" onClick={() => setDlg('charge')}><Plus className="h-4 w-4" /> Charge members</button></div>} />
      {data.loading ? <TableSkeleton cols={6} rows={8} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : data.data!.data.length === 0 ? <EmptyState title="No charges yet" hint="Charges you apply appear here." /> : (
        <>
          <div className="card overflow-x-auto"><table className="w-full min-w-[700px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">No.</th><th className="px-4 py-3">Member</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Remarks</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>{data.data!.data.map((r) => <tr key={r.id} className="border-b border-line last:border-0"><td className="px-4 py-3 text-sm">{r.id}</td><td className="px-4 py-3"><b className="text-sm">{r.memberName}</b><div className="font-mono text-xs text-muted">{r.memberId}</div></td><td className="px-4 py-3 text-sm">{showDay(r.invoiceDate)}</td><td className="px-4 py-3 text-sm">{r.remarks || '-'}</td><td className="px-4 py-3 text-right text-sm font-semibold tabular-nums">{rs(r.netRate ?? r.subTotalAmount)}</td>
              <td className="px-4 py-3 text-right">{can('FACILITY_CHARGE', 'delete') && <button className="btn btn-secondary h-9" onClick={() => { setErr(''); setDel(r); }} aria-label={`Delete charge ${r.id}`}><Trash2 className="h-4 w-4" /></button>}</td></tr>)}</tbody></table></div>
          <Pager page={page} pageSize={PAGE} total={data.data!.totalRecords} onPage={setPage} />
        </>
      )}
      {dlg === 'charge' && <ChargeMembers onClose={() => setDlg(null)} onDone={() => { setDlg(null); setPage(1); data.reload(); }} />}
      {dlg === 'excel' && <FromExcel onClose={() => setDlg(null)} onDone={() => { setDlg(null); setPage(1); data.reload(); }} />}
      {del && <ConfirmDialog title="Delete this charge?" message={<>Delete charge <b>#{del.id}</b> of <b>Rs {rs(del.netRate ?? del.subTotalAmount)}</b> for <b>{del.memberName}</b>?{err && <span role="alert" className="mt-3 block rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-crimson-dark">{err}</span>}</>} confirmLabel="Delete" busy={busy} onConfirm={remove} onCancel={() => setDel(null)} />}
    </>
  );
}

function ChargeMembers({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [type, setType] = useState(''); const [fac, setFac] = useState(''); const [date, setDate] = useState(today()); const [remarks, setRemarks] = useState('');
  const [rows, setRows] = useState<{ memberId: string; fullName: string; on: boolean; rate: string; note: string }[] | null>(null);
  const [err, setErr] = useState(''); const [loading, setLoading] = useState(false); const [ask, setAsk] = useState(false);
  const types = useAsync(async () => ((await api<any>('/api/RegisterMembers/get-member-type')).data ?? []) as any[], []);
  const facs = useAsync(async () => { if (!type) return []; const j = await api<any>(`/api/RegisterMembers/facilities/member-type/${encodeURIComponent(type)}`); return (j.responseCode === 204 ? [] : j.data) as any[]; }, [type]);
  const load = async () => {
    setErr(''); if (!type || !fac) return setErr('Choose the member type and the facility.');
    setLoading(true);
    try { const j = await api<any>(`/api/FacilityCharge/members-by-facility-member-type?facilityCode=${encodeURIComponent(fac)}&memberTypeId=${encodeURIComponent(type)}`); const rate = (facs.data ?? []).find((f) => f.facilityCode === fac)?.defaultRate ?? 0; setRows(j.responseCode === 204 ? [] : j.data.map((m: any) => ({ memberId: m.memberId, fullName: m.fullName, on: true, rate: String(rate), note: '' }))); } catch (e: any) { setErr(e.message); } finally { setLoading(false); }
  };
  const chosen = (rows ?? []).filter((r) => r.on);
  const check = () => {
    setErr('');
    if (!chosen.length) return setErr('Tick at least one member.');
    if (chosen.some((r) => !(Number(r.rate) > 0))) return setErr('Every ticked member needs a rate above 0.');
    setAsk(true);
  };
  const apply = async () => {
    setAsk(false);
    const ts = nowLocal();
    try {
      const j = await call<any>('/api/FacilityCharge/apply-facility-charges', { method: 'POST', body: { invoiceMaster: { invoiceDate: date, paymentMode: 'Credit', rowAddUser: String(user?.userId ?? 0), createdAt: ts, updatedAt: ts, remarks }, tblInvoiceDetail: { facilityCode: fac, qty: 1, rowAddUser: user?.userId ?? 0, createdAt: ts, updatedAt: ts }, memberCharges: chosen.map((r) => ({ memberId: r.memberId, rate: Number(r.rate), memberRemarks: r.note })) } });
      toast('ok', String(j.data)); onDone();
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal title="Charge a facility to members" onClose={onClose} wide>
      <div className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Member type" htmlFor="c-type"><select id="c-type" className="input" value={type} onChange={(e) => { setType(e.target.value); setFac(''); setRows(null); }}><option value="">Choose...</option>{(types.data ?? []).map((t) => <option key={t.id} value={t.memberId}>{t.memberDescription}</option>)}</select></Field>
          <Field label="Facility" htmlFor="c-fac"><select id="c-fac" className="input" value={fac} onChange={(e) => { setFac(e.target.value); setRows(null); }} disabled={!type}><option value="">Choose...</option>{(facs.data ?? []).map((f) => <option key={f.facilityCode} value={f.facilityCode}>{f.facilityDescription} ({rs(f.defaultRate)})</option>)}</select></Field>
          <Field label="Invoice date" htmlFor="c-date"><input id="c-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Remarks" htmlFor="c-rem"><input id="c-rem" className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>{loading ? 'Loading...' : 'Show members'}</button>
        {rows && (rows.length === 0 ? <p className="text-sm text-muted">No members of this type.</p> : (
          <div className="card max-h-80 overflow-auto"><table className="w-full min-w-[520px]"><thead className="sticky top-0 bg-white"><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2"><input type="checkbox" aria-label="Tick all" checked={rows.every((r) => r.on)} onChange={(e) => setRows(rows.map((r) => ({ ...r, on: e.target.checked })))} className="h-4 w-4 accent-[#A80000]" /></th><th className="px-3 py-2">Member</th><th className="px-3 py-2">Rate</th><th className="px-3 py-2">Note</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={r.memberId} className="border-b border-line last:border-0"><td className="px-3 py-2"><input type="checkbox" className="h-4 w-4 accent-[#A80000]" aria-label={`Charge ${r.fullName}`} checked={r.on} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} /></td><td className="px-3 py-2 text-sm"><b>{r.fullName}</b> <span className="font-mono text-xs text-muted">{r.memberId}</span></td><td className="px-3 py-2"><input type="number" min="0" step="any" className="input h-9 w-28" aria-label={`Rate for ${r.fullName}`} value={r.rate} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, rate: e.target.value } : x)))} /></td><td className="px-3 py-2"><input className="input h-9" aria-label={`Note for ${r.fullName}`} value={r.note} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, note: e.target.value } : x)))} /></td></tr>)}</tbody></table></div>))}
        <div className="flex items-center justify-between gap-2"><span className="text-sm text-muted">{rows ? `${chosen.length} member(s) ticked` : ''}</span><div className="flex gap-2"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={check} disabled={!rows}>Apply charges</button></div></div>
        {ask && <ConfirmDialog title="Charge these members?" message={<>This adds an invoice for <b>{chosen.length}</b> member(s), <b>Rs {rs(chosen.reduce((t, r) => t + Number(r.rate), 0))}</b> in all. Each can be deleted later from the list.</>} confirmLabel="Yes, charge them" onConfirm={apply} onCancel={() => setAsk(false)} />}
      </div>
    </Modal>
  );
}

function FromExcel({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const file = useRef<File | null>(null);
  const [name, setName] = useState('');
  const [fac, setFac] = useState(''); const [date, setDate] = useState(today());
  const [preview, setPreview] = useState<any[] | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const send = async (path: string) => {
    const fd = new FormData(); fd.append('file', file.current!);
    const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${readToken() ?? ''}` }, body: fd }).catch(() => { throw new ApiError('Cannot reach the server. Check your network connection and try again.'); });
    if (res.status === 403) throw new ApiError('You do not have permission to do this.');
    return res.json();
  };
  const doPreview = async () => {
    setErr(''); if (!file.current) return setErr('Choose an Excel file first.');
    setBusy(true);
    try { const j = await send('/api/FacilityCharge/preview-excel'); if (j.responseCode === 200) setPreview(j.data); else if (j.responseCode === 204) { setPreview([]); } else setErr(j.responseMessage); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const doImport = async () => {
    setErr(''); if (!fac.trim()) return setErr('Enter the facility code to charge.');
    setBusy(true);
    try { const j = await send(`/api/FacilityCharge/charge-from-excel?facilityCode=${encodeURIComponent(fac.trim())}&invoiceDate=${date}&rowAddUser=${user?.userId ?? 0}`); if (j.responseCode === 200) { toast('ok', 'Charges applied from the Excel sheet.'); onDone(); } else setErr(j.responseMessage); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Charge members from an Excel sheet" onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-sm text-muted">First row is the heading. Columns: member ID, name, amount, remarks. Rows without a member ID or a number amount are skipped.</p>
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <Field label="Excel file (.xlsx or .xls)" htmlFor="x-file"><input id="x-file" type="file" accept=".xlsx,.xls" className="input h-auto py-2" onChange={(e) => { file.current = e.target.files?.[0] ?? null; setName(file.current?.name ?? ''); setPreview(null); }} /></Field>
        <button className="btn btn-secondary" onClick={doPreview} disabled={busy || !name}>Preview rows</button>
        {preview && (preview.length === 0 ? <p className="text-sm text-muted">No valid rows found.</p> : <div className="card max-h-60 overflow-auto"><table className="w-full"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2">Member ID</th><th className="px-3 py-2">Name</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">Remarks</th></tr></thead><tbody>{preview.map((r, i) => <tr key={i} className="border-b border-line last:border-0 text-sm"><td className="px-3 py-2 font-mono text-xs">{r.memberId}</td><td className="px-3 py-2">{r.fullName}</td><td className="px-3 py-2 text-right tabular-nums">{rs(r.rate)}</td><td className="px-3 py-2">{r.remarks}</td></tr>)}</tbody></table></div>)}
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Facility code" htmlFor="x-fac" hint="For example 21001"><input id="x-fac" className="input" value={fac} onChange={(e) => setFac(e.target.value)} /></Field><Field label="Invoice date" htmlFor="x-date"><input id="x-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
        <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={doImport} disabled={busy || !preview?.length}>Apply charges</button></div>
      </div>
    </Modal>
  );
}
