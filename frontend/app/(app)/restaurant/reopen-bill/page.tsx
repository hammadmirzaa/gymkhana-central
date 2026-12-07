'use client';
import { useState } from 'react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { EmptyState, ErrorState, Field, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { RestaurantBillFinder, billNo } from '@/components/RestaurantBill';
import { rs, showDay } from '@/lib/members';

export default function ReopenBillPage() {
  const toast = useToast();
  const { user } = useAuth() as any;
  const [resId, setResId] = useState(''), [bill, setBill] = useState(''), [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const history = useAsync(async () => (await api<any>('/api/TabBilling/reopen-history')).data as any[], []);
  const reopen = async () => {
    setErr('');
    if (!resId || !bill.trim()) { setErr('Choose the restaurant and enter the bill number.'); return; }
    setBusy(true);
    try { const j = await call<any>('/api/TabBilling/ReopenBill', { method: 'POST', body: { billId: billNo(bill), resId: Number(resId), reopenedBy: user?.userName ?? '', reopenReason: reason } }); toast('ok', `Bill reopened: table ${j.data?.tableNo} is busy again.`); setBill(''); setReason(''); history.reload(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Reopen a restaurant bill" sub="Only a bill of today can be reopened, and only when its table is free. The bill is kept in the history below." />
      <RestaurantBillFinder resId={resId} setResId={setResId} bill={bill} setBill={setBill}>
        <div className="sm:col-span-2"><Field label="Reason" htmlFor="rob-reason"><textarea id="rob-reason" className="input h-24 py-2" value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><button className="btn btn-primary" onClick={reopen} disabled={busy}>{busy ? 'Working…' : 'Reopen bill'}</button></div>
      </RestaurantBillFinder>
      {err && <p role="alert" className="mb-4 max-w-3xl rounded-md bg-crimson-soft px-3 py-2 text-sm text-crimson">{err}</p>}
      <section className="card p-5"><h2 className="mb-3 font-display text-lg font-semibold">Reopened bills</h2>
        {history.loading ? <TableSkeleton rows={4} cols={5} /> : history.error ? <ErrorState message={history.error} onRetry={history.reload} /> : !history.data?.length ? <EmptyState title="Nothing reopened yet" /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[640px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2">Bill</th><th className="px-3 py-2">Table</th><th className="px-3 py-2">Member</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2">Reopened</th><th className="px-3 py-2">By</th><th className="px-3 py-2">Reason</th></tr></thead>
            <tbody>{history.data.map((h) => <tr key={h.id} className="border-b border-line last:border-0 text-sm"><td className="px-3 py-2 font-mono text-xs">{h.originalBillId}</td><td className="px-3 py-2">{h.tableNo}</td><td className="px-3 py-2">{h.customerId}</td><td className="px-3 py-2 text-right tabular-nums">{rs(h.gTotal)}</td><td className="px-3 py-2">{showDay(h.reopenedAt)}</td><td className="px-3 py-2">{h.reopenedBy}</td><td className="px-3 py-2">{h.reopenReason}</td></tr>)}</tbody></table></div>)}
      </section>
    </>
  );
}
