'use client';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus, Power, Trash2 } from 'lucide-react';
import type { ZodTypeAny } from 'zod';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from './ui';
import { useAuth } from '@/lib/auth';

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'select' | 'checkbox';
  hint?: string;
  /** static options, or the name of an entry in `config.options` that loads them */
  options?: { value: string | number; label: string }[];
  optionsFrom?: string;
  placeholder?: string;
}

export interface MasterConfig<T = any> {
  title: string;
  sub: string;
  singular: string;
  /** Right (RightIdentifier) that guards the screen. Buttons follow the person's create / edit / delete rights. */
  right: string;
  rowKey: (r: T) => string | number;
  columns: { label: string; render: (r: T) => React.ReactNode; className?: string }[];
  fields: FieldDef[];
  schema: ZodTypeAny;
  defaults: Record<string, any>;
  toForm?: (r: T) => Record<string, any>;
  load: () => Promise<T[]>;
  /** loads option lists for select fields (e.g. halls for the tables screen) */
  options?: Record<string, () => Promise<{ value: string | number; label: string }[]>>;
  save: (values: any, editing: T | null) => Promise<void>;
  remove?: (r: T) => Promise<void>;
  toggle?: { label: (r: T) => string; run: (r: T) => Promise<void> };
  search: (r: T) => string;
  deleteWarning?: (r: T) => React.ReactNode;
  emptyHint?: string;
}

function FormDialog({ cfg, editing, options, onClose, onSaved }: { cfg: MasterConfig; editing: any | null; options: Record<string, { value: string | number; label: string }[]>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<any>({
    resolver: zodResolver(cfg.schema as any),
    defaultValues: editing ? (cfg.toForm ? cfg.toForm(editing) : editing) : cfg.defaults,
    mode: 'onTouched',
  });
  const submit = handleSubmit(async (v) => {
    setErr('');
    try { await cfg.save(v, editing); toast('ok', `${cfg.singular} saved.`); onSaved(); } catch (e: any) { setErr(e.message); }
  });
  return (
    <Modal title={`${editing ? 'Edit' : 'Add'} ${cfg.singular.toLowerCase()}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        {cfg.fields.map((f) => {
          const id = `f-${f.name}`;
          const e = errors[f.name]?.message as string | undefined;
          if (f.type === 'checkbox')
            return (
              <label key={f.name} htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
                <input id={id} type="checkbox" className="h-4 w-4 accent-[#A80000]" {...register(f.name)} /> {f.label}
              </label>
            );
          const opts = f.options ?? (f.optionsFrom ? options[f.optionsFrom] ?? [] : []);
          return (
            <Field key={f.name} label={f.label} htmlFor={id} error={e} hint={f.hint}>
              {f.type === 'select' ? (
                <select id={id} className={`input ${e ? 'input-error' : ''}`} {...register(f.name)}>
                  <option value="">Choose...</option>
                  {opts.map((o) => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <input id={id} type={f.type === 'number' ? 'number' : 'text'} step={f.type === 'number' ? 'any' : undefined} placeholder={f.placeholder} className={`input ${e ? 'input-error' : ''}`} aria-invalid={!!e} {...register(f.name)} />
              )}
            </Field>
          );
        })}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function MasterCrud({ cfg }: { cfg: MasterConfig }) {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [dlg, setDlg] = useState<{ kind: 'add' } | { kind: 'edit' | 'delete'; row: any } | null>(null);
  const [busy, setBusy] = useState(false);
  const data = useAsync(() => cfg.load(), [cfg.title]);
  const opts = useAsync(async () => {
    const out: Record<string, { value: string | number; label: string }[]> = {};
    for (const [k, fn] of Object.entries(cfg.options ?? {})) out[k] = await fn();
    return out;
  }, [cfg.title]);
  const rows = useMemo(() => (data.data ?? []).filter((r) => cfg.search(r).toLowerCase().includes(q.toLowerCase())), [data.data, q, cfg]);
  const canEdit = can(cfg.right, 'edit'), canDelete = can(cfg.right, 'delete');

  return (
    <>
      <PageHeader title={cfg.title} sub={cfg.sub} action={can(cfg.right, 'create') && <button className="btn btn-primary" onClick={() => setDlg({ kind: 'add' })}><Plus className="h-4 w-4" /> Add {cfg.singular.toLowerCase()}</button>} />
      <input aria-label={`Search ${cfg.title.toLowerCase()}`} placeholder="Search" className="input mb-4 max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} />
      {data.loading ? <TableSkeleton cols={cfg.columns.length} rows={7} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : rows.length === 0 ? (
        <EmptyState title={q ? 'Nothing matches your search' : `No ${cfg.title.toLowerCase()} yet`} hint={q ? 'Try a different word or clear the search box.' : cfg.emptyHint ?? `Add the first ${cfg.singular.toLowerCase()} to get started.`} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px]">
            <thead className="border-b border-line bg-paper"><tr>{cfg.columns.map((c) => <th key={c.label} className="th">{c.label}</th>)}<th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={cfg.rowKey(r)} data-testid={`row-${cfg.rowKey(r)}`}>
                  {cfg.columns.map((c) => <td key={c.label} className={`td ${c.className ?? ''}`}>{c.render(r)}</td>)}
                  <td className="td"><div className="flex justify-end gap-1">
                    {canEdit && cfg.toggle && <button aria-label={`${cfg.toggle.label(r)} ${cfg.rowKey(r)}`} title={cfg.toggle.label(r)} className="btn btn-secondary h-8 px-2" onClick={async () => { try { await cfg.toggle!.run(r); data.reload(); } catch (e: any) { toast('err', e.message); } }}><Power className="h-4 w-4" /></button>}
                    {canEdit && <button aria-label={`Edit ${cfg.search(r).split(' ')[0]}`} title="Edit" className="btn btn-secondary h-8 px-2" onClick={() => setDlg({ kind: 'edit', row: r })}><Pencil className="h-4 w-4" /></button>}
                    {canDelete && cfg.remove && <button aria-label={`Delete ${cfg.search(r).split(' ')[0]}`} title="Delete" className="btn btn-secondary h-8 px-2 text-crimson" onClick={() => setDlg({ kind: 'delete', row: r })}><Trash2 className="h-4 w-4" /></button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dlg?.kind === 'add' && <FormDialog cfg={cfg} editing={null} options={opts.data ?? {}} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); data.reload(); }} />}
      {dlg?.kind === 'edit' && <FormDialog cfg={cfg} editing={dlg.row} options={opts.data ?? {}} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); data.reload(); }} />}
      {dlg?.kind === 'delete' && cfg.remove && (
        <ConfirmDialog title={`Delete ${cfg.singular.toLowerCase()}?`} confirmLabel="Delete" busy={busy}
          message={cfg.deleteWarning ? cfg.deleteWarning(dlg.row) : <>This removes <b>{cfg.search(dlg.row)}</b>. It cannot be undone.</>}
          onCancel={() => setDlg(null)}
          onConfirm={async () => { setBusy(true); try { await cfg.remove!(dlg.row); toast('ok', `${cfg.singular} deleted.`); data.reload(); } catch (e: any) { toast('err', e.message); } finally { setBusy(false); setDlg(null); } }} />
      )}
    </>
  );
}
