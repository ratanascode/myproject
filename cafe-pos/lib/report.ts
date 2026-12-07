import { dayOf, minutesOf, r2, sum } from './utils';
import type { Attendance, Expense, Item, Order, Staff } from './types';

export const paidOn = (orders: Order[], from: string, to: string) =>
  orders.filter((o) => o.status === 'paid' && (o.paid_at || o.created_at) && dayOf(o.paid_at || o.created_at) >= from && dayOf(o.paid_at || o.created_at) <= to);
export const expensesIn = (ex: Expense[], from: string, to: string) => ex.filter((e) => e.date >= from && e.date <= to);

/** Cost of goods from the cost set on each menu item. */
export function cogs(orders: Order[], items: Item[]) {
  const c = new Map(items.map((i) => [i.id, i.cost || 0]));
  return r2(sum(orders, (o) => sum(o.lines, (l) => (c.get(l.item_id) || 0) * l.qty)));
}

export function group<T>(rows: T[], key: (x: T) => string, val: (x: T) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) || 0) + val(r));
  return m;
}

export function bestSellers(orders: Order[], top = 5) {
  const m = new Map<string, { item_id: string; name: string; name_km?: string; qty: number; sales: number }>();
  for (const o of orders) for (const l of o.lines) {
    const x = m.get(l.item_id) || { item_id: l.item_id, name: l.name, name_km: l.name_km, qty: 0, sales: 0 };
    x.qty += l.qty; x.sales = r2(x.sales + l.price * l.qty);
    m.set(l.item_id, x);
  }
  return Array.from(m.values()).sort((a, b) => b.qty - a.qty).slice(0, top);
}

/** Lateness and overtime against the staff member's shift. */
export function attendanceInfo(a: Attendance, s: Staff | undefined, graceMin = 5) {
  const inD = new Date(a.in);
  const inM = inD.getHours() * 60 + inD.getMinutes();
  const outD = a.out ? new Date(a.out) : null;
  const outM = outD ? outD.getHours() * 60 + outD.getMinutes() : null;
  const st = minutesOf(s?.shift_start), en = minutesOf(s?.shift_end);
  const late = st != null ? Math.max(0, inM - st - graceMin) : 0;
  const lateMin = late > 0 ? inM - st! : 0;
  const overtime = en != null && outM != null ? Math.max(0, outM - en) : 0;
  const hours = outD ? (outD.getTime() - inD.getTime()) / 3600000 : 0;
  return { lateMin, overtime, hours: r2(hours) };
}
export const EXPENSE_CATS = ['Ingredients', 'Supplies', 'Ice', 'Rent', 'Utilities', 'Salary', 'Repairs', 'Marketing', 'Other'];
