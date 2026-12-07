'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Download, X } from 'lucide-react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { letterRejectSchema, showDay } from '@/lib/members';
import { EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';

const TABS = [{ label: 'Pending', value: '0' }, { label: 'Approved', value: '1' }, { label: 'Rejected', value: '2' }, { label: 'All', value: '' }];
const LABEL = ['Pending', 'Approved', 'Rejected'];
const TONE = ['bg-warn/15 text-warn', 'bg-ok/10 text-ok', 'bg-ink text-white'];

export default function LettersPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('0');
  const [reject, setReject] = useState<any | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const data = useAsync(async () => { const j = await api<any>(`/api/IntroductoryLetter/admin/list${tab === '' ? '' : `?status=${tab}`}`); return (j.responseCode === 204 ? [] : j.data ?? []) as any[]; }, [tab]);
  const canApprove = can('REGISTERATION', 'approve');

  const decide = async (row: any, status: 1 | 2, remarks = '') => {
    setBusy(row.id);
    try { const j = await call(`/api/IntroductoryLetter/admin/${row.id}/status`, { method: 'POST', body: { status, remarks } }); toast('ok', `${row.memberName ?? row.memberId}: ${status === 1 ? 'approved' : 'rejected'}.`); void j; setReject(null); data.reload(); }
    catch (e: any) { toast('err', e.message); } finally { setBusy(null); }
  };
  const download = async (row: any) => {
    setBusy(row.id);
    const tab = window.open('', '_blank'); // opened now, while the click still counts, or the browser blocks the pop-up
    try { const j = await call<any>(`/api/IntroductoryLetter/GetIntroductoryLetter?memberId=${encodeURIComponent(row.memberId)}&letterid=${row.id}`, { method: 'POST' }); if (tab) tab.location.href = j.result; else window.location.assign(j.result); }
    catch (e: any) { tab?.close(); toast('err', e.message); } finally { setBusy(null); }
  };

  return (
    <>
      <PageHeader title="Introductory letters" sub="Members ask for a letter to visit another club. Approve it and the letter is ready to print." />
      <div role="tablist" aria-label="Letter status" className="mb-4 flex gap-1 border-b border-line">
        {TABS.map((t) => <button key={t.label} role="tab" aria-selected={tab === t.value} onClick={() => setTab(t.value)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === t.value ? 'border-crimson text-crimson' : 'border-transparent text-muted hover:text-ink'}`}>{t.label}</button>)}
      </div>
      {data.loading ? <TableSkeleton cols={6} rows={5} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : (data.data ?? []).length === 0 ? (
        <EmptyState title={tab === '0' ? 'No letters waiting for approval' : 'No letters here'} hint="Requests made by members in the club app appear here." />
      ) : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[760px]">
          <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">Member</th><th className="px-4 py-3">Club</th><th className="px-4 py-3">Valid till</th><th className="px-4 py-3">Asked on</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
          <tbody>{(data.data ?? []).map((r) => (
            <tr key={r.id} className="border-b border-line last:border-0 align-top">
              <td className="px-4 py-3"><b className="text-sm">{r.memberName ?? '-'}</b><div className="font-mono text-xs text-muted">{r.memberId}</div>{r.phone && <div className="text-xs text-muted">{r.phone}</div>}</td>
              <td className="px-4 py-3 text-sm">{r.clubName ?? '-'}</td><td className="px-4 py-3 text-sm">{showDay(r.vdate)}</td><td className="px-4 py-3 text-sm">{showDay(r.createdAt)}</td>
              <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[r.status] ?? ''}`}>{LABEL[r.status] ?? r.status}</span>{r.remarks && <p className="mt-1 max-w-[16rem] text-xs text-muted">{r.remarks}</p>}</td>
              <td className="px-4 py-3 text-right">
                {r.status === 0 && canApprove && <span className="inline-flex gap-2"><button className="btn btn-primary h-9" disabled={busy === r.id} onClick={() => decide(r, 1)} aria-label={`Approve letter for ${r.memberName ?? r.memberId}`}><Check className="h-4 w-4" /> Approve</button><button className="btn btn-secondary h-9" disabled={busy === r.id} onClick={() => setReject(r)} aria-label={`Reject letter for ${r.memberName ?? r.memberId}`}><X className="h-4 w-4" /> Reject</button></span>}
                {r.status === 1 && <button className="btn btn-secondary h-9" disabled={busy === r.id} onClick={() => download(r)} aria-label={`Open letter for ${r.memberName ?? r.memberId}`}><Download className="h-4 w-4" /> Letter (PDF)</button>}
              </td>
            </tr>))}</tbody></table></div>
      )}
      {reject && <RejectDialog row={reject} busy={busy === reject.id} onClose={() => setReject(null)} onSubmit={(remarks) => decide(reject, 2, remarks)} />}
    </>
  );
}

function RejectDialog({ row, busy, onClose, onSubmit }: { row: any; busy: boolean; onClose: () => void; onSubmit: (remarks: string) => void }) {
  const f = useForm<{ remarks: string }>({ resolver: zodResolver(letterRejectSchema), defaultValues: { remarks: '' }, mode: 'onTouched' });
  return (
    <Modal title="Reject introductory letter" onClose={onClose}>
      <form onSubmit={f.handleSubmit((v) => onSubmit(v.remarks))} noValidate className="space-y-4">
        <p className="text-sm">The reason is shown to <b>{row.memberName ?? row.memberId}</b>.</p>
        <Field label="Reason" htmlFor="reject-reason" error={f.formState.errors.remarks?.message}><textarea id="reject-reason" rows={3} className={`input h-auto py-2 ${f.formState.errors.remarks ? 'input-error' : ''}`} {...f.register('remarks')} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-danger" disabled={busy}>{busy ? 'Saving...' : 'Reject letter'}</button></div>
      </form>
    </Modal>
  );
}
