'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { newUserSchema, resetPasswordSchema, userSchema } from '@/lib/schemas';

interface U { id: number; name: string; email: string; roleId: number | null; roleName: string }
interface R { id: number; roleName: string; isActive: boolean | null }

function UserDialog({ edit, roles, onClose, onSaved }: { edit: U | null; roles: R[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<any>({
    resolver: zodResolver(edit ? userSchema : newUserSchema),
    defaultValues: edit ? { name: edit.name, email: edit.email, roleId: edit.roleId ?? '' } : { name: '', email: '', roleId: '', password: '' },
    mode: 'onTouched',
  });
  const submit = handleSubmit(async (v) => {
    setErr('');
    try {
      if (edit) await call(`/api/Auth/update-user/${edit.id}`, { method: 'PUT', body: { name: v.name, email: v.email, roleId: v.roleId } });
      else await call('/api/Auth/register', { method: 'POST', body: { name: v.name, email: v.email, password: v.password, roleId: v.roleId } });
      toast('ok', edit ? 'User updated.' : 'User created.');
      onSaved();
    } catch (e: any) { setErr(e.message); }
  });
  return (
    <Modal title={edit ? 'Edit user' : 'Add user'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <Field label="Full name" htmlFor="name" error={errors.name?.message as string}><input id="name" className={`input ${errors.name ? 'input-error' : ''}`} {...register('name')} /></Field>
        <Field label="Email (used to sign in)" htmlFor="uemail" error={errors.email?.message as string}><input id="uemail" type="email" className={`input ${errors.email ? 'input-error' : ''}`} {...register('email')} /></Field>
        <Field label="Role" htmlFor="roleId" error={errors.roleId?.message as string}>
          <select id="roleId" className={`input ${errors.roleId ? 'input-error' : ''}`} {...register('roleId')}>
            <option value="">Choose a role</option>
            {roles.filter((r) => r.isActive !== false).map((r) => <option key={r.id} value={r.id}>{r.roleName.trim()}</option>)}
          </select>
        </Field>
        {!edit && <Field label="Password" htmlFor="upw" hint="At least 6 characters. The user can change it after signing in." error={errors.password?.message as string}><input id="upw" type="password" autoComplete="new-password" className={`input ${errors.password ? 'input-error' : ''}`} {...register('password')} /></Field>}
        <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}

function ResetDialog({ u, onClose }: { u: U; onClose: () => void }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(resetPasswordSchema), mode: 'onTouched' });
  const submit = handleSubmit(async (v) => {
    try { await call(`/api/Auth/reset-password/${u.id}`, { method: 'PUT', body: { newPassword: v.newPassword } }); toast('ok', `Password reset for ${u.name}.`); onClose(); } catch (e: any) { setErr(e.message); }
  });
  return (
    <Modal title={`Reset password - ${u.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {err && <p role="alert" className="text-sm text-crimson">{err}</p>}
        <Field label="New password" htmlFor="rp" error={errors.newPassword?.message}><input id="rp" type="password" autoComplete="new-password" className={`input ${errors.newPassword ? 'input-error' : ''}`} {...register('newPassword')} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={isSubmitting}>Reset password</button></div>
      </form>
    </Modal>
  );
}

export default function UsersPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [dlg, setDlg] = useState<{ kind: 'add' } | { kind: 'edit' | 'reset' | 'delete'; u: U } | null>(null);
  const [busy, setBusy] = useState(false);
  const data = useAsync(async () => {
    const [u, r] = await Promise.all([call('/api/Auth/users'), call('/api/Roles/list')]);
    return { users: u.result as U[], roles: r.result as R[] };
  });
  const rows = useMemo(() => (data.data?.users ?? []).filter((u) => `${u.name} ${u.email} ${u.roleName}`.toLowerCase().includes(q.toLowerCase())), [data.data, q]);

  return (
    <>
      <PageHeader title="Users" sub="People who can sign in to the software." action={can('USER', 'create') && <button className="btn btn-primary" onClick={() => setDlg({ kind: 'add' })}><Plus className="h-4 w-4" /> Add user</button>} />
      <input aria-label="Search users" placeholder="Search by name, email or role" className="input mb-4 max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} />
      {data.loading ? <TableSkeleton cols={4} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : rows.length === 0 ? (
        <EmptyState title={q ? 'No users match your search' : 'No users yet'} hint={q ? 'Try a different name or clear the search box.' : 'Add the first user to get started.'} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-line bg-paper"><tr><th className="th">Name</th><th className="th">Email</th><th className="th">Role</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((u) => (
                <tr key={u.id} data-testid={`user-${u.id}`}>
                  <td className="td font-medium">{u.name}</td><td className="td text-muted">{u.email}</td><td className="td">{u.roleName?.trim()}</td>
                  <td className="td"><div className="flex justify-end gap-1">
                    {can('USER', 'edit') && <button aria-label={`Edit ${u.name}`} title="Edit" className="btn btn-secondary h-8 px-2" onClick={() => setDlg({ kind: 'edit', u })}><Pencil className="h-4 w-4" /></button>}
                    {can('USER', 'edit') && <Link aria-label={`Rights for ${u.name}`} title="Individual rights" className="btn btn-secondary h-8 px-2" href={`/settings/access?user=${u.id}`}><ShieldCheck className="h-4 w-4" /></Link>}
                    {can('USER', 'edit') && <button aria-label={`Reset password for ${u.name}`} title="Reset password" className="btn btn-secondary h-8 px-2" onClick={() => setDlg({ kind: 'reset', u })}><KeyRound className="h-4 w-4" /></button>}
                    {can('USER', 'delete') && <button aria-label={`Delete ${u.name}`} title="Delete" className="btn btn-secondary h-8 px-2 text-crimson" onClick={() => setDlg({ kind: 'delete', u })}><Trash2 className="h-4 w-4" /></button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dlg?.kind === 'add' && <UserDialog edit={null} roles={data.data?.roles ?? []} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); data.reload(); }} />}
      {dlg?.kind === 'edit' && <UserDialog edit={dlg.u} roles={data.data?.roles ?? []} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); data.reload(); }} />}
      {dlg?.kind === 'reset' && <ResetDialog u={dlg.u} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'delete' && (
        <ConfirmDialog title="Delete user?" confirmLabel="Delete user" busy={busy} message={<>This permanently removes <b>{dlg.u.name}</b> ({dlg.u.email}) and they will no longer be able to sign in. This cannot be undone.</>}
          onCancel={() => setDlg(null)}
          onConfirm={async () => { setBusy(true); try { await call(`/api/Auth/delete-user/${dlg.u.id}`, { method: 'DELETE' }); toast('ok', 'User deleted.'); setDlg(null); data.reload(); } catch (e: any) { toast('err', e.message); setDlg(null); } finally { setBusy(false); } }} />
      )}
    </>
  );
}
