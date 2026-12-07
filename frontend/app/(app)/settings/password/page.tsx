'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Field, PageHeader, useToast } from '@/components/ui';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { changePasswordSchema } from '@/lib/schemas';

export default function PasswordPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [err, setErr] = useState('');
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(changePasswordSchema), mode: 'onTouched' });
  const submit = handleSubmit(async (v) => {
    setErr('');
    try {
      await call(`/api/Auth/change-password/${user!.userId}`, { method: 'PUT', body: { oldPassword: v.oldPassword, newPassword: v.newPassword } });
      toast('ok', 'Your password has been changed.'); reset();
    } catch (e: any) { setErr(e.message); }
  });
  return (
    <>
      <PageHeader title="My password" sub="Change the password you use to sign in." />
      <form onSubmit={submit} noValidate className="card max-w-md space-y-4 p-6">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <Field label="Current password" htmlFor="old" error={errors.oldPassword?.message}><input id="old" type="password" autoComplete="current-password" className={`input ${errors.oldPassword ? 'input-error' : ''}`} {...register('oldPassword')} /></Field>
        <Field label="New password" htmlFor="new" error={errors.newPassword?.message} hint="At least 6 characters."><input id="new" type="password" autoComplete="new-password" className={`input ${errors.newPassword ? 'input-error' : ''}`} {...register('newPassword')} /></Field>
        <Field label="New password again" htmlFor="confirm" error={errors.confirm?.message}><input id="confirm" type="password" autoComplete="new-password" className={`input ${errors.confirm ? 'input-error' : ''}`} {...register('confirm')} /></Field>
        <button className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Change password'}</button>
      </form>
    </>
  );
}
