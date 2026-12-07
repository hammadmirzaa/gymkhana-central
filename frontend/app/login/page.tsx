'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { z } from 'zod';
import { Logo } from '@/components/Logo';
import { Field } from '@/components/ui';
import { BRAND } from '@/lib/brand';
import { useAuth } from '@/lib/auth';
import { loginSchema } from '@/lib/schemas';

type Form = z.infer<typeof loginSchema>;

function Hero() {
  const [failed, setFailed] = useState(false);
  const url = BRAND.loginImageUrl;
  return (
    <aside className="relative hidden flex-1 overflow-hidden bg-ink lg:block" aria-hidden={!url || failed}>
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={`The ${BRAND.club} building`} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        /* Fallback: a flat panel echoing the logo's diamond and crown - used when no website photo is set or it cannot load. */
        <svg viewBox="0 0 600 800" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" role="img" aria-label="">
          <rect width="600" height="800" fill="#141414" />
          <g fill="none" stroke="#A80000" strokeWidth="2">
            <path d="M300 250 L470 420 L300 590 L130 420 Z" />
            <path d="M300 300 L420 420 L300 540 L180 420 Z" opacity=".6" />
            <path d="M300 350 L370 420 L300 490 L230 420 Z" opacity=".35" />
          </g>
          <g fill="#A80000"><circle cx="300" cy="196" r="7" /><circle cx="236" cy="214" r="5" /><circle cx="364" cy="214" r="5" /></g>
          <path d="M236 232 L268 262 L300 214 L332 262 L364 232" fill="none" stroke="#D40A0A" strokeWidth="3" />
        </svg>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-ink/90 px-10 py-8 text-white">
        <p className="font-display text-3xl">{BRAND.club}</p>
        <p className="mt-1 text-sm text-white/70">{BRAND.address}</p>
      </div>
    </aside>
  );
}

function LoginForm() {
  const { login, user, ready } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [show, setShow] = useState(false);
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(loginSchema), mode: 'onTouched' });

  useEffect(() => { if (ready && user) router.replace('/'); }, [ready, user, router]);

  const onSubmit = handleSubmit(async (v) => {
    setServerError('');
    const r = await login(v.email.trim(), v.password);
    if (r.ok) router.replace('/');
    else setServerError(r.message);
  });

  return (
    <main className="flex min-h-screen">
      <section className="flex w-full flex-col justify-center bg-paper px-6 py-10 sm:px-14 lg:w-[480px] lg:flex-none">
        <div className="mx-auto w-full max-w-sm">
          <Logo className="mx-auto h-28" />
          <h1 className="mt-6 text-center font-display text-3xl text-ink">{BRAND.systemName}</h1>
          <p className="mt-1 text-center text-sm text-muted">{BRAND.tagline}</p>

          {params.get('expired') && !serverError && (
            <p role="status" className="mt-6 rounded-md border border-line bg-white px-3 py-2 text-sm text-ink">Your session ended. Please sign in again.</p>
          )}
          {serverError && <p role="alert" className="mt-6 rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm font-medium text-crimson-dark">{serverError}</p>}

          <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
            <Field label="Email" htmlFor="email" error={errors.email?.message}>
              <input id="email" type="email" autoComplete="username" autoFocus placeholder="name@club.com" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-err' : undefined}
                className={`input ${errors.email ? 'input-error' : ''}`} {...register('email')} />
            </Field>
            <Field label="Password" htmlFor="password" error={errors.password?.message}>
              <div className="relative">
                <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-err' : undefined}
                  className={`input pr-10 ${errors.password ? 'input-error' : ''}`} {...register('password')} />
                <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 px-3 text-muted hover:text-ink">
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>
            <button type="submit" disabled={isSubmitting} className="btn btn-primary w-full">
              {isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Signing in...</> : 'Sign in'}
            </button>
          </form>
          <p className="mt-8 text-center text-xs text-muted">Trouble signing in? Ask the club administrator to reset your password.</p>
        </div>
      </section>
      <Hero />
    </main>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
