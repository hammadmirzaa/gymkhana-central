'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, FileText, Pencil, Trash2 } from 'lucide-react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATUS, STATUS_CHOICES, fileUrl, money0, showDay, statusTone, today } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Modal, Skeleton, useAsync, useToast } from '@/components/ui';

const TABS = ['Profile', 'Bank details', 'Family', 'Documents', 'Facilities', 'History'] as const;
type Tab = (typeof TABS)[number];

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-4 border-b border-line py-2 text-sm last:border-0"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v === null || v === undefined || v === '' ? '-' : v}</dd></div>;
}
const Block = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="card p-5"><h2 className="mb-2 font-display text-lg font-semibold">{title}</h2><dl>{children}</dl></section>;

function Photo({ memberId, name, file }: { memberId: string; name: string; file?: string | null }) {
  const [bad, setBad] = useState(false);
  const url = fileUrl('memberpic', memberId, file);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  return url && !bad
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt={`Photo of ${name}`} onError={() => setBad(true)} className="h-24 w-24 rounded-full border border-line object-cover" />
    : <div aria-label="No photo" className="flex h-24 w-24 items-center justify-center rounded-full bg-crimson-soft font-display text-3xl text-crimson">{initials || '?'}</div>;
}

export default function MemberProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('Profile');
  const [dlg, setDlg] = useState<null | 'status' | 'delete'>(null);
  const [status, setStatus] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const d = useAsync(async () => { const j = await api<any>(`/api/RegisterMembers/get-member/${encodeURIComponent(id)}`); if (j.responseCode !== 200) throw new Error(j.responseMessage ?? 'Could not load this member.'); return j.data; }, [id]);
  const types = useAsync(async () => ((await api<any>('/api/RegisterMembers/get-member-type')).data ?? []) as any[], []);
  const logs = useAsync(async () => (tab === 'History' ? ((await api<any>(`/api/RegisterMembers/get-logs/member/${encodeURIComponent(d.data?.member?.memberId ?? '')}`)).data ?? []) : []) as any[], [tab, d.data?.member?.memberId]);

  if (d.loading) return <div className="space-y-4" role="status" aria-label="Loading member"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (d.error || !d.data) return <ErrorState message={d.error ?? 'Member not found.'} onRetry={d.reload} />;
  const { member: m, bankDetails, associates, documents, facilities, membershipLogs } = d.data;
  const typeName = (types.data ?? []).find((t) => t.memberId === m.memberType)?.memberDescription ?? m.memberType;

  const changeStatus = async () => {
    setBusy(true); setErr('');
    try { await call('/api/RegisterMembers/update-membership-status', { method: 'POST', body: { memberId: m.memberId, membershipStatus: status, createdAt: `${today()}T${new Date().toTimeString().slice(0, 8)}` } }); toast('ok', `Status changed to ${STATUS[status]}.`); setDlg(null); d.reload(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setErr('');
    try { await call(`/api/RegisterMembers/delete-member/${m.id}`, { method: 'DELETE' }); toast('ok', 'Member deleted.'); router.replace('/members'); }
    catch (e: any) { setErr(e.message); setBusy(false); }
  };
  const delDoc = async (docId: number) => { try { await call(`/api/RegisterMembers/delete-document/${docId}`, { method: 'DELETE' }); toast('ok', 'Document deleted.'); d.reload(); } catch (e: any) { toast('err', e.message); } };

  return (
    <>
      <Link href="/members" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> All members</Link>
      <header className="card mb-5 flex flex-wrap items-center gap-5 p-5">
        <Photo memberId={m.memberId} name={m.fullName ?? ''} file={m.imagePath} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-semibold">{m.title ? m.title + ' ' : ''}{m.fullName}</h1>
          <p className="mt-1 text-sm text-muted"><span className="font-mono">{m.memberId}</span> | {typeName}</p>
          <p className="mt-2"><span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${statusTone(m.memberShipStatus)}`}>{STATUS[m.memberShipStatus ?? 0] ?? 'Unknown'}</span>{m.familyPackage ? <span className="ml-2 inline-block rounded-full bg-crimson-soft px-3 py-1 text-xs font-semibold text-crimson">Family package</span> : null}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('UPDATE_STATUS', 'edit') && <button className="btn btn-secondary" onClick={() => { setStatus(m.memberShipStatus || 1); setErr(''); setDlg('status'); }}>Change status</button>}
          {can('REGISTERATION', 'edit') && <Link className="btn btn-secondary" href={`/members/register?m=${encodeURIComponent(m.memberId)}`}><Pencil className="h-4 w-4" /> Edit</Link>}
          {can('REGISTERATION', 'delete') && <button className="btn btn-secondary" onClick={() => { setErr(''); setDlg('delete'); }}><Trash2 className="h-4 w-4" /> Delete</button>}
        </div>
      </header>

      <div role="tablist" aria-label="Member sections" className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === t ? 'border-crimson text-crimson' : 'border-transparent text-muted hover:text-ink'}`}>{t}</button>)}
      </div>

      {tab === 'Profile' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Block title="Membership">
            <Row k="Member type" v={typeName} /><Row k="Joined" v={showDay(m.joiningDate)} /><Row k="Effective from" v={showDay(m.effectiveDate)} /><Row k="Expires" v={showDay(m.expirationDate)} />
            <Row k="Membership fee" v={money0(m.memberShipAmount)} /><Row k="Opening balance" v={money0(m.openingBalance)} /><Row k="Credit limit" v={money0(m.limit)} />
            <Row k="Card number" v={m.memberShipCardNo} /><Row k="Card expires" v={showDay(m.cardExpiryDate)} /><Row k="Bills" v={m.stopBillGeneration ? 'Stopped' : 'Generated every month'} />
          </Block>
          <Block title="Personal">
            <Row k="Father / husband" v={m.lastName} /><Row k="Gender" v={m.pGender} /><Row k="Date of birth" v={showDay(m.dateOfBirth)} /><Row k="Age" v={m.age} />
            <Row k="CNIC" v={m.nic} /><Row k="Marital status" v={m.marriedStatus} /><Row k="Anniversary" v={showDay(m.marriageAnniversary)} />
          </Block>
          <Block title="Contact">
            <Row k="Mobile" v={m.phone} /><Row k="E-mail" v={m.email} /><Row k="Fax" v={m.fax} /><Row k="City" v={m.city} /><Row k="Country" v={m.country} />
          </Block>
          <Block title="Work">
            <Row k="Occupation" v={m.bOccupation} /><Row k="Company" v={m.bCompanyName} /><Row k="Job title" v={m.bJobTitle} /><Row k="Membership manager" v={m.mdMemberShipManager} /><Row k="Introduced by" v={m.referenceMemberId} />
          </Block>
          <Block title="Billing contact">
            <Row k="Name" v={m.mName} /><Row k="Mobile" v={m.mPhone} /><Row k="E-mail" v={m.mEmail} /><Row k="City" v={m.mCity} /><Row k="Address" v={m.mBillingAddress} /><Row k="Account no." v={m.mAccountNo} />
          </Block>
        </div>
      )}

      {tab === 'Bank details' && (bankDetails.length === 0 ? <EmptyState title="No bank details" hint="Cheques or standing instructions are added in step 1 of the registration." /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[560px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">Bank</th><th className="px-4 py-3">Cheque no.</th><th className="px-4 py-3">Cheque date</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Scan</th></tr></thead>
          <tbody>{bankDetails.map((b: any) => <tr key={b.id} className="border-b border-line last:border-0"><td className="px-4 py-3 font-semibold">{b.bankName}</td><td className="px-4 py-3 text-sm">{b.chequeNo || '-'}</td><td className="px-4 py-3 text-sm">{showDay(b.chequeDate)}</td><td className="px-4 py-3 text-right text-sm tabular-nums">{money0(b.amount)}</td><td className="px-4 py-3 text-sm">{b.imageName ? <a className="text-crimson hover:underline" target="_blank" rel="noreferrer" href={fileUrl('bankcheque', m.memberId, b.imageName)}>View</a> : '-'}</td></tr>)}</tbody></table></div>
      ))}

      {tab === 'Family' && (associates.length === 0 ? <EmptyState title="No family members added" hint="Spouse, children and other supplementary members are added in step 4 of the registration." /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[560px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">Name</th><th className="px-4 py-3">Relation</th><th className="px-4 py-3">Gender</th><th className="px-4 py-3">Date of birth</th><th className="px-4 py-3">CNIC</th><th className="px-4 py-3">Card (RF)</th></tr></thead>
          <tbody>{associates.map((a: any) => <tr key={a.id} className="border-b border-line last:border-0"><td className="px-4 py-3 font-semibold">{a.memberName}</td><td className="px-4 py-3 text-sm">{a.relationToMainAccount}</td><td className="px-4 py-3 text-sm">{a.memberGender || '-'}</td><td className="px-4 py-3 text-sm">{showDay(a.memberDob)}</td><td className="px-4 py-3 text-sm">{a.cnic || '-'}</td><td className="px-4 py-3 text-sm">{a.rfcode || '-'}</td></tr>)}</tbody></table></div>
      ))}

      {tab === 'Documents' && (documents.length === 0 ? <EmptyState title="No documents" hint="CNIC copies and forms are uploaded in step 5 of the registration." /> : (
        <ul className="card divide-y divide-line">{documents.map((x: any) => (
          <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-3"><span className="flex items-center gap-2 text-sm font-semibold"><FileText className="h-4 w-4 text-muted" /> {x.documentName}</span>
            <span className="flex gap-3 text-sm"><a className="text-crimson hover:underline" target="_blank" rel="noreferrer" href={fileUrl('document', m.memberId, x.documentPath)}>Open</a>{can('REGISTERATION', 'delete') && <button className="text-muted hover:text-crimson" onClick={() => delDoc(x.id)} aria-label={`Delete ${x.documentName}`}>Delete</button>}</span></li>))}</ul>
      ))}

      {tab === 'Facilities' && (facilities.length === 0 ? <EmptyState title="No facilities" hint="The facilities a member is charged for are chosen in step 6 of the registration." /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[480px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-3">Code</th><th className="px-4 py-3">Facility</th><th className="px-4 py-3 text-right">Member's rate</th></tr></thead>
          <tbody>{facilities.map((f: any) => <tr key={f.id} className="border-b border-line last:border-0"><td className="px-4 py-3 font-mono text-xs">{f.facilityCode}</td><td className="px-4 py-3 font-semibold">{f.facilityDescription}</td><td className="px-4 py-3 text-right text-sm tabular-nums">{money0(f.customizeRate)}</td></tr>)}</tbody></table></div>
      ))}

      {tab === 'History' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card p-5"><h2 className="mb-3 font-display text-lg font-semibold">Status changes</h2>
            {membershipLogs.length === 0 ? <p className="text-sm text-muted">The status has not been changed since registration.</p> : (
              <ol className="space-y-3">{membershipLogs.map((l: any, i: number) => <li key={i} className="flex items-center justify-between gap-3 text-sm"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusTone(l.status)}`}>{STATUS[l.status] ?? l.status}</span><span className="text-muted">{l.date} {l.time} | {/^\d+$/.test(String(l.user)) ? `user ${l.user}` : l.user}</span></li>)}</ol>)}
          </section>
          <section className="card p-5"><h2 className="mb-3 font-display text-lg font-semibold">Everything recorded about this member</h2>
            {logs.loading ? <Skeleton className="h-32 w-full" /> : logs.error ? <ErrorState message={logs.error} onRetry={logs.reload} /> : (logs.data ?? []).length === 0 ? <p className="text-sm text-muted">Nothing has been recorded yet.</p> : (
              <ol className="max-h-96 space-y-2 overflow-y-auto text-sm">{(logs.data ?? []).map((l: any, i: number) => <li key={i} className="flex justify-between gap-3 border-b border-line pb-2 last:border-0"><span><b>{l.tableName.replace(/([a-z])([A-Z])/g, '$1 $2')}</b> <span className="text-muted">{l.action}</span></span><span className="text-muted">{l.performedAt ? new Date(l.performedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</span></li>)}</ol>)}
          </section>
        </div>
      )}

      {dlg === 'status' && (
        <Modal title="Change membership status" onClose={() => setDlg(null)}>
          {err && <p role="alert" className="mb-3 rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
          <label htmlFor="new-status" className="mb-1 block text-sm font-medium">New status for {m.fullName}</label>
          <select id="new-status" className="input" value={status} onChange={(e) => setStatus(Number(e.target.value))}>{STATUS_CHOICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
          <div className="mt-5 flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setDlg(null)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={changeStatus}>{busy ? 'Saving...' : 'Save status'}</button></div>
        </Modal>
      )}
      {dlg === 'delete' && <ConfirmDialog title="Delete this member?" message={<>This permanently removes <b>{m.fullName}</b> and their bank details, family, documents and facilities. A member who has been billed can never be deleted - change the status to Closed instead.{err && <span role="alert" className="mt-3 block rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-crimson-dark">{err}</span>}</>} confirmLabel="Delete member" busy={busy} onConfirm={remove} onCancel={() => setDlg(null)} />}
    </>
  );
}
