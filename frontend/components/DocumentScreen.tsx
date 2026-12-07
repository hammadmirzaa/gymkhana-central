'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { nowLocal, rs, showDay, today } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from './ui';
import { MemberPicker, type PickedMember } from './MemberPicker';
import { Pager } from './Pager';

export interface DocCfg {
  title: string; sub: string; singular: string; right: string; base: string;
  list: string; listKey: string; listTotal: string; masterKey: string; detailKey: string; saveUrl: string; deleteUrl: (id: number) => string;
}
const PAGE = 30;
type Line = { facilityCode: string; qty: string; rate: string };

/** Invoices and credit notes are the same document: a member, a date, lines (facility, quantity, rate) and totals. */
export function DocumentScreen({ cfg }: { cfg: DocCfg }) {
  const { can, user } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [del, setDel] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const data = useAsync(async () => { const j = await api<any>(`${cfg.base}${cfg.list}?page=${page}&pageSize=${PAGE}`); return j.responseCode === 204 ? { total: 0, rows: [] } : { total: j.data[cfg.listTotal], rows: j.data[cfg.listKey] }; }, [page]);
  const remove = async () => { setBusy(true); setErr(''); try { await call(cfg.deleteUrl(del.id), { method: 'DELETE' }); toast('ok', `${cfg.singular} deleted.`); setDel(null); data.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <>
      <PageHeader title={cfg.title} sub={cfg.sub} action={can(cfg.right, 'create') && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> New {cfg.singular.toLowerCase()}</button>} />
      {data.loading ? <TableSkeleton cols={6} rows={8} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : data.data!.rows.length === 0 ? <EmptyState title={`No ${cfg.title.toLowerCase()} yet`} hint={`A ${cfg.singular.toLowerCase()} you create appears here.`} /> : (
        <>
          <div className="card overflow-x-auto"><table className="w-full min-w-[700px]">
            <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">No.</th><th className="px-4 py-3">Member</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Lines</th><th className="px-4 py-3">Remarks</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>{data.data!.rows.map((r: any) => { const m = r[cfg.masterKey], d = r[cfg.detailKey] ?? []; return (
              <tr key={m.id} className="border-b border-line last:border-0"><td className="px-4 py-3 text-sm">{m.id}</td><td className="px-4 py-3 font-mono text-xs">{m.memberId}</td><td className="px-4 py-3 text-sm">{showDay(m.invoiceDate)}</td><td className="px-4 py-3 text-sm">{d.map((x: any) => x.facilityCode).join(', ') || '-'}</td><td className="px-4 py-3 text-sm">{m.remarks || '-'}</td><td className="px-4 py-3 text-right text-sm font-semibold tabular-nums">{rs(m.invoiceAmount)}</td>
                <td className="px-4 py-3 text-right">{can(cfg.right, 'delete') && <button className="btn btn-secondary h-9" onClick={() => { setErr(''); setDel(m); }} aria-label={`Delete ${cfg.singular.toLowerCase()} ${m.id}`}><Trash2 className="h-4 w-4" /></button>}</td></tr>); })}</tbody></table></div>
          <Pager page={page} pageSize={PAGE} total={data.data!.total} onPage={setPage} />
        </>
      )}
      {adding && <NewDoc cfg={cfg} userId={user?.userId ?? 0} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setPage(1); data.reload(); }} />}
      {del && <ConfirmDialog title={`Delete this ${cfg.singular.toLowerCase()}?`} message={<>Delete {cfg.singular.toLowerCase()} <b>#{del.id}</b> of <b>Rs {rs(del.invoiceAmount)}</b> for <span className="font-mono">{del.memberId}</span>?{err && <span role="alert" className="mt-3 block rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-crimson-dark">{err}</span>}</>} confirmLabel="Delete" busy={busy} onConfirm={remove} onCancel={() => setDel(null)} />}
    </>
  );
}

function NewDoc({ cfg, userId, onClose, onSaved }: { cfg: DocCfg; userId: number; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [member, setMember] = useState<PickedMember | null>(null);
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState('Credit');
  const [remarks, setRemarks] = useState('');
  const [discount, setDiscount] = useState(''); const [tax, setTax] = useState(''); const [other, setOther] = useState('');
  const [lines, setLines] = useState<Line[]>([{ facilityCode: '', qty: '1', rate: '' }]);
  const [err, setErr] = useState('');
  const facs = useAsync(async () => { if (!member) return []; try { const j = await api<any>(`/api/RegisterMembers/get-member-facilities?memberId=${encodeURIComponent(member.memberId)}`); return (j.data ?? []) as any[]; } catch { return []; } }, [member?.memberId]);
  const n = (v: string) => Number(v || 0);
  const sub = lines.reduce((s, l) => s + n(l.qty) * n(l.rate), 0);
  const afterDiscount = sub - (sub * n(discount)) / 100;
  const taxAmount = (afterDiscount * n(tax)) / 100;
  const total = afterDiscount + taxAmount + n(other);
  const set = (i: number, patch: Partial<Line>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const submit = async () => {
    setErr('');
    if (!member) return setErr('Choose a member.');
    if (lines.some((l) => !l.facilityCode.trim() || !(n(l.qty) > 0) || !(n(l.rate) >= 0) || l.rate === '')) return setErr('Every line needs a facility, a quantity above 0 and a rate.');
    if (!(total > 0)) return setErr('The total must be more than 0.');
    const ts = nowLocal();
    const master = { id: 0, invoiceDate: date, memberId: member.memberId, advanceAmount: 0, balanceAmount: total, subTotalAmount: sub, discountPercentage: n(discount), taxPercentage: n(tax), otherCharges: n(other), invoiceAmount: total, paymentMode: mode, isDelete: 0, rowAddUser: String(userId), rowModUser: String(userId), createdAt: ts, updatedAt: ts, taxAmount, remarks };
    const details = lines.map((l) => ({ id: 0, invoiceId: 0, facilityCode: l.facilityCode.trim(), qty: n(l.qty), rate: n(l.rate), taxPercentage: n(tax), taxamount: 0, discountedRate: n(l.rate), netRate: n(l.rate), amount: n(l.qty) * n(l.rate), rowAddUser: userId, createdAt: ts, rowModUser: userId, updatedAt: ts, discount: String(n(discount)) }));
    try { await call(cfg.saveUrl, { method: 'POST', body: { [cfg.masterKey]: master, [cfg.detailKey]: details } }); toast('ok', `${cfg.singular} saved.`); onSaved(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal title={`New ${cfg.singular.toLowerCase()}`} onClose={onClose} wide>
      <div className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <MemberPicker value={member} onPick={setMember} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date" htmlFor="d-date"><input id="d-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Payment mode" htmlFor="d-mode"><select id="d-mode" className="input" value={mode} onChange={(e) => setMode(e.target.value)}><option>Credit</option><option>Cash</option></select></Field>
          <Field label="Remarks" htmlFor="d-rem"><input id="d-rem" className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
        </div>
        <div className="card overflow-x-auto"><table className="w-full min-w-[560px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2">Facility</th><th className="px-3 py-2">Quantity</th><th className="px-3 py-2">Rate</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2" /></tr></thead>
          <tbody>{lines.map((l, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              <td className="px-3 py-2">{(facs.data ?? []).length ? <select className="input h-9" aria-label={`Facility ${i + 1}`} value={l.facilityCode} onChange={(e) => { const f = (facs.data ?? []).find((x) => x.facilityCode === e.target.value); set(i, { facilityCode: e.target.value, rate: f ? String(f.customizeRate) : l.rate }); }}><option value="">Choose...</option>{(facs.data ?? []).map((f) => <option key={f.id} value={f.facilityCode}>{f.facilityDescription}</option>)}</select> : <input className="input h-9" aria-label={`Facility code ${i + 1}`} placeholder="Facility code" value={l.facilityCode} onChange={(e) => set(i, { facilityCode: e.target.value })} />}</td>
              <td className="px-3 py-2"><input type="number" min="0" step="any" className="input h-9 w-24" aria-label={`Quantity ${i + 1}`} value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} /></td>
              <td className="px-3 py-2"><input type="number" min="0" step="any" className="input h-9 w-32" aria-label={`Rate ${i + 1}`} value={l.rate} onChange={(e) => set(i, { rate: e.target.value })} /></td>
              <td className="px-3 py-2 text-right text-sm tabular-nums">{rs(n(l.qty) * n(l.rate))}</td>
              <td className="px-3 py-2 text-right">{lines.length > 1 && <button type="button" className="text-muted hover:text-crimson" onClick={() => setLines(lines.filter((_, k) => k !== i))} aria-label={`Remove line ${i + 1}`}><Trash2 className="h-4 w-4" /></button>}</td></tr>))}</tbody></table></div>
        <button type="button" className="btn btn-secondary" onClick={() => setLines([...lines, { facilityCode: '', qty: '1', rate: '' }])}><Plus className="h-4 w-4" /> Add a line</button>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Discount %" htmlFor="d-disc"><input id="d-disc" type="number" min="0" max="100" step="any" className="input" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
          <Field label="Tax %" htmlFor="d-tax"><input id="d-tax" type="number" min="0" step="any" className="input" value={tax} onChange={(e) => setTax(e.target.value)} /></Field>
          <Field label="Other charges (Rs)" htmlFor="d-oth"><input id="d-oth" type="number" min="0" step="any" className="input" value={other} onChange={(e) => setOther(e.target.value)} /></Field>
        </div>
        <p className="text-right text-sm">Sub total {rs(sub)} | Total <b className="text-base">Rs {rs(total)}</b></p>
        <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit}>Save {cfg.singular.toLowerCase()}</button></div>
      </div>
    </Modal>
  );
}
