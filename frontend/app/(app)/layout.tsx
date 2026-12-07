'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Menu, X } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Skeleton } from '@/components/ui';
import { BRAND, NAV } from '@/lib/brand';
import { useAuth } from '@/lib/auth';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { ready, user, can, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => { if (ready && !user) router.replace('/login'); }, [ready, user, router]);
  useEffect(() => setOpen(false), [path]);

  if (!ready || !user) {
    return (
      <div className="flex min-h-screen" role="status" aria-label="Loading">
        <div className="hidden w-64 space-y-4 border-r border-line bg-white p-5 lg:block"><Skeleton className="h-14 w-full" />{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
        <div className="flex-1 space-y-4 p-8"><Skeleton className="h-8 w-56" /><Skeleton className="h-40 w-full" /></div>
      </div>
    );
  }

  const items = NAV.filter((n) => !n.right || can(n.right, 'view'));
  const groups = [...new Set(items.map((i) => i.group))];
  // the most specific menu entry that matches the address is the highlighted one ("All members" must not light up on "Register a member")
  const best = items.filter((i) => (i.href === '/' ? path === '/' : path === i.href || path.startsWith(i.href + '/'))).sort((a, b) => b.href.length - a.href.length)[0];

  const nav = (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4">
      {groups.map((g) => (
        <div key={g} className="mb-5">
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{g}</p>
          {items.filter((i) => i.group === g).map((i) => {
            const active = i === best;
            return (
              <Link key={i.href} href={i.href} aria-current={active ? 'page' : undefined}
                className={`block rounded-md px-3 py-2 text-sm ${active ? 'bg-crimson font-semibold text-white' : 'text-ink hover:bg-paper'}`}>
                {i.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 flex-none flex-col border-r border-line bg-white lg:flex">
        <div className="border-b border-line px-5 py-4"><Logo className="h-14" /><p className="mt-1 font-display text-sm text-muted">{BRAND.systemName}</p></div>
        {nav}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="absolute inset-0 bg-ink/50" />
          <aside className="relative flex h-full w-72 flex-col bg-white">
            <div className="flex items-center justify-between border-b border-line px-5 py-4"><Logo className="h-12" /><button aria-label="Close menu" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button></div>
            {nav}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white px-4 sm:px-8">
          <button aria-label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <span className="hidden font-display text-sm text-muted lg:block">{BRAND.club}</span>
          <div className="flex items-center gap-4">
            <div className="text-right leading-tight">
              <p className="text-sm font-semibold" data-testid="whoami">{user.userName}</p>
              <p className="text-xs text-muted">{user.roleName?.trim()}</p>
            </div>
            <button onClick={logout} className="btn btn-secondary h-9 px-3" aria-label="Sign out"><LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Sign out</span></button>
          </div>
        </header>
        <main className="flex-1 px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
