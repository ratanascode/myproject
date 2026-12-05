'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cache, db } from './db';
import { useApp } from './store';
import { visibleCustomers, visibleSales, brandVisible } from './utils';
import type { Collection, Customer, Order, Product, Profile, Quotation, Sale } from './types';

type Need = 'customers' | 'sales' | 'products' | 'profiles' | 'quotations' | 'orders' | 'collections';
type State = { loading: boolean; customers: Customer[]; sales: Sale[]; products: Product[]; profiles: Profile[]; quotations: Quotation[]; orders: Order[]; collections: Collection[] };

/** Data younger than this is shown without asking the server again; older data is shown at once and refreshed quietly. */
const FRESH_MS = 15_000;

function derive(me: Profile, want: Set<string>): State | null {
  const get = (t: string) => (want.has(t) ? cache.get(t) : []);
  const raw = { customers: get('customers'), sales: get('sales'), products: get('products'), profiles: get('profiles'), quotations: get('quotations'), orders: get('orders'), collections: get('collections') };
  if (Object.values(raw).some((r) => r === null)) return null;
  const customers = raw.customers as Customer[];
  const visC = visibleCustomers(customers, me);
  const ok = new Set(visC.map((c) => c.id));
  const showCost = me.role === 'admin' || me.visibility?.show_cost;
  return {
    loading: false,
    customers: visC,
    sales: visibleSales(raw.sales as Sale[], customers, me).map((s) => (showCost ? s : { ...s, cost: null })),
    products: (raw.products as Product[]).filter((p) => brandVisible(p.brand, me)).map((p) => (showCost ? p : { ...p, cost: null })),
    profiles: raw.profiles as Profile[],
    quotations: (raw.quotations as Quotation[]).filter((q) => !q.customer_id || ok.has(q.customer_id)),
    orders: (raw.orders as Order[]).filter((o) => ok.has(o.customer_id)),
    collections: (raw.collections as Collection[]).filter((c) => brandVisible(c.brand, me)),
  };
}

const EMPTY: State = { loading: true, customers: [], sales: [], products: [], profiles: [], quotations: [], orders: [], collections: [] };

/** Loads tables (shared across pages) and applies the current user's visibility rules. */
export function useData(need: Need[]) {
  const { me } = useApp();
  const key = need.join(',');
  const want = useMemo(() => {
    const w = new Set<string>(need);
    if (w.has('sales') || w.has('quotations') || w.has('orders')) w.add('customers');
    return w;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const [state, setState] = useState<State>(() => (me && derive(me, want)) || EMPTY);

  const recompute = useCallback(() => { if (me) { const d = derive(me, want); if (d) setState(d); } }, [me, want]);

  const fetchAll = useCallback(async (maxAge: number) => {
    await Promise.all(Array.from(want).map((t) => db.all(t, maxAge).catch(() => { cache.fill(t, []); return []; })));
    recompute();
  }, [want, recompute]);

  useEffect(() => {
    if (!me) return;
    recompute();
    // show what we have, then refresh anything older than FRESH_MS
    fetchAll(FRESH_MS);
    const off = cache.subscribe((t) => { if (want.has(t)) { if (cache.get(t) === null) db.all(t).catch(() => {}); else recompute(); } });
    return off;
  }, [me, want, recompute, fetchAll]);

  /** Refresh from the server in the background; the page keeps showing its data meanwhile. */
  const reload = useCallback(() => fetchAll(0), [fetchAll]);
  return { ...state, reload };
}
