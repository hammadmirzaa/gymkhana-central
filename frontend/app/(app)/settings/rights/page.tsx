'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Power, Trash2 } from 'lucide-react';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rightSchema } from '@/lib/schemas';

interface Rt { id: number; rightName: string; rightIdentifier: string; description: string | null; isActive: boolean }

function AddDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(rightSchema), mode: 'onTouched' });
  const submit = handleSubmit(async (v) => {
    try { await call('/api/Rights/create', { method: 'POST', body: v }); toast('ok', 'Right created.'); onSaved(); } catch (e: any) { setErr(e.message); }
  });
  return (
    <Modal title="Add a right" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <Field label="Name" htmlFor="rname" error={errors.rightName?.message}><input id="rname" className={`input ${errors.rightName ? 'input-error' : ''}`} {...register('rightName')} /></Field>
        <Field label="Identifier" htmlFor="rid" error={errors.rightIdentifier?.message} hint="Capital letters, numbers and underscores. Screens use this to check access."><input id="rid" className={`input ${errors.rightIdentifier ? 'input-error' : ''}`} {...register('rightIdentifier')} /></Field>
        <Field label="Description (optional)" htmlFor="rdesc" error={errors.description?.message}><input id="rdesc" className="input" {...register('description')} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={isSubmitting}>Save</button></div>
      </form>
    </Modal>
  );
}

export default function RightsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [add, setAdd] = useState(false);
  const [del, setDel] = useState<Rt | null>(null);
  const [q, setQ] = useState('');
  const data = useAsync(async () => (await call('/api/Rights/list')).result as Rt[]);
  const rows = (data.data ?? []).filter((r) => `${r.rightName} ${r.rightIdentifier}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Rights list" sub="Every area of the software that can be switched on or off for a role. Most clubs never need to change this." action={can('RIGHTS', 'create') && <button className="btn btn-primary" onClick={() => setAdd(true)}><Plus className="h-4 w-4" /> Add right</button>} />
      <input aria-label="Search rights" placeholder="Search rights" className="input mb-4 max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} />
      {data.loading ? <TableSkeleton cols={4} rows={8} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : !rows.length ? <EmptyState title="No rights found" hint={q ? 'Try a different search.' : undefined} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[620px]">
            <thead className="border-b border-line bg-paper"><tr><th className="th">Name</th><th className="th">Identifier</th><th className="th">Status</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}><td className="td font-medium">{r.rightName}</td><td className="td font-mono text-xs text-muted">{r.rightIdentifier}</td>
                  <td className="td">{r.isActive ? <span className="font-medium text-ok">Active</span> : <span className="text-muted">Inactive</span>}</td>
                  <td className="td"><div className="flex justify-end gap-1">
                    {can('RIGHTS', 'edit') && <button aria-label={`Turn ${r.isActive ? 'off' : 'on'} ${r.rightName}`} className="btn btn-secondary h-8 px-2" onClick={async () => { try { const j = await call(`/api/Rights/toggle-status/${r.id}`, { method: 'PUT' }); toast('ok', j.message); data.reload(); } catch (e: any) { toast('err', e.message); } }}><Power className="h-4 w-4" /></button>}
                    {can('RIGHTS', 'delete') && <button aria-label={`Delete ${r.rightName}`} className="btn btn-secondary h-8 px-2 text-crimson" onClick={() => setDel(r)}><Trash2 className="h-4 w-4" /></button>}
                  </div></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {add && <AddDialog onClose={() => setAdd(false)} onSaved={() => { setAdd(false); data.reload(); }} />}
      {del && <ConfirmDialog title="Delete right?" confirmLabel="Delete right" message={<>Delete <b>{del.rightName}</b>? A right that is already given to a role or person cannot be deleted.</>} onCancel={() => setDel(null)}
        onConfirm={async () => { try { await call(`/api/Rights/delete/${del.id}`, { method: 'DELETE' }); toast('ok', 'Right deleted.'); data.reload(); } catch (e: any) { toast('err', e.message); } setDel(null); }} />}
    </>
  );
}
