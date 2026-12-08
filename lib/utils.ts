import type { ExchangeRate, Sale, Customer, Profile, Visibility } from './types';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_KM = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => {
  const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime()) / 86400000);

/** -518.05 → "−$518.05" (credit notes, refunds). */
export const fmtUSD = (n: number) =>
  ((n || 0) < 0 ? '−$' : '$') + Math.abs(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtKHR = (n: number) => (Math.round(n || 0) < 0 ? '−៛' : '៛') + Math.abs(Math.round(n || 0)).toLocaleString('en-US');
export const fmtNum = (n: number, d = 0) => (n || 0).toLocaleString('en-US', { maximumFractionDigits: d });
export const fmtPct = (n: number | null) => (n === null || !isFinite(n) ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%');
export const pct = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : a ? null : 0);

/** Rate in effect on a given date (latest rate with effective_date <= date). */
export function rateOn(rates: ExchangeRate[], date: string, fallback = 4100) {
  const sorted = [...rates].sort((a, b) => a.effective_date.localeCompare(b.effective_date));
  let r = sorted[0]?.rate ?? fallback;
  for (const x of sorted) if (x.effective_date <= date) r = x.rate;
  return r;
}

export const DEFAULT_VIS: Visibility = {
  hidden_brands: [], hidden_customers: [], hidden_groups: [],
  show_cost: false, show_margin: false, show_company_totals: false, only_assigned: true,
};

/** Client-side data visibility (server-side enforced by RLS in Supabase mode). */
export function visibleCustomers(list: Customer[], me: Profile | null) {
  if (!me || me.role === 'admin') return list;
  const v = { ...DEFAULT_VIS, ...me.visibility };
  return list.filter((c) =>
    !v.hidden_customers.includes(c.id) &&
    !(c.group_name && v.hidden_groups.includes(c.group_name)) &&
    (!v.only_assigned || c.assigned_to === me.id));
}
export function visibleSales(list: Sale[], customers: Customer[], me: Profile | null) {
  if (!me || me.role === 'admin') return list;
  const v = { ...DEFAULT_VIS, ...me.visibility };
  const ok = new Set(visibleCustomers(customers, me).map((c) => c.id));
  return list.filter((s) => !v.hidden_brands.includes(s.brand) && ok.has(s.customer_id));
}
export const brandVisible = (b: string, me: Profile | null) =>
  !me || me.role === 'admin' || !(me.visibility?.hidden_brands || []).includes(b);

export function groupSum<T>(rows: T[], key: (r: T) => string, val: (r: T) => number) {
  const m = new Map<string, number>();
  rows.forEach((r) => { const k = key(r); m.set(k, (m.get(k) || 0) + val(r)); });
  return m;
}

export function download(filename: string, content: BlobPart, type = 'text/plain') {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function toCSV(rows: Record<string, any>[]) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v: any) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}

export const cls = (...a: any[]) => a.filter(Boolean).join(' ');
