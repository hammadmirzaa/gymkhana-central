'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { MONTHS, rs, showDay } from '@/lib/members';
import { EmptyState, ErrorState, PageHeader, Skeleton, useAsync } from '@/components/ui';
import { BillPdfButtons } from '@/components/BillPdfButtons';
import { MemberPicker, type PickedMember } from '@/components/MemberPicker';

const Stat = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="rounded-md border border-line bg-white p-3"><p className="text-xs uppercase tracking-wide text-muted">{k}</p><p className="mt-1 font-display text-xl font-semibold tabular-nums">{v}</p></div>;

export default function MemberBillPage() {
  const [member, setMember] = useState<PickedMember | null>(null);
  const y = new Date().getFullYear();
  const [from, setFrom] = useState(`${y}-01-01`), [to, setTo] = useState(`${y}-12-31`);
  const now = new Date();
  const bill = useAsync(async () => (member ? await api<any>(`/api/Reception/member-bill?memberId=${encodeURIComponent(member.memberId)}`) : null), [member?.memberId]);
  const fin = useAsync(async () => (member ? await api<any>(`/api/Reception/search-member-info?searchBy=id&memberId=${encodeURIComponent(member.memberId)}&month=${now.getMonth() + 1}&year=${now.getFullYear()}`) : null), [member?.memberId]);
  const ledger = useAsync(async () => (member ? await api<any>(`/api/Reception/member-ledger?memberId=${encodeURIComponent(member.memberId)}&fromDate=${from}&toDate=${to}`) : null), [member?.memberId, from, to]);
  const b = bill.data?.responseCode === 200 ? bill.data.data : null;
  const f = fin.data?.responseCode === 200 ? fin.data.data : null;
  const l = ledger.data?.responseCode === 200 ? ledger.data.data : null;
  let running = l ? Number(l.openingBalance) : 0;
  return (
    <>
      <PageHeader title="Member bill and ledger" sub="Look up a member: their latest bill, what they owe, and their account statement." />
      <div className="card mb-5 max-w-xl p-5"><MemberPicker value={member} onPick={setMember} /></div>
      {!member ? <EmptyState title="No member chosen" hint="Search above and pick a member." /> : (
        <div className="space-y-5">
          {fin.loading ? <Skeleton className="h-20 w-full" /> : fin.error ? <ErrorState message={fin.error} onRetry={fin.reload} /> : f && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Stat k="Last bill" v={`Rs ${rs(f.totalBill)}`} /><Stat k="Paid" v={`Rs ${rs(f.paid)}`} /><Stat k="Balance" v={`Rs ${rs(f.balanceAmount)}`} /><Stat k="Available limit" v={`Rs ${rs(f.availableLimit)}`} /></div>)}
          <section className="card p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Latest bill</h2>
            {b?.memberInfo && member && <BillPdfButtons memberId={member.memberId} memberName={b.memberInfo.fullName} billId={b.memberInfo.billId} month={b.memberInfo.billMonth} year={b.memberInfo.billYear} />}</div>
            {bill.loading ? <Skeleton className="h-32 w-full" /> : bill.error ? <ErrorState message={bill.error} onRetry={bill.reload} /> : !b ? <p className="text-sm text-muted">{bill.data?.responseMessage ?? 'No bill found.'}</p> : (
              <>
                <p className="mb-3 text-sm">{b.memberInfo ? <>Bill <b>#{b.memberInfo.billId}</b> for <b>{MONTHS[(b.memberInfo.billMonth ?? 1) - 1]} {b.memberInfo.billYear}</b>, dated {showDay(b.memberInfo.billingDate)}, due {showDay(b.memberInfo.dueDate)}. Opening balance Rs {rs(b.memberInfo.openingBalance)}, still to pay <b>Rs {rs(b.memberInfo.totalBill)}</b>.</> : 'The member type of this member is missing, so the bill header cannot be shown.'}</p>
                <div className="overflow-x-auto"><table className="w-full min-w-[480px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2">Facility</th><th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
                  <tbody>{b.facilities.map((x: any, i: number) => <tr key={i} className="border-b border-line last:border-0 text-sm"><td className="px-3 py-2 font-semibold">{x.facilityDescription || x.facilityName}</td><td className="px-3 py-2 text-right tabular-nums">{rs(x.facilityRate)}</td><td className="px-3 py-2 text-right tabular-nums">{x.quantity}</td><td className="px-3 py-2 text-right tabular-nums">{rs(x.amount)}</td></tr>)}</tbody></table></div>
                <p className="mt-3 text-sm text-muted">Previous month ({b.previousMonth.prevMonth}/{b.previousMonth.prevYear}): billed Rs {rs(b.previousMonth.prevMonthTotalBill)}, paid Rs {rs(b.previousMonth.prevMonthPayment)}.</p>
              </>)}
          </section>
          <section className="card p-5"><div className="mb-3 flex flex-wrap items-end justify-between gap-3"><h2 className="font-display text-lg font-semibold">Account statement</h2>
            <div className="flex gap-2 text-sm"><label>From <input type="date" className="input h-9 w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Statement from" /></label><label>To <input type="date" className="input h-9 w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Statement to" /></label></div></div>
            {ledger.loading ? <Skeleton className="h-32 w-full" /> : ledger.error ? <ErrorState message={ledger.error} onRetry={ledger.reload} /> : !l ? <p className="text-sm text-muted">{ledger.data?.responseMessage ?? 'No ledger.'}</p> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[560px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2">Date</th><th className="px-3 py-2">Details</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th><th className="px-3 py-2 text-right">Balance</th></tr></thead>
                <tbody><tr className="border-b border-line bg-paper text-sm"><td className="px-3 py-2" colSpan={4}>Opening balance</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{rs(l.openingBalance)}</td></tr>
                  {l.ledger.map((r: any, i: number) => { running += Number(r.dr) - Number(r.cr); return <tr key={i} className="border-b border-line last:border-0 text-sm"><td className="px-3 py-2">{showDay(r.cDate)}</td><td className="px-3 py-2">{r.remarks}</td><td className="px-3 py-2 text-right tabular-nums">{r.dr ? rs(r.dr) : ''}</td><td className="px-3 py-2 text-right tabular-nums">{r.cr ? rs(r.cr) : ''}</td><td className="px-3 py-2 text-right tabular-nums">{rs(running)}</td></tr>; })}
                  {l.ledger.length === 0 && <tr><td className="px-3 py-4 text-sm text-muted" colSpan={5}>No entries in this period.</td></tr>}</tbody></table></div>)}
          </section>
        </div>
      )}
    </>
  );
}
