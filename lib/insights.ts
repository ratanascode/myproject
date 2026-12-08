import type { Activity, Customer, Order, Profile, Quotation, Sale } from './types';
import { addDays, daysBetween, today } from './utils';

// ---------- customer health ----------
export type Health = 'growing' | 'steady' | 'at_risk' | 'lost' | 'new' | 'none';
export const HEALTH_INFO: Record<Health, { label: string; tone: 'ok' | 'gray' | 'warn' | 'bad' | 'info' | 'solid'; hint: string }> = {
  growing: { label: 'Growing', tone: 'ok', hint: 'Buying more than the 12 months before' },
  steady: { label: 'Steady', tone: 'gray', hint: 'Buying about the same as before' },
  at_risk: { label: 'At risk', tone: 'warn', hint: 'Buying less, or has not ordered for longer than usual' },
  lost: { label: 'Lost', tone: 'bad', hint: 'No order for more than a year' },
  new: { label: 'New', tone: 'info', hint: 'First orders in the last 12 months' },
  none: { label: 'No sales', tone: 'gray', hint: 'No sales recorded yet' },
};

export interface CustomerStats { last12: number; prev12: number; last: string; first: string; months: number[]; ytd: number; health: Health; gapDays: number; growth: number | null }

/** Monthly totals for the last 12 months (oldest first), plus a health label, for every customer. */
export function customerStats(sales: Sale[], inactiveDays = 60, td = today()): Map<string, CustomerStats> {
  const y = td.slice(0, 4);
  const start12 = addDays(td, -365), start24 = addDays(td, -730);
  const monthKeys = lastMonths(12, td);
  const idx = new Map(monthKeys.map((k, i) => [k, i]));
  const m = new Map<string, CustomerStats & { dates: Set<string> }>();
  for (const s of sales) {
    let x = m.get(s.customer_id);
    if (!x) { x = { last12: 0, prev12: 0, last: '', first: s.date, months: Array(12).fill(0), ytd: 0, health: 'none', gapDays: 0, growth: null, dates: new Set() }; m.set(s.customer_id, x); }
    if (s.date > td) continue;
    if (s.date > start12) x.last12 += s.amount; else if (s.date > start24) x.prev12 += s.amount;
    if (s.date.startsWith(y)) x.ytd += s.amount;
    if (s.date > x.last) x.last = s.date;
    if (s.date < x.first) x.first = s.date;
    const i = idx.get(s.date.slice(0, 7)); if (i !== undefined) x.months[i] += s.amount;
    x.dates.add(s.date);
  }
  const out = new Map<string, CustomerStats>();
  m.forEach((x, id) => {
    const d = Array.from(x.dates).sort();
    // typical days between orders (median), so a customer who orders every 3 months is not "at risk" after 2
    const gaps = d.slice(1).map((v, i) => daysBetween(d[i], v)).sort((a, b) => a - b);
    const gap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
    const since = x.last ? daysBetween(x.last, td) : Infinity;
    const growth = x.prev12 ? (x.last12 - x.prev12) / x.prev12 : null;
    let h: Health;
    if (!x.last) h = 'none';
    else if (since > 365) h = 'lost';
    else if (since > Math.max(inactiveDays, gap * 2.5)) h = 'at_risk';
    else if (!x.prev12) h = x.first > start12 ? 'new' : 'steady';
    else if (growth! >= 0.1) h = 'growing';
    else if (growth! <= -0.25) h = 'at_risk';
    else h = 'steady';
    out.set(id, { last12: x.last12, prev12: x.prev12, last: x.last, first: x.first, months: x.months, ytd: x.ytd, health: h, gapDays: gap, growth });
  });
  return out;
}

/** 'yyyy-mm' keys for the last n months, oldest first, ending with this month. */
export function lastMonths(n: number, td = today()) {
  const out: string[] = [];
  let y = +td.slice(0, 4), m = +td.slice(5, 7);
  for (let i = 0; i < n; i++) { out.unshift(`${y}-${String(m).padStart(2, '0')}`); m--; if (!m) { m = 12; y--; } }
  return out;
}

export function monthlySeries<T>(rows: T[], date: (r: T) => string | undefined | null, value: (r: T) => number = () => 1, n = 12) {
  const keys = lastMonths(n); const idx = new Map(keys.map((k, i) => [k, i]));
  const out = Array(n).fill(0);
  rows.forEach((r) => { const d = date(r); if (!d) return; const i = idx.get(d.slice(0, 7)); if (i !== undefined) out[i] += value(r); });
  return out;
}

// ---------- streak ----------
/** Working days in a row (Sundays don't break it) on which this person sold, quoted, ordered or logged a call/note/payment. */
export function streak(userId: string, d: { sales: Sale[]; quotations: Quotation[]; orders: Order[]; activities: Activity[] }, td = today()) {
  const days = new Set<string>();
  d.sales.forEach((s) => s.sales_person === userId && days.add(s.date));
  d.quotations.forEach((q) => (q.created_by === userId || q.sales_person === userId) && days.add((q.created_at || q.date).slice(0, 10)));
  d.orders.forEach((o) => o.sales_person === userId && days.add((o.created_at || o.date).slice(0, 10)));
  d.activities.forEach((a) => a.by === userId && days.add(a.date));
  let n = 0; let day = td;
  if (!days.has(day)) day = addDays(day, -1); // today isn't over yet
  for (let i = 0; i < 400; i++) {
    const sunday = new Date(day + 'T00:00:00Z').getUTCDay() === 0;
    if (days.has(day)) n++;
    else if (!sunday) break;
    day = addDays(day, -1);
  }
  const last14 = Array.from({ length: 14 }, (_, i) => days.has(addDays(td, i - 13)));
  return { days: n, last14, activeToday: days.has(td) };
}

// ---------- weekly recap ----------
export function weekBounds(td = today()) {
  const dow = (new Date(td + 'T00:00:00Z').getUTCDay() + 6) % 7; // Monday = 0
  const thisMon = addDays(td, -dow);
  const from = addDays(thisMon, -7), to = addDays(thisMon, -1);
  return { from, to, prevFrom: addDays(from, -7), prevTo: addDays(from, -1) };
}

export function weeklyRecap(d: { sales: Sale[]; customers: Customer[]; orders: Order[]; quotations: Quotation[]; activities: Activity[] }, td = today()) {
  const w = weekBounds(td);
  const inW = (x: string) => x >= w.from && x <= w.to;
  const inP = (x: string) => x >= w.prevFrom && x <= w.prevTo;
  const sw = d.sales.filter((s) => inW(s.date)), sp = d.sales.filter((s) => inP(s.date));
  const total = sw.reduce((a, s) => a + s.amount, 0), prev = sp.reduce((a, s) => a + s.amount, 0);
  const by = <K extends string>(rows: Sale[], k: (s: Sale) => K) => { const m = new Map<K, number>(); rows.forEach((s) => m.set(k(s), (m.get(k(s)) || 0) + s.amount)); return m; };
  const bc = Array.from(by(sw, (s) => s.customer_id)).sort((a, b) => b[1] - a[1])[0];
  const bwNow = by(sw, (s) => s.brand), bwPrev = by(sp, (s) => s.brand);
  const rising = Array.from(bwNow).map(([b, v]) => [b, v - (bwPrev.get(b) || 0)] as const).sort((a, b) => b[1] - a[1])[0];
  const cname = new Map(d.customers.map((c) => [c.id, c.name]));
  return {
    ...w, total, prev, growth: prev ? (total - prev) / prev : null,
    bestCustomer: bc ? { id: bc[0], name: cname.get(bc[0]) || '—', amount: bc[1] } : null,
    risingBrand: rising && rising[1] > 0 ? { name: rising[0], up: rising[1] } : null,
    orders: d.orders.filter((o) => inW(o.date)).length,
    quotes: d.quotations.filter((q) => inW(q.date)).length,
    newCustomers: d.customers.filter((c) => c.created_at && inW(c.created_at.slice(0, 10))).length,
    payments: d.activities.filter((a) => a.type === 'payment' && inW(a.date)).reduce((a, x) => a + (x.amount || 0), 0),
    calls: d.activities.filter((a) => (a.type === 'call' || a.type === 'meeting') && inW(a.date)).length,
  };
}

// ---------- pipeline forecast ----------
export const STAGE_P = { draft: 0.5, sent: 1, accepted: 3 }; // multipliers on the win rate, capped at 95%
export function forecast(quotations: Quotation[], td = today()) {
  const since = addDays(td, -365);
  const decided = quotations.filter((q) => q.date >= since && ['converted', 'rejected'].includes(q.status));
  const won = decided.filter((q) => q.status === 'converted').length;
  // with little history, assume 1 in 3 quotes is won
  const rate = decided.length >= 5 ? won / decided.length : 0.33;
  const live = quotations.filter((q) => ['draft', 'sent', 'accepted'].includes(q.status) && !(q.valid_until && q.valid_until < td && q.status !== 'accepted'));
  const stages = (['draft', 'sent', 'accepted'] as const).map((s) => {
    const list = live.filter((q) => q.status === s);
    const p = Math.min(0.95, rate * STAGE_P[s]);
    const value = list.reduce((a, q) => a + q.total, 0);
    return { stage: s, count: list.length, value, p, likely: value * p };
  });
  return { rate, decided: decided.length, stages, open: stages.reduce((a, s) => a + s.value, 0), likely: stages.reduce((a, s) => a + s.likely, 0) };
}

// ---------- leaderboard ----------
export function leaderboard(profiles: Profile[], sales: Sale[], targets: { user_id: string; year: number; month: number; amount: number }[], td = today()) {
  const ym = td.slice(0, 7), y = +td.slice(0, 4), m = +td.slice(5, 7);
  return profiles.filter((p) => p.active !== false).map((p) => {
    const amount = sales.filter((s) => s.sales_person === p.id && s.date.startsWith(ym) && s.date <= td).reduce((a, s) => a + s.amount, 0);
    const target = targets.find((t) => t.user_id === p.id && t.year === y && t.month === m)?.amount || 0;
    return { p, amount, target, pct: target ? amount / target : null };
  }).filter((r) => r.amount > 0 || r.target > 0);
}
