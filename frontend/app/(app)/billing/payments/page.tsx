'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { nowLocal, rs, showDay, today } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { MemberPicker, type PickedMember } from '@/components/MemberPicker';
import { Pager } from '@/components/Pager';

const PAGE = 30;
const schema = z.object({ paymentDate: z.string().min(1, 'Choose the payment date'), glCode: z.string().min(1, 'Choose the bank'), slipNo: z.string().trim().min(1, 'Slip number is required').max(40), remarks: z.string().trim().max(200).optional() });

export default function PaymentsPage() {
  const { can, user } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [del, setDel] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const data = useAsync(async () => { const j = await api<any>(`/api/BillReceived/bill-received-payments?page=${page}&pageSize=${PAGE}`); return j.responseCode === 204 ? { totalRecords: 0, payments: [] } : j.data; }, [page]);

  const remove = async () => {
    setBusy(true); setErr('');
    try { await call(`/api/BillReceived/payment/delete/${del.id}`, { method: 'DELETE' }); toast('ok', 'Payment deleted. The bill is unpaid again.'); setDel(null); data.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Payments to post" sub="Payments received and not yet posted. A payment can only be recorded for a member's latest bill, and pays it in full." action={can('PAYMENT', 'create') && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Receive payment</button>} />
      {data.loading ? <TableSkeleton cols={7} rows={8} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : data.data.payments.length === 0 ? <EmptyState title="No payments waiting" hint="Payments that are not yet posted appear here." /> : (
        <>
          <div className="card overflow-x-auto"><table className="w-full min-w-[820px]">
            <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">Member</th><th className="px-4 py-3">Bill no.</th><th className="px-4 py-3">Slip</th><th className="px-4 py-3">Bank</th><th className="px-4 py-3">Received</th><th className="px-4 py-3 text-right">Bill</th><th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>{data.data.payments.map((p: any) => (
              <tr key={p.id} className="border-b border-line last:border-0">
                <td className="px-4 py-3"><b className="text-sm">{p.memberName}</b><div className="font-mono text-xs text-muted">{p.memberId}</div></td>
                <td className="px-4 py-3 text-sm">{p.billNo}</td><td className="px-4 py-3 text-sm">{p.slipNo || '-'}</td><td className="px-4 py-3 text-sm">{p.bank}</td><td className="px-4 py-3 text-sm">{showDay(p.receivingDate)}</td>
                <td className="px-4 py-3 text-right text-sm tabular-nums">{rs(p.totalBill)}</td><td className="px-4 py-3 text-right text-sm font-semibold tabular-nums">{rs(p.paymentAmount)}</td><td className="px-4 py-3 text-right text-sm tabular-nums">{rs(p.balance)}</td>
                <td className="px-4 py-3 text-right">{can('PAYMENT', 'delete') && <button className="btn btn-secondary h-9" onClick={() => { setErr(''); setDel(p); }} aria-label={`Delete payment of ${p.memberName}`}><Trash2 className="h-4 w-4" /></button>}</td></tr>))}</tbody></table></div>
          <Pager page={page} pageSize={PAGE} total={data.data.totalRecords} onPage={setPage} />
        </>
      )}
      {adding && <AddPayment onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setPage(1); data.reload(); }} userId={user?.userId ?? 0} />}
      {del && <ConfirmDialog title="Delete this payment?" message={<>Delete the payment of <b>Rs {rs(del.paymentAmount)}</b> from <b>{del.memberName}</b>? The bill goes back to unpaid.{err && <span role="alert" className="mt-3 block rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-crimson-dark">{err}</span>}</>} confirmLabel="Delete payment" busy={busy} onConfirm={remove} onCancel={() => setDel(null)} />}
    </>
  );
}

function AddPayment({ onClose, onSaved, userId }: { onClose: () => void; onSaved: () => void; userId: number }) {
  const toast = useToast();
  const [member, setMember] = useState<PickedMember | null>(null);
  const [err, setErr] = useState('');
  const bill = useAsync(async () => (member ? (await api<any>(`/api/BillReceived/show-member-info?memberId=${encodeURIComponent(member.memberId)}`)) : null), [member?.memberId]);
  const banks = useAsync(async () => { try { return ((await api<any>('/api/ManageBanks/get-all-banks')).data ?? []) as any[]; } catch { return []; } }, []);
  const f = useForm<any>({ resolver: zodResolver(schema as any), defaultValues: { paymentDate: today(), glCode: '', slipNo: '', remarks: '' }, mode: 'onTouched' });
  const info = bill.data?.responseCode === 200 ? bill.data.data : null;
  const submit = f.handleSubmit(async (v) => {
    setErr('');
    if (!info) return setErr('Choose a member who has a bill.');
    try {
      await call('/api/BillReceived/add-payment', { method: 'POST', body: { id: 0, paymentDate: v.paymentDate, memberId: info.memberId, paymentAmount: info.totalBill, glCode: v.glCode, remarks: v.remarks ?? '', slipNo: v.slipNo, status: 1, createdBy: userId, updatedBy: userId, createdAt: nowLocal(), updatedAt: nowLocal(), slipPhoto: '', billId: info.billId, smsStatus: 0, isPost: true, pdate: v.paymentDate } });
      toast('ok', 'Payment received.'); onSaved();
    } catch (e: any) { setErr(e.message); }
  });
  return (
    <Modal title="Receive a payment" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <MemberPicker value={member} onPick={setMember} />
        {member && (bill.loading ? <p className="text-sm text-muted">Looking up the latest bill...</p> : info ? (
          <div className="rounded-md border border-line bg-paper p-3 text-sm">Latest bill <b>#{info.billId}</b> for <b>{info.billMonth}</b>: <b>Rs {rs(info.totalBill)}</b> will be received in full.</div>
        ) : <p role="alert" className="text-sm text-crimson">{bill.data?.responseMessage ?? 'No bill found for this member.'}</p>)}
        <Field label="Payment date" htmlFor="pd" error={f.formState.errors.paymentDate?.message as string}><input id="pd" type="date" className="input" {...f.register('paymentDate')} /></Field>
        <Field label="Bank" htmlFor="pb" error={f.formState.errors.glCode?.message as string}><select id="pb" className="input" {...f.register('glCode')}><option value="">Choose...</option>{(banks.data ?? []).map((b) => <option key={b.id} value={String(b.id)}>{b.bankName}</option>)}</select></Field>
        <Field label="Slip number" htmlFor="ps" error={f.formState.errors.slipNo?.message as string}><input id="ps" className="input" {...f.register('slipNo')} /></Field>
        <Field label="Remarks" htmlFor="pr"><input id="pr" className="input" {...f.register('remarks')} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={f.formState.isSubmitting || !info}>{f.formState.isSubmitting ? 'Saving...' : 'Receive payment'}</button></div>
      </form>
    </Modal>
  );
}
