import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { BRAND } from '@/lib/brand';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-paper px-6 text-center">
      <Logo className="h-24" />
      <p className="mt-8 font-display text-6xl text-crimson">404</p>
      <h1 className="mt-2 font-display text-2xl text-ink">This page does not exist</h1>
      <p className="mt-2 max-w-md text-sm text-muted">
        The address may have been typed wrongly, or the page may have moved. Nothing has been changed in {BRAND.systemName}.
      </p>
      <Link href="/" className="btn btn-primary mt-7">Back to the dashboard</Link>
    </main>
  );
}
