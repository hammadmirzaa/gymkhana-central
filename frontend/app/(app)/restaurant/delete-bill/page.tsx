'use client';
import { useState } from 'react';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ConfirmDialog, Field, PageHeader, useToast } from '@/components/ui';
import { RestaurantBillFinder, billNo } from '@/components/RestaurantBill';

export default function DeleteRestaurantBillPage() {
  const toast = useToast();
  const { user } = useAuth() as any;
  const [resId, setResId] = useState(''), [bill, setBill] = useState(''), [remarks, setRemarks] = useState('');
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const go = () => { setErr(''); if (!resId || !bill.trim()) { setErr('Choose the restaurant and enter the bill number.'); return; } if (remarks.trim().length < 3) { setErr('Please give the reason for deleting this bill.'); return; } setAsk(true); };
  const del = async () => {
    setBusy(true);
    try { const j = await call<any>('/api/FinalBill/DeleteBill', { method: 'POST', body: { billId: billNo(bill), resId: Number(resId), remarks, deletedBy: user?.userName ?? '' } }); toast('ok', `Bill ${j.data?.billId} deleted. A copy is kept in the deleted-bills history.`); setAsk(false); setBill(''); setRemarks(''); }
    catch (e: any) { setAsk(false); setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Delete a restaurant bill" sub="The bill is cleared to zero and closed, its items and kitchen orders are removed, and a copy goes to the deleted-bills history." />
      <RestaurantBillFinder resId={resId} setResId={setResId} bill={bill} setBill={setBill}>
        <div className="sm:col-span-2"><Field label="Reason" htmlFor="db-reason"><textarea id="db-reason" className="input h-24 py-2" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><button className="btn btn-danger" onClick={go}>Delete bill</button></div>
      </RestaurantBillFinder>
      {err && <p role="alert" className="max-w-3xl rounded-md bg-crimson-soft px-3 py-2 text-sm text-crimson">{err}</p>}
      {ask && <ConfirmDialog title="Delete this bill?" message={<>Delete bill <b>{billNo(bill)}</b>? Its items and kitchen orders will be removed.</>} confirmLabel="Delete bill" busy={busy} onConfirm={del} onCancel={() => setAsk(false)} />}
    </>
  );
}
