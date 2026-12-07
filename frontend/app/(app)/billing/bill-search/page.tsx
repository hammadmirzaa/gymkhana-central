'use client';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { MONTHS, rs, showDay } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Field, PageHeader, Skeleton, useAsync, useToast } from '@/components/ui';
import { BillPdfButtons } from '@/components/BillPdfButtons';
import { MemberPicker, type PickedMember } from '@/components/MemberPicker';

export default function BillSearchPage() {
  const { can } = useAuth();
  const toast = useToast();
  const now = new Date();
  const [member, setMember] = useState<PickedMember | null>(null);
  const [month, setMonth] = useState(now.getMonth() + 1), [year, setYear] = useState(now.getFullYear());
  const [del, setDel] = useState<any | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const data = useAsync(async () => (member ? await api<any>(`/api/Invoice/search-member-bill-record?memberId=${encodeURIComponent(member.memberId)}&month=${month}&year=${year}`) : null), [member?.memberId, month, year]);
  const bills: any[] = data.data?.responseCode === 200 ? data.data.data : [];
  const remove = async () => { setBusy(true); setErr(''); try { await call(`/api/Invoice/delete-bill/${del.billingMain.id}`, { method: 'DELETE' }); toast('ok', 'Bill deleted.'); setDel(null); data.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <>
      <PageHeader title="Search a member's bill" sub="Find the bill of one member for a month. An unpaid bill can be deleted." />
      <div className="card mb-5 grid max-w-3xl gap-4 p-5 sm:grid-cols-3"><div className="sm:col-span-3"><MemberPicker value={member} onPick={setMember} /></div>
        <Field label="Month" htmlFor="b-m"><select id="b-m" className="input" value={month} onChange={(e) => setMonth(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>
        <Field label="Year" htmlFor="b-y"><input id="b-y" type="number" className="input" value={year} onChange={(e) => setYear(Number(e.target.value))} /></Field></div>
      {!member ? <EmptyState title="No member chosen" hint="Search above and pick a member." /> : data.loading ? <Skeleton className="h-40 w-full" /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : bills.length === 0 ? <EmptyState title="No bill that month" hint={data.data?.responseMessage ?? ''} /> : bills.map((b) => (
        <section key={b.billingMain.id} className="card mb-4 p-5">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-display text-lg font-semibold">Bill #{b.billingMain.id} | {MONTHS[(b.billingMain.billingMonth ?? 1) - 1]} {b.billingMain.billingYear}</h2><p className="text-sm text-muted">Dated {showDay(b.billingMain.billingDate)} | due {showDay(b.billingMain.duedate)} | opening Rs {rs(b.billingMain.openingBalance)} | total <b>Rs {rs(b.billingMain.totalBill)}</b> | paid Rs {rs(b.billingMain.payment)}</p></div>
            <div className="flex flex-wrap items-start gap-2"><BillPdfButtons memberId={member!.memberId} memberName={member!.fullName} billId={b.billingMain.id} month={b.billingMain.billingMonth} year={b.billingMain.billingYear} />
            {can('SEARCH_MEMBER_BILL', 'delete') && <button className="btn btn-secondary" onClick={() => { setErr(''); setDel(b); }}><Trash2 className="h-4 w-4" /> Delete bill</button>}</div></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[480px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2">Facility</th><th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2 text-right">Opening</th><th className="px-3 py-2 text-right">Paid</th></tr></thead>
            <tbody>{b.billingDetails.map((d: any) => <tr key={d.id} className="border-b border-line last:border-0 text-sm"><td className="px-3 py-2 font-mono text-xs">{d.facilityId}</td><td className="px-3 py-2 text-right tabular-nums">{rs(d.facilityRate)}</td><td className="px-3 py-2 text-right tabular-nums">{d.quantity}</td><td className="px-3 py-2 text-right tabular-nums">{rs(d.amount)}</td><td className="px-3 py-2 text-right tabular-nums">{rs(d.openingBalance)}</td><td className="px-3 py-2 text-right tabular-nums">{rs(d.paidAmount)}</td></tr>)}</tbody></table></div>
        </section>))}
      {del && <ConfirmDialog title="Delete this bill?" message={<>Delete bill <b>#{del.billingMain.id}</b> and its lines? A bill that is paid, or has any payment, cannot be deleted.{err && <span role="alert" className="mt-3 block rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-crimson-dark">{err}</span>}</>} confirmLabel="Delete bill" busy={busy} onConfirm={remove} onCancel={() => setDel(null)} />}
    </>
  );
}
