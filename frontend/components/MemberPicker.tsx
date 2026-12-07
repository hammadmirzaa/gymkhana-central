'use client';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '@/lib/api';
import { Field, Skeleton } from './ui';

export interface PickedMember { id: number; memberId: string; fullName: string; memberType?: string }

/** Type 2+ letters of a name or member ID, pick one. Uses the shared member search every screen already relies on. */
export function MemberPicker({ label = 'Find a member', value, onPick, error }: { label?: string; value: PickedMember | null; onPick: (m: PickedMember | null) => void; error?: string }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<PickedMember[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setFound(null); return; }
    setBusy(true);
    const h = setTimeout(async () => {
      try { const j = await api<any>(`/api/RegisterMembers/get-all-members?search=${encodeURIComponent(t)}`); setFound(j.responseCode === 204 ? [] : (j.data ?? []).slice(0, 8)); } catch { setFound([]); } finally { setBusy(false); }
    }, 300);
    return () => clearTimeout(h);
  }, [q]);
  if (value) return (
    <div><p className="mb-1 text-sm font-medium">{label}</p>
      <div className="flex items-center justify-between rounded-md border border-line bg-paper px-3 py-2 text-sm"><span><b>{value.fullName}</b> <span className="font-mono text-xs text-muted">{value.memberId}</span></span><button type="button" className="text-crimson hover:underline" onClick={() => { onPick(null); setQ(''); }}>Change</button></div></div>
  );
  return (
    <div>
      <Field label={label} htmlFor="member-pick" error={error} hint="Type at least 2 letters of the name, or part of the member ID">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" /><input id="member-pick" className={`input pl-9 ${error ? 'input-error' : ''}`} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" /></div>
      </Field>
      <div className="mt-2" aria-live="polite">
        {busy && <Skeleton className="h-9 w-full" />}
        {!busy && found && found.length === 0 && <p className="text-sm text-muted">No member matches &ldquo;{q.trim()}&rdquo;.</p>}
        {!busy && found && found.length > 0 && <ul className="divide-y divide-line rounded-md border border-line">{found.map((m) => <li key={m.id}><button type="button" onClick={() => onPick(m)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-paper"><span className="font-semibold">{m.fullName}</span><span className="font-mono text-xs text-muted">{m.memberId}</span></button></li>)}</ul>}
      </div>
    </div>
  );
}
