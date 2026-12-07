'use client';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ChefHat, Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const R = 'MENU_ITEM';
const req = (label: string, max = 100) => z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
const money = (label: string) => z.preprocess((v) => (v === '' || v === null || v === undefined ? undefined : v), z.coerce.number({ error: `${label} must be a number` }).min(0, `${label} cannot be negative`).optional());
const itemSchema = z.object({
  resId: z.coerce.number({ error: 'Enter a number' }).int().min(1, 'Restaurant must be 1 or more'),
  menuId: z.coerce.number({ error: 'Enter a number' }).int().min(1, 'Menu must be 1 or more'),
  code: z.coerce.number({ error: 'Enter a number' }).int().min(1, 'Item code must be 1 or more'),
  name: req('Item name'), mainHead: req('Category', 60), dept: z.string().trim().max(60).optional().or(z.literal('')),
  priceF: money('Full price'), priceH: money('Half price'), priceS: money('Small price'), costF: money('Full cost'), costH: money('Half cost'), costS: money('Small cost'),
});

function ItemDialog({ item, categories, depts, onClose, onSaved }: { item: any | null; categories: string[]; depts: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const full = useAsync(async () => (item ? (await call(`/api/Items/single?resId=${item.resId}&menuId=${item.menuId}&code=${item.code}`)).data : null), [item?.code]);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<any>({ resolver: zodResolver(itemSchema as any), mode: 'onTouched',
    defaultValues: item ? { resId: item.resId, menuId: item.menuId, code: item.code, name: item.name, mainHead: item.mainHead ?? '', dept: item.dept ?? '', priceF: item.priceF ?? '', priceH: item.priceH ?? '', priceS: item.priceS ?? '', costF: '', costH: '', costS: '' } : { resId: 1, menuId: '', code: '', name: '', mainHead: '', dept: '', priceF: '', priceH: '', priceS: '', costF: '', costH: '', costS: '' } });
  const submit = handleSubmit(async (v) => {
    setErr('');
    try {
      const clean = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== ''));
      if (item) await call(`/api/Items/update?resId=${item.resId}&menuId=${item.menuId}&code=${item.code}`, { method: 'PUT', body: clean });
      else await call('/api/Items/create', { method: 'POST', body: { ...clean, status: 'Y', ustatus: 0 } });
      toast('ok', 'Menu item saved.'); onSaved();
    } catch (e: any) { setErr(e.message); }
  });
  void reset; void full;
  const num = (name: string, label: string, ro = false) => (
    <Field label={label} htmlFor={`i-${name}`} error={errors[name]?.message as string}>
      <input id={`i-${name}`} type="number" step="any" readOnly={ro} className={`input ${errors[name] ? 'input-error' : ''} ${ro ? 'bg-paper' : ''}`} {...register(name)} />
    </Field>
  );
  return (
    <Modal title={item ? 'Edit menu item' : 'Add menu item'} onClose={onClose} wide>
      <form onSubmit={submit} noValidate className="space-y-4">
        {err && <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
        <div className="grid gap-4 sm:grid-cols-3">{num('resId', 'Restaurant no.', !!item)}{num('menuId', 'Menu no.', !!item)}{num('code', 'Item code', !!item)}</div>
        <Field label="Item name" htmlFor="i-name" error={errors.name?.message as string}><input id="i-name" className={`input ${errors.name ? 'input-error' : ''}`} {...register('name')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="i-mainHead" error={errors.mainHead?.message as string}>
            <select id="i-mainHead" className={`input ${errors.mainHead ? 'input-error' : ''}`} {...register('mainHead')}><option value="">Choose a category</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          </Field>
          <Field label="Kitchen department" htmlFor="i-dept"><select id="i-dept" className="input" {...register('dept')}><option value="">None</option>{depts.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">{num('priceF', 'Full price (Rs.)')}{num('priceH', 'Half price (Rs.)')}{num('priceS', 'Small price (Rs.)')}</div>
        <div className="grid gap-4 sm:grid-cols-3">{num('costF', 'Full cost (Rs.)')}{num('costH', 'Half cost (Rs.)')}{num('costS', 'Small cost (Rs.)')}</div>
        {item && <p className="text-xs text-muted">Leave a price or cost blank to keep what is saved.</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}

interface Ing { itemCode: string; consType: string; usagef: string; usageh: string; usages: string; usagexl: string }

function RecipeDialog({ item, onClose }: { item: any; onClose: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Ing[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const store = useAsync(async () => ((await call('/api/GeneralStoreItems/list')).data?.data ?? []) as { name: string; itemCode: any; unitType: string }[]);
  const rec = useAsync(async () => {
    const j = await call(`/api/Items/recipe?code=${item.code}&resId=${item.resId}&menuId=${item.menuId}`);
    setRows(j.data.ingredients.map((i: any) => ({ itemCode: String(i.itemCode ?? ''), consType: i.consType ?? '', usagef: String(i.usagef ?? ''), usageh: String(i.usageh ?? ''), usages: String(i.usages ?? ''), usagexl: String(i.usagexl ?? '') })));
    return j.data;
  }, [item.code]);
  const nameOf = useMemo(() => { const m = new Map<string, string>(); (store.data ?? []).forEach((s) => m.set(String(s.itemCode).trim(), `${s.name} (${String(s.unitType ?? '').trim() || 'unit'})`)); return m; }, [store.data]);
  const set = (i: number, k: keyof Ing, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const bad = rows.map((r) => (!r.itemCode ? 'Choose the ingredient' : (['usagef', 'usageh', 'usages', 'usagexl'] as const).some((k) => r[k] !== '' && (Number.isNaN(Number(r[k])) || Number(r[k]) < 0)) ? 'Amounts must be numbers, 0 or more' : ''));

  async function save() {
    if (bad.some(Boolean)) { setErr('Fix the rows marked in red first.'); return; }
    setBusy(true); setErr('');
    try {
      await call('/api/Items/recipe/save', { method: 'POST', body: { code: item.code, resId: item.resId, menuId: item.menuId, ingredients: rows.map((r) => ({ itemCode: Number(r.itemCode), consType: r.consType, usagef: Number(r.usagef || 0), usageh: Number(r.usageh || 0), usages: Number(r.usages || 0), usagexl: Number(r.usagexl || 0) })) } });
      toast('ok', 'Recipe saved.'); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <Modal title={`Recipe - ${item.name}`} onClose={onClose} wide>
      <p className="mb-3 text-sm text-muted">Store items used up each time this dish is sold. Amounts are per full, half, small and extra-large portion.</p>
      {err && <p role="alert" className="mb-3 rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
      {rec.loading || store.loading ? <TableSkeleton rows={3} cols={5} /> : rec.error ? <ErrorState message={rec.error} onRetry={rec.reload} /> : (
        <div className="space-y-2">
          {rows.length === 0 && <p className="text-sm text-muted">No ingredients yet.</p>}
          {rows.map((r, i) => (
            <div key={i}>
              <div className="grid grid-cols-[2fr_1fr_repeat(4,0.8fr)_auto] items-center gap-2">
                <select aria-label={`Ingredient ${i + 1}`} className={`input ${bad[i] ? 'input-error' : ''}`} value={r.itemCode} onChange={(e) => set(i, 'itemCode', e.target.value)}>
                  <option value="">Choose store item</option>
                  {r.itemCode && !nameOf.has(r.itemCode) && <option value={r.itemCode}>Unknown item ({r.itemCode})</option>}
                  {(store.data ?? []).map((s) => <option key={String(s.itemCode)} value={String(s.itemCode).trim()}>{nameOf.get(String(s.itemCode).trim())}</option>)}
                </select>
                <input aria-label={`Type ${i + 1}`} placeholder="Type" className="input" value={r.consType} onChange={(e) => set(i, 'consType', e.target.value)} />
                {([['usagef', 'Full'], ['usageh', 'Half'], ['usages', 'Small'], ['usagexl', 'XL']] as const).map(([k, l]) => <input key={k} type="number" step="any" aria-label={`${l} amount ${i + 1}`} placeholder={l} className="input" value={r[k]} onChange={(e) => set(i, k, e.target.value)} />)}
                <button aria-label={`Remove ingredient ${i + 1}`} className="btn btn-secondary h-10 px-2 text-crimson" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
              </div>
              {bad[i] && <p role="alert" className="mt-1 text-xs font-medium text-crimson">{bad[i]}</p>}
            </div>
          ))}
          <button className="btn btn-secondary h-9" onClick={() => setRows([...rows, { itemCode: '', consType: '', usagef: '', usageh: '', usages: '', usagexl: '' }])}><Plus className="h-4 w-4" /> Add ingredient</button>
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy || rec.loading}>{busy ? 'Saving...' : 'Save recipe'}</button></div>
    </Modal>
  );
}

export default function MenuItemsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [dlg, setDlg] = useState<{ kind: 'add' } | { kind: 'edit' | 'delete' | 'recipe'; row: any } | null>(null);
  const [busy, setBusy] = useState(false);
  const data = useAsync(async () => {
    const [i, c, d] = await Promise.all([call('/api/Items/list'), call('/api/Mcates/list').catch(() => ({ data: { data: [] } })), call('/api/Departments').catch(() => ({ data: [] }))]);
    return { items: (i.data?.items ?? []) as any[], categories: (c.data?.data ?? []).map((x: any) => x.name) as string[], depts: (d.data ?? []).map((x: any) => x.dname) as string[] };
  });
  const rows = useMemo(() => (data.data?.items ?? []).filter((r) => `${r.name} ${r.mainHead ?? ''} ${r.code}`.toLowerCase().includes(q.toLowerCase())), [data.data, q]);

  return (
    <>
      <PageHeader title="Menu items" sub="Dishes and drinks on the restaurant menu, with prices and recipes." action={can(R, 'create') && <button className="btn btn-primary" onClick={() => setDlg({ kind: 'add' })}><Plus className="h-4 w-4" /> Add menu item</button>} />
      <input aria-label="Search menu items" placeholder="Search by name, category or code" className="input mb-4 max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} />
      {data.loading ? <TableSkeleton cols={6} rows={8} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : rows.length === 0 ? <EmptyState title={q ? 'Nothing matches your search' : 'No menu items yet'} /> : (
        <div className="card max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[720px]">
            <thead className="sticky top-0 border-b border-line bg-paper"><tr><th className="th">Code</th><th className="th">Item</th><th className="th">Category</th><th className="th text-right">Full</th><th className="th text-right">Half</th><th className="th text-right">Small</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={`${r.resId}-${r.menuId}-${r.code}`}>
                  <td className="td font-mono text-xs">{r.code}</td><td className="td font-medium">{r.name}</td><td className="td">{r.mainHead || '-'}</td>
                  <td className="td text-right">{r.priceF ?? '-'}</td><td className="td text-right">{r.priceH ?? '-'}</td><td className="td text-right">{r.priceS ?? '-'}</td>
                  <td className="td"><div className="flex justify-end gap-1">
                    {can(R, 'edit') && <button aria-label={`Recipe for ${r.name}`} title="Recipe" className="btn btn-secondary h-8 px-2" onClick={() => setDlg({ kind: 'recipe', row: r })}><ChefHat className="h-4 w-4" /></button>}
                    {can(R, 'edit') && <button aria-label={`Edit ${r.name}`} title="Edit" className="btn btn-secondary h-8 px-2" onClick={() => setDlg({ kind: 'edit', row: r })}><Pencil className="h-4 w-4" /></button>}
                    {can(R, 'delete') && <button aria-label={`Delete ${r.name}`} title="Delete" className="btn btn-secondary h-8 px-2 text-crimson" onClick={() => setDlg({ kind: 'delete', row: r })}><Trash2 className="h-4 w-4" /></button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(dlg?.kind === 'add' || dlg?.kind === 'edit') && <ItemDialog item={dlg.kind === 'edit' ? dlg.row : null} categories={data.data?.categories ?? []} depts={data.data?.depts ?? []} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); data.reload(); }} />}
      {dlg?.kind === 'recipe' && <RecipeDialog item={dlg.row} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'delete' && (
        <ConfirmDialog title="Delete menu item?" confirmLabel="Delete" busy={busy} message={<>Remove <b>{dlg.row.name}</b> from the menu? Past orders keep their history.</>} onCancel={() => setDlg(null)}
          onConfirm={async () => { setBusy(true); try { await call(`/api/Items/delete?resId=${dlg.row.resId}&menuId=${dlg.row.menuId}&code=${dlg.row.code}`, { method: 'DELETE' }); toast('ok', 'Menu item deleted.'); data.reload(); } catch (e: any) { toast('err', e.message); } finally { setBusy(false); setDlg(null); } }} />
      )}
    </>
  );
}
