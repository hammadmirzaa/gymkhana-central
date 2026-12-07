'use client';
import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import { NAV } from '@/lib/brand';
import { useAuth } from '@/lib/auth';

export default function Overview() {
  const { user, can } = useAuth();
  const quick = NAV.filter((n) => n.href !== '/' && n.right && can(n.right, 'view'));
  return (
    <>
      <PageHeader title={`Welcome, ${user?.userName.split('@')[0]}`} sub={`Signed in as ${user?.roleName?.trim()}. You can open the areas below.`} />
      {quick.length === 0 ? (
        <div className="card p-6 text-sm text-muted">
          Your role does not have access to any screens yet. Please ask the club administrator to assign rights to your role.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {quick.map((q) => (
            <Link key={q.href} href={q.href} className="card block p-5 transition-colors hover:border-crimson">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{q.group}</p>
              <p className="mt-1 font-display text-xl">{q.label}</p>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
