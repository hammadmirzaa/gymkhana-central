'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { nowLocal, rs, showDay, today } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { MemberPicker, type PickedMember } from '@/components/MemberPicker';
import { Pager } from '@/components/Pager';

const PAGE = 30;

export default function PartialPaymentsPage() {
  const { can, user } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [del, setDel] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const data = useAsync(async () => { const j = await api<any>(`/api/PartialBillReceived/all-partial-payments?page=${page}&pageSize=${PAGE}`); return j.responseCode === 204 ? { totalRecords: 0, partialPayments: [] } : j.data; }, [page]);
  const remove = async () => {
    setBusy(true); setErr('');
    try { await call(`/api/PartialBillReceived/partial-payment/delete/${del.id}`, { method: 'DELETE' }); toast('ok', 'Part payment deleted.'); setDel(null); data.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Part payments" sub="Pay a bill in instalments, line by line. A suspended member is re-activated when the bill is fully paid." action={can('PARTIAL_PAYMENT', 'create') && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Receive part payment</button>} />
      {data.loading ? <TableSkeleton cols={7} rows={8} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : data.data.partialPayments.length === 0 ? <EmptyState title="No part payments yet" hint="Part payments you record appear here." /> : (
        <>
          <div className="card overflow-x-auto"><table className="w-full min-w-[860px]">
            <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">Member</th><th className="px-4 py-3">Bill no.</th><th className="px-4 py-3">Slip</th><th className="px-4 py-3">Bank</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Entered by</th><th className="px-4 py-3 text-right">Bill</th><th className="px-4 py-3 text-right">This payment</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>{data.data.partialPayments.map((p: any) => (
              <tr key={p.id} className="border-b border-line last:border-0"><td className="px-4 py-3"><b className="text-sm">{p.memberName}</b><div className="font-mono text-xs text-muted">{p.memberId}</div></td><td className="px-4 py-3 text-sm">{p.billNo}</td><td className="px-4 py-3 text-sm">{p.slipNo || '-'}</td><td className="px-4 py-3 text-sm">{p.bank}</td><td className="px-4 py-3 text-sm">{showDay(p.billDate)}</td><td className="px-4 py-3 text-sm">{p.createdBy}</td><td className="px-4 py-3 text-right text-sm tabular-nums">{rs(p.totalBill)}</td><td className="px-4 py-3 text-right text-sm font-semibold tabular-nums">{rs(p.totalPaidBill)}</td>
                <td className="px-4 py-3 text-right">{can('PARTIAL_PAYMENT', 'delete') && <button className="btn btn-secondary h-9" onClick={() => { setErr(''); setDel(p); }} aria-label={`Delete part payment of ${p.memberName}`}><Trash2 className="h-4 w-4" /></button>}</td></tr>))}</tbody></table></div>
          <Pager page={page} pageSize={PAGE} total={data.data.totalRecords} onPage={setPage} />
        </>
      )}
      {adding && <AddPartial userId={user?.userId ?? 0} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setPage(1); data.reload(); }} />}
      {del && <ConfirmDialog title="Delete this part payment?" message={<>Delete the part payment of <b>Rs {rs(del.totalPaidBill)}</b> from <b>{del.memberName}</b>? The bill balance is worked out again.{err && <span role="alert" className="mt-3 block rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-crimson-dark">{err}</span>}</>} confirmLabel="Delete" busy={busy} onConfirm={remove} onCancel={() => setDel(null)} />}
    </>
  );
}

function AddPartial({ onClose, onSaved, userId }: { onClose: () => void; onSaved: () => void; userId: number }) {
  const toast = useToast();
  const [member, setMember] = useState<PickedMember | null>(null);
  const [err, setErr] = useState('');
  const [paid, setPaid] = useState<Record<number, string>>({});
  const [bankId, setBankId] = useState(''); const [slip, setSlip] = useState(''); const [date, setDate] = useState(today());
  const bill = useAsync(async () => { setPaid({}); return member ? await api<any>(`/api/PartialBillReceived/partial-payment/bill-details?memberId=${encodeURIComponent(member.memberId)}`) : null; }, [member?.memberId]);
  const banks = useAsync(async () => { try { return ((await api<any>('/api/ManageBanks/get-all-banks')).data ?? []) as any[]; } catch { return []; } }, []);
  const info = bill.data?.responseCode === 200 ? bill.data.data : null;
  const lines: any[] = info?.billDetails ?? [];
  const now = (l: any) => Number(paid[l.id] || 0);
  const total = lines.reduce((s, l) => s + now(l), 0);
  const due = (l: any) => Number(l.amount ?? 0) + Number(l.openingBalance ?? 0) - Number(l.paidAmount ?? 0);
  const submit = async () => {
    setErr('');
    if (!info) return setErr('Choose a member who has a bill.');
    if (!bankId) return setErr('Choose the bank.');
    if (!slip.trim()) return setErr('Slip number is required.');
    if (!(total > 0)) return setErr('Enter an amount for at least one line.');
    for (const l of lines) if (now(l) < 0 || now(l) > due(l) + 0.001) return setErr(`${l.facilityName}: the amount must be between 0 and ${rs(due(l))}.`);
    try {
      const j = await call<any>('/api/PartialBillReceived/add-partial-payment', { method: 'POST', body: { totalPaidAmount: total, payment: { id: 0, paymentDate: date, memberId: info.memberId, paymentAmount: total, glCode: bankId, remarks: '', slipNo: slip.trim(), status: 1, createdBy: userId, updatedBy: userId, createdAt: nowLocal(), updatedAt: nowLocal(), slipPhoto: '', billId: info.billId, smsStatus: 0, isPost: false, pdate: date },
        details: lines.filter((l) => now(l) > 0).map((l) => ({ billingDetailId: l.id, facilityId: l.facilityId, paidAmount: now(l), totalPaidDetail: Number(l.paidAmount ?? 0) + now(l) })) } });
      toast('ok', j.data?.message ?? 'Part payment received.'); onSaved();
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal title="Receive a part payment" onClose={onClose} wide>
      <div className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <MemberPicker value={member} onPick={setMember} />
        {member && (bill.loading ? <p className="text-sm text-muted">Looking up the latest bill...</p> : !info ? <p role="alert" className="text-sm text-crimson">{bill.data?.responseMessage ?? 'No bill found for this member.'}</p> : (
          <>
            <p className="text-sm">Bill <b>#{info.billId}</b> for <b>{info.billMonth}</b>, total <b>Rs {rs(info.totalBill)}</b>.</p>
            <div className="card overflow-x-auto"><table className="w-full min-w-[560px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-3 py-2">Facility</th><th className="px-3 py-2 text-right">Amount + opening</th><th className="px-3 py-2 text-right">Paid so far</th><th className="px-3 py-2">Pay now</th></tr></thead>
              <tbody>{lines.map((l) => <tr key={l.id} className="border-b border-line last:border-0"><td className="px-3 py-2 text-sm font-semibold">{l.facilityName}</td><td className="px-3 py-2 text-right text-sm tabular-nums">{rs(Number(l.amount ?? 0) + Number(l.openingBalance ?? 0))}</td><td className="px-3 py-2 text-right text-sm tabular-nums">{rs(l.paidAmount ?? 0)}</td><td className="px-3 py-2"><input type="number" min="0" step="any" className="input h-9 w-32" aria-label={`Pay now for ${l.facilityName}`} value={paid[l.id] ?? ''} onChange={(e) => setPaid({ ...paid, [l.id]: e.target.value })} /></td></tr>)}</tbody></table></div>
            <p className="text-right text-sm">This payment: <b>Rs {rs(total)}</b></p>
          </>))}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Payment date" htmlFor="pp-d"><input id="pp-d" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Bank" htmlFor="pp-b"><select id="pp-b" className="input" value={bankId} onChange={(e) => setBankId(e.target.value)}><option value="">Choose...</option>{(banks.data ?? []).map((b) => <option key={b.id} value={String(b.id)}>{b.bankName}</option>)}</select></Field>
          <Field label="Slip number" htmlFor="pp-s"><input id="pp-s" className="input" value={slip} onChange={(e) => setSlip(e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit} disabled={!info}>Receive part payment</button></div>
      </div>
    </Modal>
  );
}
