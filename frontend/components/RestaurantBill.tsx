'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Field } from '@/components/ui';

/** Restaurants the club runs (same list the apps use). */
export function useRestaurants() {
  const [list, setList] = useState<{ resId: number; name: string }[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { api<any>('/api/FoodOrdering/GetRestaurantList').then((j) => setList(j.restaurantList ?? [])).catch((e) => setError(e.message)); }, []);
  return { list, error };
}

/** The old screens padded the bill number to six digits. */
export const billNo = (v: string) => v.trim().padStart(6, '0');

export function RestaurantBillFinder({ resId, setResId, bill, setBill, children }: { resId: string; setResId: (v: string) => void; bill: string; setBill: (v: string) => void; children?: React.ReactNode }) {
  const { list, error } = useRestaurants();
  return (
    <div className="card mb-5 grid max-w-3xl gap-4 p-5 sm:grid-cols-2">
      <Field label="Restaurant" htmlFor="rb-res" error={error}>
        <select id="rb-res" className="input" value={resId} onChange={(e) => setResId(e.target.value)}><option value="">Choose a restaurant</option>{list.map((r) => <option key={r.resId} value={r.resId}>{r.name}</option>)}</select>
      </Field>
      <Field label="Bill number" htmlFor="rb-bill" hint="For example 004512"><input id="rb-bill" className="input" value={bill} onChange={(e) => setBill(e.target.value)} placeholder="Enter the bill number" /></Field>
      {children}
    </div>
  );
}
