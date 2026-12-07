'use client';
import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, useAsync, useToast } from '@/components/ui';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface Line { memberTypeId: string; standardRate: string; grate: string; familyRate: string }
const emptyLine = (): Line => ({ memberTypeId: '', standardRate: '', grate: '', familyRate: '' });
const n = (v: string) => (v === '' ? null : Number(v));
const FLAGS: [string, string][] = [['isActive', 'Active'], ['isFnB', 'Food and beverage'], ['isAttendanceFacility', 'Charged by attendance'], ['isAttendenceBase', 'Attendance based'], ['isMonthlyBase', 'Charged every month']];

function RateDialog({ master, facilities, memberTypes, onClose, onSaved }: { master: any | null; facilities: any[]; memberTypes: any[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ mainFacilityCode: master?.mainFacilityCode ?? '', facilityDescription: master?.facilityDescription ?? '', facilityRate: master?.facilityRate ?? '', gst: master?.gst ?? '',
    isActive: master ? !!master.isActive : true, isFnB: !!master?.isFnB, isAttendanceFacility: !!master?.isAttendanceFacility, isAttendenceBase: !!master?.isAttendenceBase, isMonthlyBase: !!master?.isMonthlyBase });
  const [lines, setLines] = useState<Line[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const loaded = useAsync(async () => {
    if (!master) return [] as Line[];
    const j = await call(`/api/FacilityDetails/get-detail?id=${master.id}`);
    const l: Line[] = (j.data?.segmentDetails ?? []).map((d: any) => ({ memberTypeId: d.memberTypeId ?? '', standardRate: d.standardRate ?? '', grate: d.grate ?? '', familyRate: d.familyRate ?? '' }));
    setLines(l);
    return l;
  }, [master?.id]);

  function validate() {
    const e: Record<string, string> = {};
    if (!master && !f.mainFacilityCode) e.mainFacilityCode = 'Choose the facility this rate belongs to';
    if (f.facilityRate !== '' && (Number.isNaN(Number(f.facilityRate)) || Number(f.facilityRate) < 0)) e.facilityRate = 'Rate must be a number, 0 or more';
    if (f.gst !== '' && (Number.isNaN(Number(f.gst)) || Number(f.gst) < 0 || Number(f.gst) > 100)) e.gst = 'GST must be between 0 and 100';
    const seen = new Set<string>();
    lines.forEach((l, i) => {
      if (!l.memberTypeId) e[`l${i}`] = 'Choose a member type';
      else if (seen.has(l.memberTypeId)) e[`l${i}`] = 'This member type is already in the list';
      seen.add(l.memberTypeId);
      for (const k of ['standardRate', 'grate', 'familyRate'] as const) if (l[k] !== '' && (Number.isNaN(Number(l[k])) || Number(l[k]) < 0)) e[`l${i}`] = 'Rates must be numbers, 0 or more';
    });
    setErrors(e);
    return !Object.keys(e).length;
  }

  async function save() {
    if (!validate()) return;
    setBusy(true); setErr('');
    try {
      const m = { ...(master ?? {}), ...f, facilityRate: n(String(f.facilityRate)), gst: n(String(f.gst)), isActive: f.isActive ? 1 : 0, isFnB: f.isFnB ? 1 : 0, isAttendanceFacility: f.isAttendanceFacility ? 1 : 0, isAttendenceBase: f.isAttendenceBase ? 1 : 0, isMonthlyBase: f.isMonthlyBase ? 1 : 0, id: master?.id ?? 0 };
      await call('/api/FacilityDetails/create-facility', { method: 'POST', body: { tblFacilitySegmentMaster: m, tblFacilitySegmentDetails: lines.map((l) => ({ memberTypeId: l.memberTypeId, standardRate: n(String(l.standardRate)), grate: n(String(l.grate)), familyRate: n(String(l.familyRate)) })) } });
      toast('ok', 'Facility rate saved.'); onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <Modal title={master ? 'Edit facility rate' : 'Add facility rate'} onClose={onClose} wide>
      {err && <p role="alert" className="mb-3 rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Facility" htmlFor="fr-main" error={errors.mainFacilityCode} hint={master ? 'Cannot be changed after it is created' : undefined}>
          <select id="fr-main" className={`input ${errors.mainFacilityCode ? 'input-error' : ''}`} value={f.mainFacilityCode} disabled={!!master} onChange={(e) => setF({ ...f, mainFacilityCode: e.target.value })}>
            <option value="">Choose a facility</option>{facilities.map((x) => <option key={x.facilityCode} value={x.facilityCode}>{x.facilityDescription}</option>)}
          </select>
        </Field>
        <Field label="Rate name" htmlFor="fr-desc"><input id="fr-desc" className="input" value={f.facilityDescription} onChange={(e) => setF({ ...f, facilityDescription: e.target.value })} /></Field>
        <Field label="Default rate (Rs.)" htmlFor="fr-rate" error={errors.facilityRate}><input id="fr-rate" type="number" className={`input ${errors.facilityRate ? 'input-error' : ''}`} value={f.facilityRate} onChange={(e) => setF({ ...f, facilityRate: e.target.value })} /></Field>
        <Field label="GST (%)" htmlFor="fr-gst" error={errors.gst}><input id="fr-gst" type="number" className={`input ${errors.gst ? 'input-error' : ''}`} value={f.gst} onChange={(e) => setF({ ...f, gst: e.target.value })} /></Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
        {FLAGS.map(([k, label]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#A80000]" checked={(f as any)[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {label}</label>)}
      </div>

      <h3 className="mb-2 mt-6 font-display text-lg">Rates by member type</h3>
      {loaded.loading ? <TableSkeleton rows={3} cols={4} /> : (
        <div className="space-y-2">
          {lines.length === 0 && <p className="text-sm text-muted">No special rates. Everyone pays the default rate above.</p>}
          {lines.length > 0 && (
            <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr_auto] gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted" aria-hidden="true">
              <span>Member type</span><span>Member rate</span><span>Guest rate</span><span>Family rate</span><span className="w-10" />
            </div>
          )}
          {lines.map((l, i) => (
            <div key={i}>
              <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr_auto] items-center gap-2">
                <select aria-label={`Member type ${i + 1}`} className={`input ${errors[`l${i}`] ? 'input-error' : ''}`} value={l.memberTypeId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, memberTypeId: e.target.value } : x)))}>
                  <option value="">Member type</option>{memberTypes.map((t) => <option key={t.memberId} value={t.memberId}>{t.memberDescription}</option>)}
                </select>
                {(['standardRate', 'grate', 'familyRate'] as const).map((k) => (
                  <input key={k} type="number" aria-label={`${k === 'standardRate' ? 'Member rate' : k === 'grate' ? 'Guest rate' : 'Family rate'} ${i + 1}`} placeholder={k === 'standardRate' ? 'Member' : k === 'grate' ? 'Guest' : 'Family'} className="input" value={l[k]} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
                ))}
                <button aria-label={`Remove rate ${i + 1}`} className="btn btn-secondary h-10 px-2 text-crimson" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
              </div>
              {errors[`l${i}`] && <p role="alert" className="mt-1 text-xs font-medium text-crimson">{errors[`l${i}`]}</p>}
            </div>
          ))}
          <button className="btn btn-secondary h-9" onClick={() => setLines([...lines, emptyLine()])}><Plus className="h-4 w-4" /> Add a member type rate</button>
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={busy || loaded.loading}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
    </Modal>
  );
}

export default function FacilityRatesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [dlg, setDlg] = useState<{ kind: 'add' } | { kind: 'edit' | 'delete'; row: any } | null>(null);
  const [busy, setBusy] = useState(false);
  const data = useAsync(async () => {
    const [m, f, t] = await Promise.all([call('/api/FacilityDetails/get-all-facility-details'), call('/api/Facilities/get-all-facilities').catch(() => ({ data: [] })), call('/api/MemberTypes/get-all-member-types').catch(() => ({ data: [] }))]);
    return { masters: (m.data ?? []) as any[], facilities: (f.data ?? []) as any[], memberTypes: (t.data ?? []) as any[] };
  });
  const rows = useMemo(() => (data.data?.masters ?? []).filter((r) => `${r.facilityName} ${r.facilityDescription ?? ''} ${r.facilityCode}`.toLowerCase().includes(q.toLowerCase())), [data.data, q]);
  const R = 'FACILITY_DETAILS';

  return (
    <>
      <PageHeader title="Facility rates" sub="The price of each facility, with different rates for each type of member." action={can(R, 'create') && <button className="btn btn-primary" onClick={() => setDlg({ kind: 'add' })}><Plus className="h-4 w-4" /> Add facility rate</button>} />
      <input aria-label="Search facility rates" placeholder="Search" className="input mb-4 max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} />
      {data.loading ? <TableSkeleton cols={5} rows={8} /> : data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : rows.length === 0 ? <EmptyState title={q ? 'Nothing matches your search' : 'No facility rates yet'} hint={q ? undefined : 'Add a facility rate to start billing it.'} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-line bg-paper"><tr><th className="th">Code</th><th className="th">Facility</th><th className="th">Rate name</th><th className="th text-right">Default rate</th><th className="th">Active</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="td font-mono text-xs">{r.facilityCode}</td><td className="td font-medium">{r.facilityName}</td><td className="td">{r.facilityDescription || '-'}</td>
                  <td className="td text-right">{r.facilityRate ?? '-'}</td><td className="td">{r.isActive ? <span className="font-medium text-ok">Yes</span> : <span className="text-muted">No</span>}</td>
                  <td className="td"><div className="flex justify-end gap-1">
                    {can(R, 'edit') && <button aria-label={`Edit ${r.facilityCode}`} className="btn btn-secondary h-8 px-2" onClick={() => setDlg({ kind: 'edit', row: r })}><Pencil className="h-4 w-4" /></button>}
                    {can(R, 'delete') && <button aria-label={`Delete ${r.facilityCode}`} className="btn btn-secondary h-8 px-2 text-crimson" onClick={() => setDlg({ kind: 'delete', row: r })}><Trash2 className="h-4 w-4" /></button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(dlg?.kind === 'add' || dlg?.kind === 'edit') && <RateDialog master={dlg.kind === 'edit' ? dlg.row : null} facilities={data.data?.facilities ?? []} memberTypes={data.data?.memberTypes ?? []} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); data.reload(); }} />}
      {dlg?.kind === 'delete' && (
        <ConfirmDialog title="Delete facility rate?" confirmLabel="Delete" busy={busy} message={<>Remove <b>{dlg.row.facilityName}</b> ({dlg.row.facilityCode}) from the list? Old bills that used it are not changed.</>} onCancel={() => setDlg(null)}
          onConfirm={async () => { setBusy(true); try { await call(`/api/FacilityDetails/delete/${dlg.row.facilityCode}`, { method: 'DELETE' }); toast('ok', 'Facility rate deleted.'); data.reload(); } catch (e: any) { toast('err', e.message); } finally { setBusy(false); setDlg(null); } }} />
      )}
    </>
  );
}
