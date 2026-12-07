'use client';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ConfirmDialog, EmptyState, ErrorState, Field, PageHeader, TableSkeleton, useToast } from '@/components/ui';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { billPeriodSchema } from '@/lib/schemas';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const money = (n: number) => n.toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

interface Preview { memberId: string; memberName: string; totalAmount: string; grandTotalNumeric: number }
interface Flag { billId: number; memberId: string; memberName: string; openingOnBill: number; totalBill: number; expectedOpening: number; difference: number }
type Load<T> = { state: 'idle' } | { state: 'loading' } | { state: 'error'; message: string } | { state: 'done'; data: T; message: string };

const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <section className="card mb-6 p-5">
    <h2 className="mb-4 flex items-center gap-3 font-display text-lg"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-crimson text-sm font-semibold text-white">{n}</span>{title}</h2>
    {children}
  </section>
);

export default function BillingPage() {
  const { can } = useAuth();
  const toast = useToast();
  const now = new Date();
  const [types, setTypes] = useState<string[]>([]);
  const [typesError, setTypesError] = useState('');
  const [preview, setPreview] = useState<Load<Preview[]>>({ state: 'idle' });
  const [check, setCheck] = useState<Load<Flag[]>>({ state: 'idle' });
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState<'fix' | 'generate' | null>(null);
  const [busy, setBusy] = useState(false);
  const [billDate, setBillDate] = useState(iso(now));
  const [dueDate, setDueDate] = useState(iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10)));

  const { register, getValues, watch, trigger, formState: { errors } } = useForm({
    resolver: zodResolver(billPeriodSchema), mode: 'onTouched',
    defaultValues: { billingMonth: now.getMonth() + 1, billingYear: now.getFullYear(), memberType: '' },
  });

  useEffect(() => {
    call('/api/FinalBill/member-types').then((j) => { setTypes(j.data); if (j.data.length === 1) (document.getElementById('mtype') as HTMLSelectElement | null)?.setAttribute('data-single', '1'); }, (e) => setTypesError(e.message));
  }, []);

  const period = () => { const v = getValues(); return { billingMonth: Number(v.billingMonth), billingYear: Number(v.billingYear), memberType: v.memberType }; };
  // watch() keeps the month/year in button labels and confirmations in step with what is selected on screen
  const [wMonth, wYear] = watch(['billingMonth', 'billingYear']);
  const label = () => `${MONTHS[Number(wMonth) - 1] ?? ''} ${wYear}`;

  async function runPreview() {
    if (!(await trigger())) return;
    setPreview({ state: 'loading' });
    try { const j = await call('/api/FinalBill/final-bill', { method: 'POST', body: period() }); setPreview({ state: 'done', data: j.data, message: j.responseMessage }); }
    catch (e: any) { setPreview({ state: 'error', message: e.message }); }
  }
  async function runCheck() {
    if (!(await trigger(['billingMonth', 'billingYear']))) return;
    setCheck({ state: 'loading' }); setPicked(new Set());
    try { const p = period(); const j = await call('/api/FinalBill/opening-balance-check', { method: 'POST', body: { billingMonth: p.billingMonth, billingYear: p.billingYear } }); setCheck({ state: 'done', data: j.data, message: j.responseMessage }); setPicked(new Set(j.data.map((f: Flag) => f.billId))); }
    catch (e: any) { setCheck({ state: 'error', message: e.message }); }
  }
  async function applyFix() {
    if (check.state !== 'done') return;
    setBusy(true);
    try {
      const changes = check.data.filter((f) => picked.has(f.billId)).map((f) => ({ id: f.billId, opening: f.expectedOpening, clossing: f.totalBill - f.openingOnBill + f.expectedOpening }));
      const j = await call('/api/FinalBill/ledger-difference/apply-corrections', { method: 'POST', body: { changes } });
      toast('ok', j.responseMessage); await runCheck();
    } catch (e: any) { toast('err', e.message); } finally { setBusy(false); setConfirm(null); }
  }
  async function generate() {
    setBusy(true);
    try {
      const j = await call('/api/FinalBill/generate-bill', { method: 'POST', body: { ...period(), billDate, dueDate } });
      toast('ok', j.responseMessage); await runPreview();
    } catch (e: any) { toast('err', e.message); } finally { setBusy(false); setConfirm(null); }
  }

  const total = useMemo(() => (preview.state === 'done' ? preview.data.reduce((s, r) => s + r.grandTotalNumeric, 0) : 0), [preview]);
  const flagged = check.state === 'done' ? check.data : [];
  const dateOk = billDate && dueDate && dueDate >= billDate;

  return (
    <>
      <PageHeader title="Monthly bills" sub="Work through the three steps each month. Nothing is saved until step 3." />

      <Step n={1} title="Choose the month and member type">
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Month" htmlFor="bm" error={errors.billingMonth?.message}><select id="bm" className="input" {...register('billingMonth')}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>
          <Field label="Year" htmlFor="by" error={errors.billingYear?.message}><input id="by" type="number" className={`input ${errors.billingYear ? 'input-error' : ''}`} {...register('billingYear')} /></Field>
          <Field label="Member type" htmlFor="mtype" error={errors.memberType?.message}><select id="mtype" className={`input ${errors.memberType ? 'input-error' : ''}`} {...register('memberType')}><option value="">Choose a type</option>{types.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
          <div className="flex items-end"><button className="btn btn-secondary w-full" onClick={runPreview} disabled={preview.state === 'loading'}>Preview bills</button></div>
        </div>
        {typesError && <p role="alert" className="mt-3 text-sm text-crimson">{typesError}</p>}
      </Step>

      <Step n={2} title="Check last month's balances were carried forward">
        <p className="mb-4 text-sm text-muted">Compares every bill&rsquo;s Opening Balance with what the member owed at the end of the previous month. Run this after generating bills; any difference listed here is fixed with one click instead of typing figures row by row.</p>
        <button className="btn btn-secondary mb-4" onClick={runCheck} disabled={check.state === 'loading'}>Check opening balances for {label()}</button>
        {check.state === 'loading' && <TableSkeleton rows={4} cols={5} />}
        {check.state === 'error' && <ErrorState message={check.message} onRetry={runCheck} />}
        {check.state === 'done' && flagged.length === 0 && <p className="flex items-center gap-2 text-sm font-medium text-ok" role="status"><CheckCircle2 className="h-5 w-5" /> {check.message}</p>}
        {flagged.length > 0 && (
          <>
            <p className="mb-3 flex items-center gap-2 text-sm font-medium text-warn" role="status"><AlertTriangle className="h-5 w-5" /> {check.state === 'done' && check.message}</p>
            <div className="card max-h-96 overflow-auto">
              <table className="w-full min-w-[720px]">
                <thead className="sticky top-0 border-b border-line bg-paper"><tr>
                  <th className="th w-10"><input type="checkbox" aria-label="Select all" className="accent-[#A80000]" checked={picked.size === flagged.length} onChange={(e) => setPicked(e.target.checked ? new Set(flagged.map((f) => f.billId)) : new Set())} /></th>
                  <th className="th">Member</th><th className="th text-right">Opening on bill</th><th className="th text-right">Should be</th><th className="th text-right">Difference</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {flagged.map((f) => (
                    <tr key={f.billId}>
                      <td className="td"><input type="checkbox" aria-label={`Select ${f.memberId}`} className="accent-[#A80000]" checked={picked.has(f.billId)} onChange={() => setPicked((s) => { const n = new Set(s); n.has(f.billId) ? n.delete(f.billId) : n.add(f.billId); return n; })} /></td>
                      <td className="td"><span className="font-medium">{f.memberName ?? '-'}</span><span className="ml-2 font-mono text-xs text-muted">{f.memberId}</span></td>
                      <td className="td text-right">{money(f.openingOnBill)}</td><td className="td text-right">{money(f.expectedOpening)}</td>
                      <td className="td text-right font-semibold text-crimson">{money(-f.difference)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {can('FINAL_BILL', 'edit') ? <button className="btn btn-primary mt-4" disabled={!picked.size} onClick={() => setConfirm('fix')}>Correct {picked.size} selected bill(s)</button> : <p className="mt-3 text-sm text-muted">Ask an authorised accounts user to apply the correction.</p>}
          </>
        )}
      </Step>

      <Step n={3} title="Generate the bills">
        {preview.state === 'idle' && <EmptyState title="Preview first" hint="Choose the month and member type in step 1, then press Preview bills to see exactly what will be billed." />}
        {preview.state === 'loading' && <TableSkeleton rows={6} cols={4} />}
        {preview.state === 'error' && <ErrorState message={preview.message} onRetry={runPreview} />}
        {preview.state === 'done' && (preview.data.length === 0 ? <EmptyState title="Nothing to bill" hint={`${preview.message} Bills for ${label()} may already have been generated.`} /> : (
          <>
            <p className="mb-3 text-sm"><b>{preview.data.length}</b> members &middot; total to bill <b>Rs. {money(total)}</b></p>
            <div className="card max-h-96 overflow-auto">
              <table className="w-full min-w-[560px]">
                <thead className="sticky top-0 border-b border-line bg-paper"><tr><th className="th">Member</th><th className="th text-right">Grand total</th></tr></thead>
                <tbody className="divide-y divide-line">{preview.data.map((r) => <tr key={r.memberId}><td className="td"><span className="font-medium">{r.memberName}</span><span className="ml-2 font-mono text-xs text-muted">{r.memberId}</span></td><td className="td text-right">{money(r.grandTotalNumeric)}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <Field label="Bill date" htmlFor="bd"><input id="bd" type="date" className="input" value={billDate} onChange={(e) => setBillDate(e.target.value)} /></Field>
              <Field label="Due date" htmlFor="dd" error={dateOk ? undefined : 'Due date cannot be before the bill date'}><input id="dd" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
              <div className="flex items-end">{can('FINAL_BILL', 'create') ? <button className="btn btn-primary w-full" disabled={!dateOk} onClick={() => setConfirm('generate')}>Generate bills</button> : <p className="text-sm text-muted">You can preview but not generate bills.</p>}</div>
            </div>
          </>
        ))}
      </Step>

      {confirm === 'fix' && <ConfirmDialog title="Correct opening balances?" confirmLabel="Correct bills" busy={busy} message={<>This sets the Opening Balance on <b>{picked.size}</b> bill(s) for {label()} to the member&rsquo;s real balance and adjusts each bill&rsquo;s total by the same amount. The change is written to the audit log.</>} onCancel={() => setConfirm(null)} onConfirm={applyFix} />}
      {confirm === 'generate' && <ConfirmDialog title="Generate bills?" confirmLabel="Generate bills" busy={busy} message={<>This creates and saves a bill for <b>{preview.state === 'done' ? preview.data.length : 0}</b> members for <b>{label()}</b>. Members who already have a bill for this month are skipped.</>} onCancel={() => setConfirm(null)} onConfirm={generate} />}
    </>
  );
}
