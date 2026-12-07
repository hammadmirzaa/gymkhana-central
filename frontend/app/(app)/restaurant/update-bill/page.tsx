'use client';
import { useState } from 'react';
import { api, call } from '@/lib/api';
import { PageHeader, Field, useToast } from '@/components/ui';
import { RestaurantBillFinder, billNo } from '@/components/RestaurantBill';
import { rs } from '@/lib/members';

const TYPES = ['Credit', 'Credit Card', 'Cash'];

export default function UpdateBillPage() {
  const toast = useToast();
  const [resId, setResId] = useState(''), [bill, setBill] = useState('');
  const [found, setFound] = useState<any | null>(null);
  const [type, setType] = useState(''), [member, setMember] = useState(''), [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const find = async () => {
    setErr(''); setFound(null);
    if (!resId || !bill.trim()) { setErr('Choose the restaurant and enter the bill number.'); return; }
    setBusy(true);
    try {
      const j = await api<any>(`/api/TabBilling/get-bill-main?billId=${encodeURIComponent(billNo(bill))}&resId=${resId}`);
      if (j.responseCode !== 200) { setErr(j.responseMessage ?? 'Bill not found.'); return; }
      const b = j.data; setFound(b); setMember(b.customerId ?? ''); setRemarks(b.remarks ?? '');
      setType(TYPES.find((t) => t.toUpperCase() === String(b.rtype ?? '').trim().toUpperCase()) ?? '');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true); setErr('');
    try { const j = await call<any>('/api/TabBilling/UpdateBill', { method: 'POST', body: { billId: billNo(bill), resId: Number(resId), rtype: type, customerId: member, remarks } }); toast('ok', j.responseMessage ?? 'Bill updated.'); setFound(null); setBill(''); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Update a restaurant bill" sub="Change how a bill is paid (credit, card or cash) or move it to another member." />
      <RestaurantBillFinder resId={resId} setResId={setResId} bill={bill} setBill={setBill}>
        <div className="sm:col-span-2"><button className="btn btn-secondary" onClick={find} disabled={busy}>{busy && !found ? 'Searching…' : 'Get bill details'}</button></div>
      </RestaurantBillFinder>
      {err && <p role="alert" className="mb-4 max-w-3xl rounded-md bg-crimson-soft px-3 py-2 text-sm text-crimson">{err}</p>}
      {found && (
        <section className="card max-w-3xl p-5">
          <p className="mb-4 text-sm">Bill <b>{found.billId}</b> | table <b>{found.tableNo}</b> | member <b>{found.customerId}</b> | total <b>Rs {rs(found.gtotal)}</b></p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Payment type" htmlFor="ub-type"><select id="ub-type" className="input" value={type} onChange={(e) => setType(e.target.value)}><option value="">Choose</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Member ID" htmlFor="ub-member"><input id="ub-member" className="input" value={member} onChange={(e) => setMember(e.target.value)} /></Field>
            <div className="sm:col-span-2"><Field label="Remarks" htmlFor="ub-remarks"><textarea id="ub-remarks" className="input h-24 py-2" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field></div>
          </div>
          <div className="mt-5 flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => setFound(null)} disabled={busy}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy || !type}>{busy ? 'Saving…' : 'Update bill'}</button></div>
        </section>
      )}
    </>
  );
}
