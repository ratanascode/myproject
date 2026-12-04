'use client';
import { db } from './db';
import { addDays, daysBetween, today } from './utils';
import type { Customer, Order, Profile, Quotation, Sale, Task } from './types';
import { toast } from '@/components/Toast';

/** "When this happens → add a follow-up" rules. They run quietly once a day when someone opens the app. */
export type RuleId = 'quote_sent' | 'quote_expiring' | 'invoice_late' | 'delivery_late' | 'inactive';
export interface Rule { id: RuleId; on: boolean; days: number }
export const RULE_INFO: Record<RuleId, { when: (d: number) => string; then: string }> = {
  quote_sent: { when: (d) => `A quotation was sent ${d} day${d === 1 ? '' : 's'} ago and the customer hasn't decided`, then: 'Follow-up for the sales person' },
  quote_expiring: { when: (d) => `A quotation expires within ${d} day${d === 1 ? '' : 's'}`, then: 'Reminder to call before it expires' },
  invoice_late: { when: (d) => `An order is unpaid ${d} day${d === 1 ? '' : 's'} after the payment due date`, then: 'Task to collect the payment' },
  delivery_late: { when: (d) => `A delivery is ${d} day${d === 1 ? '' : 's'} late`, then: 'Task to check the delivery' },
  inactive: { when: (d) => `A regular customer hasn't ordered for ${d} days`, then: '“Win back” task (up to 10 a day)' },
};
export const DEFAULT_RULES: Rule[] = [
  { id: 'quote_sent', on: true, days: 3 },
  { id: 'quote_expiring', on: true, days: 2 },
  { id: 'invoice_late', on: true, days: 7 },
  { id: 'delivery_late', on: true, days: 1 },
  { id: 'inactive', on: false, days: 60 },
];
export const rulesOf = (settings: any): Rule[] => DEFAULT_RULES.map((d) => ({ ...d, ...((settings?.rules || []) as Rule[]).find((r) => r.id === d.id) }));

type Planned = Omit<Task, 'id'> & { rule: RuleId };

export async function planRules(me: Profile, settings: any): Promise<Planned[]> {
  const rules = rulesOf(settings).filter((r) => r.on);
  if (!rules.length) return [];
  const td = today();
  const need = new Set(['tasks', 'customers', ...(rules.some((r) => r.id.startsWith('quote')) ? ['quotations'] : []), ...(rules.some((r) => /late/.test(r.id)) ? ['orders'] : []), ...(rules.some((r) => r.id === 'inactive') ? ['sales'] : [])]);
  const get = async <T,>(t: string) => (need.has(t) ? db.all<T>(t, 60_000).catch(() => [] as T[]) : ([] as T[]));
  const [tasks, customers, quotations, orders, sales] = await Promise.all([get<Task>('tasks'), get<Customer>('customers'), get<Quotation>('quotations'), get<Order>('orders'), get<Sale>('sales')]);
  const mine = (pid?: string | null) => me.role === 'admin' || pid === me.id;
  const known = new Set(customers.map((c) => c.id));
  const out: Planned[] = [];
  const add = (rule: RuleId, customer_id: string | null | undefined, title: string, who?: string | null) => {
    if (!customer_id || !known.has(customer_id)) return;
    out.push({ rule, customer_id, title, due: td, done: false, assigned_to: who || null });
  };
  for (const r of rules) {
    if (r.id === 'quote_sent') quotations.forEach((q) => q.status === 'sent' && mine(q.sales_person || q.created_by) && ((q.updated_at || q.date).slice(0, 10) <= addDays(td, -r.days)) && add(r.id, q.customer_id, `⚡ Follow up quotation ${q.number}`, q.sales_person || q.created_by));
    if (r.id === 'quote_expiring') quotations.forEach((q) => ['draft', 'sent'].includes(q.status) && q.valid_until && q.valid_until >= td && q.valid_until <= addDays(td, r.days) && mine(q.sales_person || q.created_by) && add(r.id, q.customer_id, `⚡ Quotation ${q.number} expires ${q.valid_until}`, q.sales_person || q.created_by));
    if (r.id === 'invoice_late') orders.forEach((o) => o.delivery_status !== 'cancelled' && o.total - (o.paid_amount || 0) > 0.009 && o.payment_due && o.payment_due <= addDays(td, -r.days) && mine(o.sales_person) && add(r.id, o.customer_id, `⚡ Collect payment for ${o.number}`, o.sales_person));
    if (r.id === 'delivery_late') orders.forEach((o) => ['pending', 'in_transit'].includes(o.delivery_status) && o.delivery_due && o.delivery_due <= addDays(td, -r.days) && mine(o.sales_person) && add(r.id, o.customer_id, `⚡ Late delivery ${o.number}`, o.sales_person));
    if (r.id === 'inactive') {
      const last = new Map<string, { d: string; v: number }>();
      sales.forEach((s) => { const x = last.get(s.customer_id) || { d: '', v: 0 }; if (s.date > x.d) x.d = s.date; if (s.date > addDays(td, -365)) x.v += s.amount; last.set(s.customer_id, x); });
      customers.filter((c) => mine(c.assigned_to)).map((c) => ({ c, x: last.get(c.id) }))
        .filter(({ x }) => x && x.d && daysBetween(x.d, td) >= r.days && daysBetween(x.d, td) <= 365)
        .sort((a, b) => b.x!.v - a.x!.v)
        .forEach(({ c }) => add(r.id, c.id, `⚡ Win back ${c.name}`, c.assigned_to));
    }
  }
  // skip anything that already has a task (inactive: one per period)
  const window = rulesOf(settings).find((r) => r.id === 'inactive')!.days;
  const have = tasks.filter((t) => t.title.startsWith('⚡'));
  const fresh = out.filter((p) => !have.some((t) => t.customer_id === p.customer_id && t.title === p.title && (p.rule !== 'inactive' || (t.created_at || '') >= addDays(td, -window))));
  const inactive = fresh.filter((p) => p.rule === 'inactive').slice(0, 10);
  return [...fresh.filter((p) => p.rule !== 'inactive'), ...inactive];
}

let running = false;
export async function runRules(me: Profile, settings: any, force = false) {
  if (running) return 0;
  const key = `rules:${me.id}:${today()}`;
  try { if (!force && localStorage.getItem(key)) return 0; localStorage.setItem(key, '1'); } catch {}
  running = true;
  try {
    const plan = await planRules(me, settings);
    if (!plan.length) return 0;
    // check again right before adding, in case a teammate's app just did the same
    const latest = await db.list<Task>('tasks').catch(() => [] as Task[]);
    const todo = plan.filter((p) => !latest.some((t) => t.customer_id === p.customer_id && t.title === p.title && (p.rule !== 'inactive' || (t.created_at || '') >= addDays(today(), -60))));
    if (!todo.length) return 0;
    await db.insert('tasks', todo.map(({ rule, ...t }) => t));
    await db.all('tasks', 0).catch(() => {});
    toast(`⚡ ${todo.length} follow-up${todo.length === 1 ? '' : 's'} added by your automatic rules`, 'ok', { life: 6000 });
    return todo.length;
  } finally { running = false; }
}
