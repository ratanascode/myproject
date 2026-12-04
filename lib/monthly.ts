import type { Customer, Order, Profile, Quotation, Sale, Target } from './types';
import { MONTHS } from './utils';

/**
 * The monthly review: what happened in a month, what went well, what to improve and suggested goals for
 * the next month. Worked out with simple, explainable rules from your own data — no AI, no cost.
 */
export const ymAdd = (ym: string, n: number) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const ymLabel = (ym: string) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
const sum = (xs: Sale[]) => xs.reduce((a, s) => a + s.amount, 0);
const round = (v: number, to = 100) => Math.max(to, Math.round(v / to) * to);
const pct = (a: number, b: number) => (b ? (a - b) / Math.abs(b) : null);

export interface Review {
  ym: string; label: string; next: string; nextLabel: string;
  sales: number; prev: number; ly: number; target: number;
  invoices: number; activeCustomers: number; avgInvoice: number;
  trend: { ym: string; label: string; v: number; ly: number }[];
  brands: { name: string; v: number; prev: number; ly: number }[];
  people: { id: string; name: string; v: number; target: number }[];
  top: { id: string; name: string; v: number; ly: number }[];
  newCustomers: { id: string; name: string; v: number }[];
  slipping: { id: string; name: string; usual: number; last: string }[];
  quotes: { made: number; won: number; lost: number; open: number; openValue: number; rate: number | null };
  overdue: { amount: number; count: number };
  wins: string[];
  improve: { title: string; detail: string }[];
  goals: { sales: number; people: { id: string; name: string; goal: number }[]; brands: { name: string; goal: number }[]; actions: string[]; basis: string };
}

export function monthlyReview(ym: string, d: { sales: Sale[]; customers: Customer[]; profiles: Profile[]; quotations: Quotation[]; orders: Order[]; targets: Target[] }, money: (n: number) => string): Review {
  const inM = (m: string) => d.sales.filter((s) => s.date.startsWith(m));
  const cur = inM(ym), prevM = inM(ymAdd(ym, -1)), lyM = inM(ymAdd(ym, -12));
  const sales = sum(cur), prev = sum(prevM), ly = sum(lyM);
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7);
  const tgt = d.targets.filter((t) => t.year === y && t.month === m);
  const target = tgt.reduce((a, t) => a + (+t.amount || 0), 0);
  const cname = new Map(d.customers.map((c) => [c.id, c.name]));
  const invoices = new Set(cur.map((s) => s.invoice_no)).size;
  const activeIds = new Set(cur.map((s) => s.customer_id));

  const trend = Array.from({ length: 12 }, (_, i) => { const k = ymAdd(ym, i - 11); return { ym: k, label: MONTHS[+k.slice(5, 7) - 1], v: sum(inM(k)), ly: sum(inM(ymAdd(k, -12))) }; });

  const by = (rows: Sale[], k: (s: Sale) => string) => { const mp = new Map<string, number>(); rows.forEach((s) => mp.set(k(s), (mp.get(k(s)) || 0) + s.amount)); return mp; };
  const bC = by(cur, (s) => s.brand), bP = by(prevM, (s) => s.brand), bL = by(lyM, (s) => s.brand);
  const brands = Array.from(new Set([...Array.from(bC.keys()), ...Array.from(bL.keys())])).map((name) => ({ name, v: bC.get(name) || 0, prev: bP.get(name) || 0, ly: bL.get(name) || 0 })).sort((a, b) => b.v - a.v);

  const people = d.profiles.map((p) => ({ id: p.id, name: p.name, v: sum(cur.filter((s) => s.sales_person === p.id)), target: +(tgt.find((t) => t.user_id === p.id)?.amount || 0) })).filter((p) => p.v || p.target).sort((a, b) => b.v - a.v);

  const cC = by(cur, (s) => s.customer_id), cL = by(lyM, (s) => s.customer_id);
  const top = Array.from(cC).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, v]) => ({ id, name: cname.get(id) || '—', v, ly: cL.get(id) || 0 }));
  const first = new Map<string, string>(); d.sales.forEach((s) => { const f = first.get(s.customer_id); if (!f || s.date < f) first.set(s.customer_id, s.date); });
  const newCustomers = Array.from(cC).filter(([id]) => (first.get(id) || '').startsWith(ym)).map(([id, v]) => ({ id, name: cname.get(id) || '—', v })).sort((a, b) => b.v - a.v);

  // regulars who didn't buy this month: bought in the 3 months before, or this month last year
  const recent = d.sales.filter((s) => s.date >= ymAdd(ym, -3) + '-01' && s.date < ym + '-01');
  const yearBefore = d.sales.filter((s) => s.date >= ymAdd(ym, -12) + '-01' && s.date < ym + '-01');
  const usual = by(yearBefore, (s) => s.customer_id);
  const lastBuy = new Map<string, string>(); d.sales.forEach((s) => { if (s.date < ym + '-01' && s.date > (lastBuy.get(s.customer_id) || '')) lastBuy.set(s.customer_id, s.date); });
  const slipping = Array.from(new Set([...recent.map((s) => s.customer_id), ...lyM.map((s) => s.customer_id)])).filter((id) => !activeIds.has(id) && cname.has(id))
    .map((id) => ({ id, name: cname.get(id)!, usual: (usual.get(id) || 0) / 12, last: lastBuy.get(id) || '' })).sort((a, b) => b.usual - a.usual).slice(0, 8);

  const qm = d.quotations.filter((q) => q.date.startsWith(ym));
  const decided = d.quotations.filter((q) => q.date >= ymAdd(ym, -5) + '-01' && q.date <= ym + '-31' && ['converted', 'rejected'].includes(q.status));
  const openQ = d.quotations.filter((q) => ['draft', 'sent', 'accepted'].includes(q.status));
  const quotes = { made: qm.length, won: qm.filter((q) => ['converted', 'accepted'].includes(q.status)).length, lost: qm.filter((q) => q.status === 'rejected').length, open: openQ.length, openValue: openQ.reduce((a, q) => a + q.total, 0), rate: decided.length >= 4 ? decided.filter((q) => q.status === 'converted').length / decided.length : null };
  const endOfMonth = ymAdd(ym, 1) + '-01';
  const od = d.orders.filter((o) => o.delivery_status !== 'cancelled' && o.total - (o.paid_amount || 0) > 0.009 && o.payment_due && o.payment_due < endOfMonth);
  const overdue = { amount: od.reduce((a, o) => a + o.total - (o.paid_amount || 0), 0), count: od.length };

  // ---------- what went well ----------
  const wins: string[] = [];
  const gP = pct(sales, prev), gL = pct(sales, ly);
  if (gL !== null && gL > 0) wins.push(`Sales grew ${(gL * 100).toFixed(0)}% compared with ${ymLabel(ymAdd(ym, -12))}.`);
  if (gP !== null && gP > 0) wins.push(`Up ${(gP * 100).toFixed(0)}% on last month (${money(prev)} → ${money(sales)}).`);
  if (target && sales >= target) wins.push(`Monthly target reached: ${money(sales)} of ${money(target)} 🎯`);
  if (trend.slice(0, 11).every((t) => t.v < sales) && sales > 0) wins.push('Best month of the last 12 months.');
  const riser = brands.filter((b) => b.ly > 0 && b.v > b.ly).sort((a, b) => (b.v - b.ly) - (a.v - a.ly))[0];
  if (riser) wins.push(`${riser.name} grew the most: +${money(riser.v - riser.ly)} vs last year.`);
  if (top[0]) wins.push(`Biggest customer: ${top[0].name} (${money(top[0].v)}).`);
  if (newCustomers.length) wins.push(`${newCustomers.length} new customer${newCustomers.length === 1 ? '' : 's'}: ${newCustomers.slice(0, 3).map((c) => c.name).join(', ')}${newCustomers.length > 3 ? '…' : ''}.`);
  people.filter((p) => p.target && p.v >= p.target).forEach((p) => wins.push(`${p.name} beat their target (${Math.round((p.v / p.target) * 100)}%).`));
  if (!wins.length) wins.push(sales ? `${money(sales)} in sales from ${activeIds.size} customers.` : 'No sales recorded this month yet.');

  // ---------- what to improve ----------
  const improve: Review['improve'] = [];
  if (target && sales < target) improve.push({ title: `Missed the target by ${money(target - sales)}`, detail: `${Math.round((sales / target) * 100)}% of ${money(target)}.` });
  if (gL !== null && gL < -0.05) improve.push({ title: `Sales are ${Math.abs(gL * 100).toFixed(0)}% below last year`, detail: `${money(sales)} vs ${money(ly)} in ${ymLabel(ymAdd(ym, -12))}.` });
  brands.filter((b) => b.ly >= Math.max(200, ly * 0.05) && b.v < b.ly * 0.85).sort((a, b) => (a.v - a.ly) - (b.v - b.ly)).slice(0, 3)
    .forEach((b) => improve.push({ title: `${b.name} is down ${Math.round((1 - b.v / b.ly) * 100)}%`, detail: `${money(b.v)} vs ${money(b.ly)} last year. Check stock, prices and which customers stopped buying it.` }));
  if (slipping.length) improve.push({ title: `${slipping.length} regular customer${slipping.length === 1 ? '' : 's'} didn’t order`, detail: slipping.slice(0, 4).map((c) => c.name).join(', ') + (slipping.length > 4 ? '…' : '') });
  if (overdue.count) improve.push({ title: `${money(overdue.amount)} overdue from ${overdue.count} order${overdue.count === 1 ? '' : 's'}`, detail: 'Collect before giving more credit.' });
  if (quotes.rate !== null && quotes.rate < 0.35) improve.push({ title: `Only ${Math.round(quotes.rate * 100)}% of quotations are won`, detail: 'Follow up within 3 days of sending, and ask lost customers why.' });
  people.filter((p) => p.target && p.v < p.target * 0.8).forEach((p) => improve.push({ title: `${p.name} at ${Math.round((p.v / p.target) * 100)}% of target`, detail: `${money(p.v)} of ${money(p.target)}. Plan visits to their biggest customers.` }));
  if (!improve.length) improve.push({ title: 'Nothing urgent', detail: 'Keep the same rhythm and aim a little higher next month.' });

  // ---------- goals for next month ----------
  const next = ymAdd(ym, 1);
  const ytd = d.sales.filter((s) => s.date >= `${y}-01-01` && s.date < endOfMonth), ytdLy = d.sales.filter((s) => s.date >= `${y - 1}-01-01` && s.date < `${y - 1}${endOfMonth.slice(4)}`);
  const growth = Math.max(-0.3, Math.min(0.5, pct(sum(ytd), sum(ytdLy)) ?? 0.05));
  const lyNext = sum(inM(ymAdd(next, -12)));
  const avg3 = (sales + prev + sum(inM(ymAdd(ym, -2)))) / 3;
  const g2 = avg3 * 1.05;
  const goal = round(lyNext ? (lyNext * (1 + growth) + g2) / 2 : g2);
  const basis = lyNext ? `Average of: ${ymLabel(ymAdd(next, -12))} (${money(lyNext)}) plus this year’s growth (${growth >= 0 ? '+' : ''}${(growth * 100).toFixed(0)}%), and the last 3 months’ average + 5%.` : 'The last 3 months’ average + 5%.';
  const last3 = d.sales.filter((s) => s.date >= ymAdd(ym, -2) + '-01' && s.date < endOfMonth);
  const t3 = sum(last3) || 1;
  const pGoals = d.profiles.filter((p) => p.active !== false).map((p) => ({ id: p.id, name: p.name, goal: round((sum(last3.filter((s) => s.sales_person === p.id)) / t3) * goal, 50) })).filter((p) => sum(last3.filter((s) => s.sales_person === p.id)) > 0);
  const bGoals = Array.from(by(last3, (s) => s.brand)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, v]) => ({ name, goal: round((v / t3) * goal, 50) }));
  const actions: string[] = [];
  if (slipping.length) actions.push(`Win back ${Math.min(5, slipping.length)} customers: ${slipping.slice(0, 5).map((c) => c.name).join(', ')}.`);
  if (overdue.count) actions.push(`Collect ${money(overdue.amount)} in overdue payments.`);
  if (quotes.open) actions.push(`Follow up ${quotes.open} open quotation${quotes.open === 1 ? '' : 's'} worth ${money(quotes.openValue)}; aim to close at least ${Math.max(1, Math.round(quotes.open * Math.max(0.35, quotes.rate ?? 0.35)))}.`);
  const newPerMonth = Array.from({ length: 6 }, (_, i) => ymAdd(ym, -i)).map((k) => Array.from(first.values()).filter((f) => f.startsWith(k)).length);
  actions.push(`Add ${Math.max(2, Math.round(newPerMonth.reduce((a, b) => a + b, 0) / 6) + 1)} new customers.`);
  const weak = brands.filter((b) => b.ly >= 200 && b.v < b.ly * 0.85)[0];
  if (weak) actions.push(`Push ${weak.name}: offer it to customers who bought it last year.`);

  return {
    ym, label: ymLabel(ym), next, nextLabel: ymLabel(next), sales, prev, ly, target, invoices, activeCustomers: activeIds.size, avgInvoice: invoices ? sales / invoices : 0,
    trend, brands, people, top, newCustomers, slipping, quotes, overdue, wins: wins.slice(0, 6), improve: improve.slice(0, 6),
    goals: { sales: goal, people: pGoals, brands: bGoals, actions, basis },
  };
}
