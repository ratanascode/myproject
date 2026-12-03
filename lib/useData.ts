'use client';
import { useCallback, useEffect, useState } from 'react';
import { db } from './db';
import { useApp } from './store';
import { visibleCustomers, visibleSales, brandVisible } from './utils';
import type { Customer, Order, Product, Profile, Quotation, Sale } from './types';

type Need = 'customers' | 'sales' | 'products' | 'profiles' | 'quotations' | 'orders';

/** Loads tables and applies the current user's visibility rules. */
export function useData(need: Need[]) {
  const { me } = useApp();
  const [state, setState] = useState<{
    loading: boolean; customers: Customer[]; sales: Sale[]; products: Product[]; profiles: Profile[]; quotations: Quotation[]; orders: Order[];
  }>({ loading: true, customers: [], sales: [], products: [], profiles: [], quotations: [], orders: [] });
  const key = need.join(',');

  const load = useCallback(async () => {
    if (!me) return;
    const want = new Set(need);
    if (want.has('sales') || want.has('quotations') || want.has('orders')) want.add('customers');
    const [customers, sales, products, profiles, quotations, orders] = await Promise.all([
      want.has('customers') ? db.list<Customer>('customers') : [],
      want.has('sales') ? db.list<Sale>('sales') : [],
      want.has('products') ? db.list<Product>('products') : [],
      want.has('profiles') ? db.list<Profile>('profiles') : [],
      want.has('quotations') ? db.list<Quotation>('quotations') : [],
      want.has('orders') ? db.list<Order>('orders') : [],
    ]);
    const visC = visibleCustomers(customers, me);
    const ok = new Set(visC.map((c) => c.id));
    const showCost = me.role === 'admin' || me.visibility?.show_cost;
    setState({
      loading: false,
      customers: visC,
      sales: visibleSales(sales, customers, me).map((s) => (showCost ? s : { ...s, cost: null })),
      products: products.filter((p) => brandVisible(p.brand, me)).map((p) => (showCost ? p : { ...p, cost: null })),
      profiles,
      quotations: quotations.filter((q) => !q.customer_id || ok.has(q.customer_id)),
      orders: orders.filter((o) => ok.has(o.customer_id)),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id, key]);

  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}
