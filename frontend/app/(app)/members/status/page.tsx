'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { api, call } from '@/lib/api';
import { STATUS, STATUS_CHOICES, statusTone, today } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Field, PageHeader, Skeleton, useAsync, useToast } from '@/components/ui';

const HEAVY = new Set([2, 4, 9]); // closing, terminating or rejecting a membership deserves a second look

export default function UpdateStatusPage() {
  const toast = useToast();
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<any[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [pick, setPick] = useState<any | null>(null);
  const [next, setNext] = useState('');
  const [nextErr, setNextErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const t = term.trim();
    if (t.length < 2) { setFound(null); return; }
    setSearching(true);
    const h = setTimeout(async () => {
      try { const j = await api<any>(`/api/RegisterMembers/get-all-members?search=${encodeURIComponent(t)}`); setFound(j.responseCode === 204 ? [] : (j.data ?? []).slice(0, 8)); } catch { setFound([]); } finally { setSearching(false); }
    }, 300);
    return () => clearTimeout(h);
  }, [term]);

  const profile = useAsync(async () => (pick ? (await api<any>(`/api/RegisterMembers/get-member/${pick.id}`)).data : null), [pick?.id]);
  const cur: number | null | undefined = profile.data?.member?.memberShipStatus;

  const start = () => {
    setNextErr('');
    const n = Number(next);
    if (!n) return setNextErr('Choose the new status');
    if (n === cur) return setNextErr(`The member is already ${STATUS[n]}`);
    HEAVY.has(n) ? setConfirm(true) : save(n);
  };
  const save = async (n: number) => {
    setBusy(true); setErr('');
    try {
      await call('/api/RegisterMembers/update-membership-status', { method: 'POST', body: { memberId: pick.memberId, membershipStatus: n, createdAt: `${today()}T${new Date().toTimeString().slice(0, 8)}` } });
      toast('ok', `${pick.fullName} is now ${STATUS[n]}.`); setConfirm(false); setNext(''); profile.reload();
    } catch (e: any) { setErr(e.message); setConfirm(false); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Update membership status" sub="Find a member and change their status. Every change is kept in the member's history." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <Field label="Find a member" htmlFor="member-search" hint="Type at least 2 letters of the name, or part of the member ID">
            <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" /><input id="member-search" className="input pl-9" value={term} onChange={(e) => setTerm(e.target.value)} autoComplete="off" /></div>
          </Field>
          <div className="mt-3" aria-live="polite">
            {searching && <Skeleton className="h-10 w-full" />}
            {!searching && found && found.length === 0 && <p className="text-sm text-muted">No member matches &ldquo;{term.trim()}&rdquo;.</p>}
            {!searching && found && found.length > 0 && (
              <ul className="divide-y divide-line rounded-md border border-line">
                {found.map((m) => <li key={m.id}><button type="button" onClick={() => { setPick(m); setNext(''); setNextErr(''); setErr(''); }} className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-paper ${pick?.id === m.id ? 'bg-crimson-soft' : ''}`}><span className="font-semibold">{m.fullName}</span><span className="font-mono text-xs text-muted">{m.memberId}</span></button></li>)}
              </ul>
            )}
          </div>
        </section>

        <section className="card p-5">
          {!pick ? <EmptyState title="No member chosen" hint="Search on the left and pick a member." /> : profile.loading ? <Skeleton className="h-40 w-full" /> : profile.error ? <ErrorState message={profile.error} onRetry={profile.reload} /> : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div><h2 className="font-display text-xl font-semibold">{pick.fullName}</h2><p className="font-mono text-xs text-muted">{pick.memberId}</p></div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusTone(cur)}`}>{STATUS[cur ?? 0] ?? 'Unknown'}</span>
              </div>
              {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
              <Field label="New status" htmlFor="new-status" error={nextErr}>
                <select id="new-status" className={`input ${nextErr ? 'input-error' : ''}`} value={next} onChange={(e) => setNext(e.target.value)}>
                  <option value="">Choose...</option>{STATUS_CHOICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
              <div className="flex items-center justify-between gap-3">
                <Link className="text-sm text-crimson hover:underline" href={`/members/${pick.id}`}>Open the full profile</Link>
                <button className="btn btn-primary" onClick={start} disabled={busy}>{busy ? 'Saving...' : 'Update status'}</button>
              </div>
              <div><h3 className="mb-2 text-sm font-semibold">Recent changes</h3>
                {(profile.data?.membershipLogs ?? []).length === 0 ? <p className="text-sm text-muted">No changes recorded yet.</p> : (
                  <ol className="space-y-2">{profile.data.membershipLogs.slice(0, 5).map((l: any, i: number) => <li key={i} className="flex justify-between gap-3 text-sm"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone(l.status)}`}>{STATUS[l.status] ?? l.status}</span><span className="text-muted">{l.date} {l.time}</span></li>)}</ol>)}
              </div>
            </div>
          )}
        </section>
      </div>
      {confirm && <ConfirmDialog title={`Change status to ${STATUS[Number(next)]}?`} message={<>This changes <b>{pick.fullName}</b> from {STATUS[cur ?? 0]} to <b>{STATUS[Number(next)]}</b>. The member may lose access to the club and its facilities. You can change it back later.</>} confirmLabel="Yes, change status" busy={busy} onConfirm={() => save(Number(next))} onCancel={() => setConfirm(false)} />}
    </>
  );
}
