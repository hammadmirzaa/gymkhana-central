'use client';
import { useState } from 'react';
import { api, call } from '@/lib/api';
import { MONTHS, rs, showDay } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Field, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';

export default function DeleteRegistrationFeePage() {
  const toast = useToast();
  const [month, setMonth] = useState(0), [year, setYear] = useState(0), [member, setMember] = useState('');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const list = useAsync(async () => { const j = await api<any>(`/api/TabBilling/unfinalized-bills?month=${month}&year=${year}&memberId=${encodeURIComponent(member.trim())}`); if (j.responseCode !== 200) throw new Error(j.responseMessage); return j.data as any[]; }, [month, year, member]);
  const rows = list.data ?? [];
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const del = async () => {
    setBusy(true); setErr('');
    try { const j = await call<any>('/api/TabBilling/bulk-delete-unfinalized-bills', { method: 'POST', body: { billIds: [...picked] } }); toast('ok', j.responseMessage); setPicked(new Set()); setAsk(false); list.reload(); }
    catch (e: any) { setErr(e.message); setAsk(false); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Delete registration fee bills" sub="Bills that were made but never finalised (nothing paid on them). Tick the ones to delete." action={<button className="btn btn-danger" disabled={picked.size === 0} onClick={() => setAsk(true)}>Delete {picked.size || ''} selected</button>} />
      <div className="card mb-5 grid max-w-3xl gap-4 p-5 sm:grid-cols-3">
        <Field label="Month" htmlFor="dr-m"><select id="dr-m" className="input" value={month} onChange={(e) => setMonth(Number(e.target.value))}><option value={0}>Any month</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>
        <Field label="Year" htmlFor="dr-y"><input id="dr-y" type="number" className="input" value={year || ''} placeholder="Any year" onChange={(e) => setYear(Number(e.target.value) || 0)} /></Field>
        <Field label="Member ID" htmlFor="dr-mem"><input id="dr-mem" className="input" value={member} onChange={(e) => setMember(e.target.value)} placeholder="Any member" /></Field>
      </div>
      {err && <p role="alert" className="mb-4 max-w-3xl rounded-md bg-crimson-soft px-3 py-2 text-sm text-crimson">{err}</p>}
      <section className="card p-2">
        {list.loading ? <TableSkeleton rows={6} cols={6} /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : rows.length === 0 ? <EmptyState title="No unfinalised bills" hint="Every bill in this selection has been finalised or paid." /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[720px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Select all" checked={picked.size === rows.length} onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th><th className="px-3 py-2">Member</th><th className="px-3 py-2">Month</th><th className="px-3 py-2">Dated</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-right">Lines</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id} className="border-b border-line last:border-0 text-sm"><td className="px-3 py-2"><input type="checkbox" aria-label={`Select bill ${r.id}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></td><td className="px-3 py-2"><span className="font-semibold">{r.memberName}</span> <span className="font-mono text-xs text-muted">{r.memberId}</span></td><td className="px-3 py-2">{MONTHS[(r.billingMonth ?? 1) - 1]} {r.billingYear}</td><td className="px-3 py-2">{showDay(r.billingDate)}</td><td className="px-3 py-2 text-right tabular-nums">{rs(r.totalBill)}</td><td className="px-3 py-2 text-right">{r.detailsCount}</td></tr>)}</tbody></table></div>)}
      </section>
      {ask && <ConfirmDialog title="Delete these bills?" message={<>Delete <b>{picked.size}</b> unfinalised bill(s) and their lines? This cannot be undone.</>} confirmLabel="Delete" busy={busy} onConfirm={del} onCancel={() => setAsk(false)} />}
    </>
  );
}
