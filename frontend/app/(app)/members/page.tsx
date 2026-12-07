'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money0, showDay } from '@/lib/members';
import { EmptyState, ErrorState, PageHeader, TableSkeleton, useAsync } from '@/components/ui';

const PAGE = 25;

export default function MembersPage() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  // the whole list is loaded once and filtered here; the status is on each member's profile
  const data = useAsync(async () => {
    const j = await api<any>('/api/RegisterMembers/get-all-members');
    return (j.responseCode === 204 ? [] : j.data ?? []) as any[];
  }, []);
  const types = useMemo(() => [...new Set((data.data ?? []).map((m) => m.memberType).filter(Boolean))].sort() as string[], [data.data]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data.data ?? []).filter((m) => (!type || m.memberType === type) && (!t || `${m.fullName} ${m.memberId}`.toLowerCase().includes(t)));
  }, [data.data, q, type]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * PAGE, cur * PAGE);

  return (
    <>
      <PageHeader title="Members" sub="Everyone registered with the club. Open a member to see the full profile."
        action={can('REGISTERATION', 'create') && <Link href="/members/register" className="btn btn-primary"><UserPlus className="h-4 w-4" /> Register a member</Link>} />
      <div className="mb-4 flex flex-wrap gap-3">
        <input aria-label="Search members" placeholder="Search by name or member ID" className="input max-w-sm" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Filter by member type" className="input max-w-[16rem]" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="">All member types</option>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        {!data.loading && !data.error && <p className="self-center text-sm text-muted" aria-live="polite">{rows.length.toLocaleString()} member{rows.length === 1 ? '' : 's'}</p>}
      </div>
      {data.loading ? <TableSkeleton cols={6} rows={8} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : rows.length === 0 ? (
        <EmptyState title={q || type ? 'Nothing matches your search' : 'No members yet'} hint={q || type ? 'Try a different name or ID, or clear the filters.' : 'Register the first member to get started.'} />
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Member ID</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3">Age</th><th className="px-4 py-3 text-right">Membership fee</th>
              </tr></thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.id} className="border-b border-line last:border-0 hover:bg-paper">
                    <td className="px-4 py-3 font-mono text-xs"><Link className="font-semibold text-crimson hover:underline" href={`/members/${m.id}`}>{m.memberId}</Link></td>
                    <td className="px-4 py-3 font-semibold"><Link href={`/members/${m.id}`} className="hover:underline">{m.fullName || '-'}</Link></td>
                    <td className="px-4 py-3 text-sm">{m.memberType || '-'}</td>
                    <td className="px-4 py-3 text-sm">{showDay(m.joiningDate)}</td>
                    <td className="px-4 py-3 text-sm">{m.age ?? '-'}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums">{money0(m.memberShipAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-muted">Page {cur} of {pages}</span>
              <div className="flex gap-2">
                <button className="btn btn-secondary" disabled={cur <= 1} onClick={() => setPage(cur - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /> Previous</button>
                <button className="btn btn-secondary" disabled={cur >= pages} onClick={() => setPage(cur + 1)} aria-label="Next page">Next <ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
