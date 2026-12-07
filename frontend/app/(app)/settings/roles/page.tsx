'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus, Power, ShieldCheck, Trash2 } from 'lucide-react';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { roleSchema } from '@/lib/schemas';

interface R { id: number; roleName: string; isActive: boolean | null }

function RoleDialog({ edit, onClose, onSaved }: { edit: R | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(roleSchema), defaultValues: { roleName: edit?.roleName?.trim() ?? '' }, mode: 'onTouched' });
  const submit = handleSubmit(async (v) => {
    try {
      if (edit) await call(`/api/Roles/update/${edit.id}`, { method: 'PUT', body: { roleName: v.roleName } });
      else await call('/api/Roles/create', { method: 'POST', body: { roleName: v.roleName, applicationId: 1 } });
      toast('ok', edit ? 'Role updated.' : 'Role created.'); onSaved();
    } catch (e: any) { setErr(e.message); }
  });
  return (
    <Modal title={edit ? 'Edit role' : 'Add role'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <Field label="Role name" htmlFor="rn" error={errors.roleName?.message} hint="For example: Accounts, Reception, Restaurant"><input id="rn" className={`input ${errors.roleName ? 'input-error' : ''}`} {...register('roleName')} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={isSubmitting}>Save</button></div>
      </form>
    </Modal>
  );
}

export default function RolesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [dlg, setDlg] = useState<{ kind: 'add' } | { kind: 'edit' | 'delete'; r: R } | null>(null);
  const [busy, setBusy] = useState(false);
  const data = useAsync(async () => (await call('/api/Roles/list')).result as R[]);

  return (
    <>
      <PageHeader title="Roles" sub="A role groups the access rights given to a department, such as Accounts or Reception." action={can('ROLES', 'create') && <button className="btn btn-primary" onClick={() => setDlg({ kind: 'add' })}><Plus className="h-4 w-4" /> Add role</button>} />
      {data.loading ? <TableSkeleton cols={3} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : !data.data?.length ? <EmptyState title="No roles yet" hint="Add a role, then choose what it can access." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px]">
            <thead className="border-b border-line bg-paper"><tr><th className="th">Role</th><th className="th">Status</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.data.map((r) => (
                <tr key={r.id} data-testid={`role-${r.id}`}>
                  <td className="td font-medium">{r.roleName.trim()}</td>
                  <td className="td">{r.isActive === false ? <span className="text-muted">Inactive</span> : <span className="font-medium text-ok">Active</span>}</td>
                  <td className="td"><div className="flex justify-end gap-1">
                    {can('ROLES', 'edit') && <Link aria-label={`Access rights for ${r.roleName.trim()}`} title="Access rights" className="btn btn-secondary h-8 px-2" href={`/settings/access?role=${r.id}`}><ShieldCheck className="h-4 w-4" /></Link>}
                    {can('ROLES', 'edit') && <button aria-label={`Edit ${r.roleName.trim()}`} title="Edit" className="btn btn-secondary h-8 px-2" onClick={() => setDlg({ kind: 'edit', r })}><Pencil className="h-4 w-4" /></button>}
                    {can('ROLES', 'edit') && <button aria-label={`Turn ${r.isActive === false ? 'on' : 'off'} ${r.roleName.trim()}`} title={r.isActive === false ? 'Activate' : 'Deactivate'} className="btn btn-secondary h-8 px-2" onClick={async () => { try { const j = await call(`/api/Roles/toggle-status/${r.id}`, { method: 'PUT' }); toast('ok', j.message); data.reload(); } catch (e: any) { toast('err', e.message); } }}><Power className="h-4 w-4" /></button>}
                    {can('ROLES', 'delete') && <button aria-label={`Delete ${r.roleName.trim()}`} title="Delete" className="btn btn-secondary h-8 px-2 text-crimson" onClick={() => setDlg({ kind: 'delete', r })}><Trash2 className="h-4 w-4" /></button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dlg?.kind === 'add' && <RoleDialog edit={null} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); data.reload(); }} />}
      {dlg?.kind === 'edit' && <RoleDialog edit={dlg.r} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); data.reload(); }} />}
      {dlg?.kind === 'delete' && (
        <ConfirmDialog title="Delete role?" confirmLabel="Delete role" busy={busy} message={<>Delete <b>{dlg.r.roleName.trim()}</b>? A role that still has users cannot be deleted - move those users to another role first.</>} onCancel={() => setDlg(null)}
          onConfirm={async () => { setBusy(true); try { await call(`/api/Roles/delete/${dlg.r.id}`, { method: 'DELETE' }); toast('ok', 'Role deleted.'); data.reload(); } catch (e: any) { toast('err', e.message); } finally { setBusy(false); setDlg(null); } }} />
      )}
    </>
  );
}
