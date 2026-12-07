'use client';
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rs, showDay } from '@/lib/members';
import { EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';

const TABS = [{ label: 'Pending', v: '0' }, { label: 'Posted', v: '1' }, { label: 'Rejected', v: '2' }, { label: 'All', v: '' }];
const LABEL = ['Pending', 'Posted', 'Rejected'];
const TONE = ['bg-warn/15 text-warn', 'bg-ok/10 text-ok', 'bg-ink text-white'];

export default function SlipsPage() {
  const { can, user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('0');
  const [rej, setRej] = useState<any | null>(null);
  const [reason, setReason] = useState(''); const [err, setErr] = useState('');
  const data = useAsync(async () => (await api<any>(`/api/PaymentSlips/admin/list${tab === '' ? '' : `?status=${tab}`}`)).data as any[], [tab]);
  const review = async (s: any, status: 1 | 2, remarks = '') => {
    try { await call('/api/PaymentSlips/admin-review', { method: 'POST', body: { id: s.id, status, adminRemarks: remarks, reviewedBy: user?.userId } }); toast('ok', status === 1 ? 'Slip posted.' : 'Slip rejected.'); setRej(null); setReason(''); data.reload(); } catch (e: any) { setErr(e.message); toast('err', e.message); }
  };
  return (
    <>
      <PageHeader title="Payment slips" sub="Slips of money members paid into the bank, sent from the club app. Post the good ones, reject the rest with a reason." />
      <div role="tablist" aria-label="Slip status" className="mb-4 flex gap-1 border-b border-line">{TABS.map((t) => <button key={t.label} role="tab" aria-selected={tab === t.v} onClick={() => setTab(t.v)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === t.v ? 'border-crimson text-crimson' : 'border-transparent text-muted hover:text-ink'}`}>{t.label}</button>)}</div>
      {data.loading ? <TableSkeleton cols={6} rows={5} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : (data.data ?? []).length === 0 ? <EmptyState title={tab === '0' ? 'No slips waiting' : 'No slips here'} hint="Slips members send from the club app appear here." /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[760px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">Member</th><th className="px-4 py-3">Deposit date</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Slip</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
          <tbody>{(data.data ?? []).map((s) => <tr key={s.id} className="border-b border-line last:border-0 align-top"><td className="px-4 py-3"><b className="text-sm">{s.memberName ?? '-'}</b><div className="font-mono text-xs text-muted">{s.memberId}</div></td><td className="px-4 py-3 text-sm">{showDay(s.depositDate)}</td><td className="px-4 py-3 text-right text-sm tabular-nums">{rs(s.amount)}</td><td className="px-4 py-3 text-sm">{s.slipPhoto}{s.remarks && <p className="text-xs text-muted">{s.remarks}</p>}</td>
            <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[s.status]}`}>{LABEL[s.status]}</span>{s.adminRemarks && <p className="mt-1 max-w-[14rem] text-xs text-muted">{s.adminRemarks}</p>}</td>
            <td className="px-4 py-3 text-right">{s.status === 0 && can('UNPOSTED_SLIPS', 'edit') && <span className="inline-flex gap-2"><button className="btn btn-primary h-9" onClick={() => review(s, 1)} aria-label={`Post slip of ${s.memberName ?? s.memberId}`}><Check className="h-4 w-4" /> Post</button><button className="btn btn-secondary h-9" onClick={() => { setErr(''); setRej(s); }} aria-label={`Reject slip of ${s.memberName ?? s.memberId}`}><X className="h-4 w-4" /> Reject</button></span>}</td></tr>)}</tbody></table></div>)}
      {rej && <Modal title="Reject this slip" onClose={() => setRej(null)}><div className="space-y-4">{err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}<Field label="Reason" htmlFor="slip-reason" hint="The member sees this reason"><textarea id="slip-reason" rows={3} className="input h-auto py-2" value={reason} onChange={(e) => setReason(e.target.value)} /></Field><div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setRej(null)}>Cancel</button><button className="btn btn-danger" onClick={() => (reason.trim() ? review(rej, 2, reason.trim()) : setErr('Remarks required when rejecting.'))}>Reject slip</button></div></div></Modal>}
    </>
  );
}
