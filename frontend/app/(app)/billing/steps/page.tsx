'use client';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { api, call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { MONTHS, rs, today } from '@/lib/members';
import { ConfirmDialog, EmptyState, ErrorState, Field, PageHeader, Skeleton, useAsync, useToast } from '@/components/ui';

/** The month-end checklist around the bills: payment differences, restaurant credit bills, late fines - and which steps are done. */
export default function StepsPage() {
  const { can, user } = useAuth();
  const toast = useToast();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1), [year, setYear] = useState(now.getFullYear());
  const [from, setFrom] = useState(today().slice(0, 8) + '01'), [to, setTo] = useState(today()), [invDate, setInvDate] = useState(today());
  const [diff, setDiff] = useState<any | null>(null), [food, setFood] = useState<any | null>(null), [fine, setFine] = useState<any | null>(null);
  const [busy, setBusy] = useState<string>(''); const [err, setErr] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<null | 'diff' | 'food' | 'fine'>(null);
  const status = useAsync(async () => ((await api<any>(`/api/BillProcess/monthly-status?month=${month}&year=${year}`)).data ?? []) as any[], [month, year]);
  const body = { billingMonth: month, billingYear: year, paymentFromDate: from, paymentToDate: to, invoiceDate: invDate, createdBy: user?.userId ?? 0 };
  const run = async (key: string, fn: () => Promise<void>) => { setBusy(key); setErr((e) => ({ ...e, [key]: '' })); try { await fn(); } catch (e: any) { setErr((x) => ({ ...x, [key]: e.message })); } finally { setBusy(''); } };
  const mark = async (s: any, done: boolean) => { try { await call('/api/BillProcess/mark-step', { method: 'POST', body: { settingId: s.settingId, billingMonth: month, billingYear: year, isDone: done, doneBy: user?.userId } }); status.reload(); } catch (e: any) { toast('err', e.message); } };
  const Msg = ({ k }: { k: string }) => (err[k] ? <p role="alert" className="mt-2 rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{err[k]}</p> : null);
  const done = async () => {
    const k = confirm!; setConfirm(null);
    await run(k, async () => {
      if (k === 'diff') { const j = await call<any>('/api/FinalBill/payment-difference/correction', { method: 'POST', body }); toast('ok', String(j.data)); setDiff(null); }
      if (k === 'food') { const j = await call<any>('/api/FinalBill/save-food-bills', { method: 'POST', body }); toast('ok', j.responseMessage); setFood(null); }
      if (k === 'fine') { const j = await call<any>('/api/FinalBill/apply-fine', { method: 'POST', body }); toast('ok', j.responseMessage); setFine(null); }
    });
  };
  const table = (rows: any[], cols: [string, (r: any) => React.ReactNode, boolean?][]) => rows.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing found for this month.</p> : (
    <div className="card mt-3 max-h-64 overflow-auto"><table className="w-full"><thead className="sticky top-0 bg-white"><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">{cols.map(([h, , right]) => <th key={h} className={`px-3 py-2 ${right ? 'text-right' : ''}`}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0 text-sm">{cols.map(([h, f, right]) => <td key={h} className={`px-3 py-2 ${right ? 'text-right tabular-nums' : ''}`}>{f(r)}</td>)}</tr>)}</tbody></table></div>);
  return (
    <>
      <PageHeader title="Month-end steps" sub="The checks around the monthly bills, in the order they are usually done." />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Field label="Month" htmlFor="s-m"><select id="s-m" className="input w-44" value={month} onChange={(e) => { setMonth(Number(e.target.value)); setDiff(null); setFood(null); setFine(null); }}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>
        <Field label="Year" htmlFor="s-y"><input id="s-y" type="number" className="input w-28" value={year} onChange={(e) => { setYear(Number(e.target.value)); setDiff(null); setFood(null); setFine(null); }} /></Field>
      </div>
      <section className="card mb-5 p-5"><h2 className="mb-3 font-display text-lg font-semibold">Progress for {MONTHS[month - 1]} {year}</h2>
        {status.loading ? <Skeleton className="h-16 w-full" /> : status.error ? <ErrorState message={status.error} onRetry={status.reload} /> : (status.data ?? []).length === 0 ? <p className="text-sm text-muted">No steps are set up.</p> : (
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(status.data ?? []).map((s) => <li key={s.settingId} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2 text-sm"><span className="flex items-center gap-2"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${s.isDone ? 'bg-ok text-white' : 'bg-paper text-muted'}`}>{s.isDone ? <Check className="h-3.5 w-3.5" aria-label="done" /> : s.stepOrder}</span>{s.stepName}</span>{can('FINAL_BILL', 'edit') && <button className="text-crimson hover:underline" onClick={() => mark(s, !s.isDone)} aria-label={`${s.isDone ? 'Mark pending' : 'Mark done'}: ${s.stepName}`}>{s.isDone ? 'Undo' : 'Mark done'}</button>}</li>)}</ol>)}
      </section>
      <div className="grid gap-5 lg:grid-cols-1">
        <section className="card p-5"><h2 className="font-display text-lg font-semibold">1. Payment differences</h2><p className="text-sm text-muted">Bills whose recorded payment differs from the payments actually received.</p>
          <div className="mt-3 flex gap-2"><button className="btn btn-secondary" disabled={busy === 'diff'} onClick={() => run('diff', async () => setDiff((await call<any>('/api/FinalBill/payment-difference', { method: 'POST', body })).data))}>Check</button>{diff && diff.length > 0 && can('FINAL_BILL', 'edit') && <button className="btn btn-primary" onClick={() => setConfirm('diff')}>Correct {diff.length} bill(s)</button>}</div><Msg k="diff" />
          {diff && table(diff, [['Bill', (r) => r.billId], ['Member', (r) => <span className="font-mono text-xs">{r.memberId}</span>], ['Recorded', (r) => rs(r.bPayment), true], ['Actual', (r) => rs(r.actualPayment), true], ['Difference', (r) => rs(r.diff), true]])}</section>
        <section className="card p-5"><h2 className="font-display text-lg font-semibold">2. Restaurant credit bills</h2><p className="text-sm text-muted">What members ate on credit this month; saved as their food amount on the bill. Members already saved are skipped.</p>
          <div className="mt-3 flex gap-2"><button className="btn btn-secondary" disabled={busy === 'food'} onClick={() => run('food', async () => setFood((await call<any>('/api/FinalBill/food-bill-credit', { method: 'POST', body })).data))}>Check</button>{food && food.length > 0 && can('FINAL_BILL', 'create') && <button className="btn btn-primary" onClick={() => setConfirm('food')}>Save food bills</button>}</div><Msg k="food" />
          {food && table(food, [['Member', (r) => <><b>{r.memberName}</b> <span className="font-mono text-xs text-muted">{r.memberId}</span></>], ['Food', (r) => rs(r.amount), true], ['Service', (r) => rs(r.service), true], ['GST', (r) => rs(r.gst), true]])}</section>
        <section className="card p-5"><h2 className="font-display text-lg font-semibold">3. Late payment fines</h2><p className="text-sm text-muted">A fine on members who paid late or not at all. It becomes an invoice on their account.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3"><Field label="Payments from" htmlFor="f-from"><input id="f-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="Payments to" htmlFor="f-to"><input id="f-to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field><Field label="Fine invoice date" htmlFor="f-inv"><input id="f-inv" type="date" className="input" value={invDate} onChange={(e) => setInvDate(e.target.value)} /></Field></div>
          <div className="mt-3 flex gap-2"><button className="btn btn-secondary" disabled={busy === 'fine'} onClick={() => run('fine', async () => setFine((await call<any>('/api/FinalBill/fine-preview', { method: 'POST', body })).data))}>Preview fines</button>{fine && fine.length > 0 && can('FINAL_BILL', 'create') && <button className="btn btn-primary" onClick={() => setConfirm('fine')}>Apply {fine.length} fine(s)</button>}</div><Msg k="fine" />
          {fine && table(fine, [['Member', (r) => <span className="font-mono text-xs">{r.memberId}</span>], ['Reason', (r) => r.fineType], ['Bill', (r) => rs(r.totalBill), true], ['Fine', (r) => rs(r.fineAmount), true]])}</section>
      </div>
      {!status.loading && !can('FINAL_BILL', 'view') && <EmptyState title="No access" />}
      {confirm && <ConfirmDialog title={confirm === 'diff' ? 'Correct the payments?' : confirm === 'food' ? 'Save the food bills?' : 'Apply the fines?'} message={confirm === 'diff' ? `The recorded payment of ${diff?.length} bill(s) is replaced by the payments actually received.` : confirm === 'food' ? `${food?.length} member(s) get their restaurant credit as the food amount for ${MONTHS[month - 1]} ${year}.` : `${fine?.length} fine invoice(s) are added to the members' accounts. This cannot be undone from here (delete each in Invoices).`} confirmLabel="Yes, do it" onConfirm={done} onCancel={() => setConfirm(null)} />}
    </>
  );
}
