'use client';
import { useState } from 'react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { MONTHS, rs } from '@/lib/members';
import { EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';

export default function OpeningPage() {
  const { can } = useAuth();
  const toast = useToast();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1), [year, setYear] = useState(now.getFullYear());
  const [open, setOpen] = useState<any | null>(null);
  const list = useAsync(async () => (year < 2000 ? [] : (await call<any>('/api/Reception/billing-opening-mismatch', { method: 'POST', body: { billingMonth: month, billingYear: year } })).data) as any[], [month, year]);
  const det = useAsync(async () => (open ? (await call<any>(`/api/Reception/billing-details/${open.billingId}`)).data : null), [open?.billingId]);
  const [vals, setVals] = useState<Record<number, string>>({});
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    const items = (det.data?.details ?? []).filter((d: any) => vals[d.billingDetailId] !== undefined && vals[d.billingDetailId] !== '').map((d: any) => ({ billingDetailId: d.billingDetailId, openingBalance: Number(vals[d.billingDetailId]) }));
    if (!items.length) return setErr('Change at least one opening balance.');
    try { const j = await call<any>('/api/Reception/update-multiple-billing-details-opening', { method: 'PUT', body: { items } }); toast('ok', `${j.updatedCount} line(s) updated.`); setOpen(null); setVals({}); list.reload(); } catch (e: any) { setErr(e.message); }
  };
  const sum = (det.data?.details ?? []).reduce((s: number, d: any) => s + Number(vals[d.billingDetailId] ?? d.opening), 0);
  return (
    <>
      <PageHeader title="Opening balance adjustment" sub="Bills whose opening balance differs from the sum of their lines' openings. Fix the lines so they add up." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Month" htmlFor="o-m"><select id="o-m" className="input w-44" value={month} onChange={(e) => setMonth(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>
        <Field label="Year" htmlFor="o-y"><input id="o-y" type="number" className="input w-28" value={year} onChange={(e) => setYear(Number(e.target.value))} /></Field>
      </div>
      {list.loading ? <TableSkeleton cols={5} rows={6} /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : (list.data ?? []).length === 0 ? <EmptyState title="Nothing to adjust" hint="Every bill of this month has openings that add up." /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[700px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">Bill</th><th className="px-4 py-3">Member</th><th className="px-4 py-3 text-right">Opening on bill</th><th className="px-4 py-3 text-right">Sum of lines</th><th className="px-4 py-3 text-right">Difference</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
          <tbody>{(list.data ?? []).map((r) => <tr key={r.billingId} className="border-b border-line last:border-0 text-sm"><td className="px-4 py-3">{r.billingId}</td><td className="px-4 py-3"><b>{r.fullName}</b><div className="font-mono text-xs text-muted">{r.memberId}</div></td><td className="px-4 py-3 text-right tabular-nums">{rs(r.openingMain)}</td><td className="px-4 py-3 text-right tabular-nums">{rs(r.openingDetail)}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{rs(r.difference)}</td><td className="px-4 py-3 text-right">{can('OPENING_BALANCE_ADJUSTMENT', 'edit') && <button className="btn btn-secondary h-9" onClick={() => { setVals({}); setErr(''); setOpen(r); }} aria-label={`Adjust bill ${r.billingId}`}>Adjust</button>}</td></tr>)}</tbody></table></div>)}
      {open && <Modal title={`Adjust bill ${open.billingId}`} onClose={() => setOpen(null)} wide>
        <div className="space-y-4">{err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
          {det.loading ? <p className="text-sm text-muted">Loading...</p> : det.data && (<>
            <p className="text-sm"><b>{det.data.fullName}</b> | opening on the bill <b>Rs {rs(det.data.openingMain)}</b> | lines add up to <b className={sum === Number(det.data.openingMain) ? 'text-ok' : 'text-crimson'}>Rs {rs(sum)}</b></p>
            <div className="card overflow-x-auto"><table className="w-full"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2">Facility</th><th className="px-3 py-2 text-right">Opening now</th><th className="px-3 py-2">New opening</th></tr></thead><tbody>{det.data.details.map((d: any) => <tr key={d.billingDetailId} className="border-b border-line last:border-0 text-sm"><td className="px-3 py-2 font-semibold">{d.facilityName ?? d.facilityId}</td><td className="px-3 py-2 text-right tabular-nums">{rs(d.opening)}</td><td className="px-3 py-2"><input type="number" step="any" className="input h-9 w-36" aria-label={`New opening for ${d.facilityName ?? d.facilityId}`} value={vals[d.billingDetailId] ?? ''} onChange={(e) => setVals({ ...vals, [d.billingDetailId]: e.target.value })} /></td></tr>)}</tbody></table></div></>)}
          <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setOpen(null)}>Cancel</button><button className="btn btn-primary" onClick={save}>Save openings</button></div></div></Modal>}
    </>
  );
}
