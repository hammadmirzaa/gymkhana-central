'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { EmptyState, ErrorState, PageHeader, TableSkeleton, useAsync, useToast, ConfirmDialog } from '@/components/ui';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const ACTIONS = [['canView', 'View'], ['canCreate', 'Add'], ['canEdit', 'Change'], ['canDelete', 'Delete'], ['canApprove', 'Approve'], ['canPrint', 'Print']] as const;
type Key = (typeof ACTIONS)[number][0];
interface Row { rightId: number; rightName: string; rightIdentifier: string; isUserSpecific?: boolean; isAssigned?: boolean; canView: boolean; canCreate: boolean; canEdit: boolean; canDelete: boolean; canApprove: boolean; canPrint: boolean }
const flags = (r: Row) => ACTIONS.map(([k]) => (r[k] ? 1 : 0)).join('');
const pretty = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function Matrix() {
  const params = useSearchParams();
  const router = useRouter();
  const { can } = useAuth();
  const toast = useToast();
  const roleId = Number(params.get('role')) || 0;
  const userId = Number(params.get('user')) || 0;
  const [rows, setRows] = useState<Row[]>([]);
  const [orig, setOrig] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [filter, setFilter] = useState('');

  const lists = useAsync(async () => {
    const [r, u] = await Promise.all([call('/api/Roles/list'), can('USER', 'view') ? call('/api/Auth/users') : Promise.resolve({ result: [] })]);
    return { roles: r.result as any[], users: u.result as any[] };
  });
  const detail = useAsync(async () => {
    if (roleId) return call(`/api/UserRoleRights/role/${roleId}`);
    if (userId) return call(`/api/UserRoleRights/user/${userId}/matrix`);
    return null;
  }, [roleId, userId]);

  useEffect(() => { if (detail.data?.result) { setRows(detail.data.result); setOrig(detail.data.result); } else { setRows([]); setOrig([]); } }, [detail.data]);

  const dirty = useMemo(() => rows.filter((r, i) => flags(r) !== flags(orig[i] ?? r)), [rows, orig]);
  const shown = rows.filter((r) => `${r.rightName} ${r.rightIdentifier}`.toLowerCase().includes(filter.toLowerCase()));
  const toggle = (id: number, k: Key) => setRows((x) => x.map((r) => (r.rightId === id ? { ...r, [k]: !r[k] } : r)));
  const setAll = (id: number, v: boolean) => setRows((x) => x.map((r) => (r.rightId === id ? { ...r, canView: v, canCreate: v, canEdit: v, canDelete: v, canApprove: v, canPrint: v } : r)));

  async function save() {
    setSaving(true);
    try {
      if (roleId) {
        const rights = rows.filter((r) => ACTIONS.some(([k]) => r[k])).map((r) => ({ rightId: r.rightId, ...Object.fromEntries(ACTIONS.map(([k]) => [k, r[k]])) }));
        if (!rights.length) throw new Error('Give this role at least one right. To remove a role from the software, deactivate it instead.');
        await call('/api/UserRoleRights/assign-role-rights', { method: 'POST', body: { roleId, rights } });
      } else {
        for (const r of dirty) await call('/api/UserRoleRights/update-user-right', { method: 'PUT', body: { userId, rightId: r.rightId, ...Object.fromEntries(ACTIONS.map(([k]) => [k, r[k]])) } });
      }
      toast('ok', 'Access rights saved.');
      detail.reload();
    } catch (e: any) { toast('err', e.message); } finally { setSaving(false); }
  }

  const choose = (v: string) => { const [k, id] = v.split(':'); router.replace(v ? `/settings/access?${k}=${id}` : '/settings/access'); };
  const editable = roleId ? can('ROLES', 'edit') : can('USER', 'edit');

  return (
    <>
      <PageHeader title="Access rights" sub="Choose what each role - or one individual person - may see and do. Changes apply the next time they sign in." />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="who" className="mb-1 block text-sm font-medium">Edit rights for</label>
          <select id="who" className="input min-w-64" value={roleId ? `role:${roleId}` : userId ? `user:${userId}` : ''} onChange={(e) => choose(e.target.value)} disabled={lists.loading}>
            <option value="">Choose a role or a person</option>
            <optgroup label="Roles">{lists.data?.roles.map((r) => <option key={r.id} value={`role:${r.id}`}>{r.roleName.trim()}</option>)}</optgroup>
            {!!lists.data?.users.length && <optgroup label="Individual people">{lists.data.users.map((u) => <option key={u.id} value={`user:${u.id}`}>{u.name} ({u.roleName?.trim()})</option>)}</optgroup>}
          </select>
        </div>
        {(roleId || userId) > 0 && <input aria-label="Filter rights" placeholder="Filter the list" className="input max-w-52" value={filter} onChange={(e) => setFilter(e.target.value)} />}
        {roleId > 0 && editable && <button className="btn btn-secondary" onClick={() => setConfirmAll(true)}>Give all rights</button>}
      </div>

      {!roleId && !userId ? <EmptyState title="Choose who to edit" hint="Pick a role (for a whole department) or a person (for a special exception)." />
        : detail.loading ? <TableSkeleton rows={8} cols={7} />
        : detail.error ? <ErrorState message={detail.error} onRetry={detail.reload} />
        : (
          <>
            {userId > 0 && <p className="mb-3 text-sm text-muted">Showing <b>{detail.data?.userName}</b>. Rows marked <span className="font-semibold text-crimson">Personal</span> override the role; clear them with &ldquo;Use role setting&rdquo;.</p>}
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[760px]">
                <thead className="border-b border-line bg-paper"><tr><th className="th">Area</th>{ACTIONS.map(([, l]) => <th key={l} className="th text-center">{l}</th>)}<th className="th text-right"> </th></tr></thead>
                <tbody className="divide-y divide-line">
                  {shown.map((r) => (
                    <tr key={r.rightId} className={flags(r) !== flags(orig.find((o) => o.rightId === r.rightId) ?? r) ? 'bg-crimson-soft' : ''}>
                      <td className="td"><span className="font-medium">{pretty(r.rightIdentifier)}</span>{r.isUserSpecific && <span className="ml-2 text-xs font-semibold text-crimson">Personal</span>}</td>
                      {ACTIONS.map(([k, l]) => (
                        <td key={k} className="td text-center"><input type="checkbox" className="h-4 w-4 accent-[#A80000]" aria-label={`${l} ${pretty(r.rightIdentifier)}`} checked={!!r[k]} disabled={!editable} onChange={() => toggle(r.rightId, k)} /></td>
                      ))}
                      <td className="td text-right">
                        {editable && <button className="text-xs font-medium text-crimson hover:underline" onClick={() => setAll(r.rightId, !ACTIONS.every(([k]) => r[k]))}>{ACTIONS.every(([k]) => r[k]) ? 'Clear row' : 'Tick row'}</button>}
                        {editable && userId > 0 && r.isUserSpecific && <button className="ml-3 text-xs font-medium text-muted hover:underline" onClick={async () => { try { await call(`/api/UserRoleRights/remove-user-right/${userId}/${r.rightId}`, { method: 'DELETE' }); toast('ok', 'Back to the role setting.'); detail.reload(); } catch (e: any) { toast('err', e.message); } }}>Use role setting</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editable && (
              <div className="sticky bottom-0 mt-4 flex items-center justify-between rounded-lg border border-line bg-white px-4 py-3 shadow-card">
                <span className="text-sm text-muted">{roleId ? `${rows.filter((r) => ACTIONS.some(([k]) => r[k])).length} areas selected` : `${dirty.length} change(s) not saved`}</span>
                <div className="flex gap-2">
                  <button className="btn btn-secondary" disabled={!dirty.length || saving} onClick={() => setRows(orig)}>Undo changes</button>
                  <button className="btn btn-primary" disabled={(roleId > 0 ? !dirty.length : !dirty.length) || saving} onClick={save}>{saving ? 'Saving...' : 'Save changes'}</button>
                </div>
              </div>
            )}
          </>
        )}
      {confirmAll && (
        <ConfirmDialog title="Give all rights?" confirmLabel="Give all rights" message="This role will be able to see and do everything in the software. Use it only for administrators."
          onCancel={() => setConfirmAll(false)}
          onConfirm={async () => { try { await call(`/api/UserRoleRights/assign-all-rights-to-role?roleId=${roleId}`, { method: 'POST' }); toast('ok', 'All rights given.'); detail.reload(); } catch (e: any) { toast('err', e.message); } setConfirmAll(false); }} />
      )}
    </>
  );
}

export default function AccessPage() {
  return <Suspense><Matrix /></Suspense>;
}
