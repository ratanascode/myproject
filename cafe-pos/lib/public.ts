'use client';
import { DEMO_SHOP, demoRead, demoWrite, supabase, uid } from './db';
import { dayOf, pad, r2 } from './utils';

/** Public pages (customer Mini App, staff check-in) work without logging in. */
const local = (shopId: string) => shopId === DEMO_SHOP || !supabase;

export async function getMenu(shopId: string) {
  if (local(shopId)) {
    const s = demoRead();
    if (!s) throw new Error('Open the live demo once in this browser first.');
    const v = (k: string) => Object.values(s.records[k] || {}) as any[];
    return { shop: { name: s.shop.name, settings: s.shop.settings }, categories: v('categories'), items: v('items').filter((i) => i.available !== false), tables: v('tables') };
  }
  const { data, error } = await supabase!.rpc('public_menu', { s: shopId });
  if (error) throw error;
  if (!data?.shop) throw new Error('Shop not found');
  return data;
}

export async function placeOrder(shopId: string, payload: { lines: { item_id: string; qty: number; note?: string }[]; table_id?: string | null; customer_name?: string; note?: string }) {
  if (local(shopId)) {
    const s = demoRead()!;
    const items = s.records.items || {};
    const lines = payload.lines.filter((l) => items[l.item_id]).map((l) => ({ item_id: l.item_id, name: items[l.item_id].name, name_km: items[l.item_id].name_km, price: items[l.item_id].price, qty: l.qty, note: l.note }));
    const sub = r2(lines.reduce((x, l) => x + l.price * l.qty, 0));
    const d = new Date();
    const o = { id: uid(), no: 'M' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()), created_at: d.toISOString(), status: 'new', source: 'mini', type: payload.table_id ? 'dine' : 'take', table_id: payload.table_id || null, customer_name: payload.customer_name, customer_note: payload.note, lines, subtotal: sub, discount_amt: 0, total: sub };
    (s.records.orders ||= {})[o.id] = o;
    demoWrite(s);
    return { id: o.id, no: o.no, total: sub };
  }
  const { data, error } = await supabase!.rpc('place_order', { s: shopId, payload });
  if (error) throw error;
  return data as { id: string; no: string; total: number };
}

export async function orderStatus(shopId: string, id: string): Promise<string | null> {
  if (local(shopId)) return demoRead()?.records.orders?.[id]?.status || null;
  const { data } = await supabase!.rpc('order_status', { s: shopId, oid: id });
  return data;
}

export async function checkin(shopId: string, pin: string): Promise<{ name: string; action: 'in' | 'out'; at: string }> {
  if (local(shopId)) {
    const s = demoRead();
    if (!s) throw new Error('Open the live demo once in this browser first.');
    const st: any = Object.values(s.records.staff || {}).find((x: any) => x.pin === pin && x.active !== false);
    if (!st) throw new Error('Wrong PIN');
    const now = new Date().toISOString(), d = dayOf(now);
    const open: any = Object.values(s.records.attendance || {}).find((a: any) => a.staff_id === st.id && a.date === d && !a.out);
    if (open) { open.out = now; demoWrite(s); return { name: st.name, action: 'out', at: now }; }
    const a = { id: uid(), staff_id: st.id, staff_name: st.name, date: d, in: now };
    (s.records.attendance ||= {})[a.id] = a;
    demoWrite(s);
    return { name: st.name, action: 'in', at: now };
  }
  const { data, error } = await supabase!.rpc('staff_checkin', { s: shopId, pin });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(data.error);
  return data;
}
