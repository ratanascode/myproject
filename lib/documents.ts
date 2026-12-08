'use client';
import { db } from './db';
import { Grid, LayoutValues, buildReceipt, buildTemplate, deleteRow, fillItems, fromLayout, key, readItems } from './grid';
import { addDays, rateOn, today } from './utils';
import type { Customer, Doc, DocKind, ExchangeRate, Layout, Order, Profile } from './types';
import { DEFAULT_SETTINGS } from './seed';

type Settings = typeof DEFAULT_SETTINGS;

export const DOC_INFO: Record<DocKind, { label: string; km: string; title: string; prefix: string; tone: 'gray' | 'ok' | 'warn' | 'info' | 'solid' }> = {
  quotation: { label: 'Quotation', km: 'សម្រង់តម្លៃ', title: 'QUOTATION', prefix: 'Q-', tone: 'gray' },
  invoice: { label: 'Invoice', km: 'វិក្កយបត្រ', title: 'INVOICE', prefix: 'IV-', tone: 'info' },
  receipt: { label: 'Receipt', km: 'បង្កាន់ដៃ', title: 'RECEIPT', prefix: 'RC-', tone: 'ok' },
  delivery_note: { label: 'Delivery note', km: 'លិខិតដឹកជញ្ជូន', title: 'DELIVERY NOTE', prefix: 'DN-', tone: 'warn' },
};

export const prefixFor = (kind: DocKind, s: Settings) =>
  (kind === 'quotation' ? s.quote.prefix : (s.quote as any)[`${kind}_prefix`]) || DOC_INFO[kind].prefix;

/**
 * The next quotation number. With a pattern in Settings (e.g. "BAF{YYYY}/{MM}/{######}" → BAF2026/12/000424) the
 * running number continues from the highest one already used, or from "Next number" if that is higher.
 * Without a pattern: Q-2026-0101 style, as before.
 */
export function quoteNumber(s: Settings, existing: { number: string }[], date = today()) {
  const q = s.quote as any;
  const pattern = String(q.number_pattern || '').trim();
  if (!pattern) {
    const year = date.slice(0, 4);
    const nums = existing.map((x) => parseInt(x.number.split('-').pop() || '0')).filter((n) => !isNaN(n));
    return `${s.quote.prefix}${year}-${String(Math.max(100, ...nums) + 1).padStart(4, '0')}`;
  }
  const parts = pattern.split(/(\{YYYY\}|\{YY\}|\{MM\}|\{#+\})/);
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const re = new RegExp('^' + parts.map((p) => (p === '{YYYY}' ? '\\d{4}' : p === '{YY}' || p === '{MM}' ? '\\d{2}' : /^\{#+\}$/.test(p) ? '(\\d+)' : esc(p))).join('') + '$');
  const used = existing.map((x) => re.exec(x.number.trim())?.[1]).filter(Boolean).map(Number);
  const n = Math.max(+q.next_number || 1, used.length ? Math.max(...used) + 1 : 1);
  return parts.map((p) => (p === '{YYYY}' ? date.slice(0, 4) : p === '{YY}' ? date.slice(2, 4) : p === '{MM}' ? date.slice(5, 7) : /^\{#+\}$/.test(p) ? String(n).padStart(p.length - 2, '0') : p)).join('');
}

export function nextNumber(kind: DocKind, existing: { number: string }[], s: Settings) {
  const year = today().slice(0, 4);
  const pre = `${prefixFor(kind, s)}${year}-`;
  const nums = existing.filter((d) => d.number.startsWith(pre)).map((d) => parseInt(d.number.slice(pre.length))).filter((n) => !isNaN(n));
  return pre + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(4, '0');
}

export function layoutValues(o: { number: string; date: string; ref1?: string; ref2?: string; customer?: Customer | null; salesPerson?: string; discount?: number; paid?: number; validDays?: number }): LayoutValues {
  return {
    number: o.number, date: o.date, ref1: o.ref1 || '', ref2: o.ref2 || '',
    'customer.name': o.customer?.name || '', 'customer.company': o.customer?.company || '', 'customer.phone': o.customer?.phone || '', 'customer.address': o.customer?.address || '',
    'customer.contact': o.customer?.contact_person || '',
    'customer.line2': [o.customer?.company && o.customer.company !== o.customer.name ? o.customer.company : '', o.customer?.contact_person ? `Attn: ${o.customer.contact_person}` : ''].filter(Boolean).join(' · '),
    sales_person: o.salesPerson || '', discount: String(o.discount ?? 0), paid: String(o.paid ?? 0), valid_days: String(o.validDays ?? ''),
  };
}

export async function defaultLayout(kind: DocKind): Promise<Layout | null> {
  const ls = await db.list<Layout>('layouts', { kind }).catch(() => []);
  return ls.find((l) => l.is_default) || null;
}

/** Build the page for an invoice / delivery note / receipt from an order. */
export async function buildDocForOrder(kind: Exclude<DocKind, 'quotation'>, order: Order, ctx: {
  settings: Settings; rates: ExchangeRate[]; customer: Customer | null; salesPerson?: Profile | null; number: string; layout?: Layout | null; receipt?: { amount: number; method: string; paidBefore: number };
}): Promise<Grid> {
  const { settings: S, customer: c } = ctx;
  const date = today();
  const company = S.company;
  if (kind === 'receipt') {
    return buildReceipt({
      company, number: ctx.number, date, customer: c ? { name: c.name, company: c.company } : undefined,
      amount: ctx.receipt?.amount ?? order.paid_amount, method: ctx.receipt?.method || 'Cash', forDoc: `Order ${order.number}`,
      invoiceTotal: order.total, paidBefore: ctx.receipt?.paidBefore ?? 0, footer: S.quote.footer,
    });
  }
  const vat = S.quote.vat_pct;
  const sub = order.items.reduce((a, b) => a + b.amount, 0);
  // discount that makes the page total match the order total: total = (sub - disc) * (1 + vat)
  let discount = +(sub - order.total / (1 + vat / 100)).toFixed(4);
  if (Math.abs(discount) < 0.01 || discount < 0) discount = 0;
  const ref1 = kind === 'invoice' ? (order.payment_due || addDays(date, 30)) : order.number;
  const ref2 = kind === 'invoice' ? order.number : (order.delivery_due || date);
  const vals = layoutValues({ number: ctx.number, date, ref1, ref2, customer: c, salesPerson: ctx.salesPerson?.name, discount, paid: order.paid_amount });
  const rows = Math.max(S.quote.item_rows, order.items.length);
  let g: Grid = ctx.layout ? fromLayout(ctx.layout.grid, vals) : buildTemplate({
    company, number: ctx.number, date, validUntil: '',
    customer: c ? { name: c.name, company: c.company, contact_person: c.contact_person, phone: c.phone, address: c.address } : undefined,
    salesPerson: ctx.salesPerson?.name, terms: kind === 'invoice' ? (S.quote as any).invoice_terms || S.quote.terms : [], footer: S.quote.footer, vatPct: vat, itemRows: rows,
    title: DOC_INFO[kind].title, kmTitle: DOC_INFO[kind].km,
    refs: kind === 'invoice' ? [['Due date', ref1], ['Order No.', ref2]] : [['Order No.', ref1], ['Delivery date', ref2]],
    prices: kind !== 'delivery_note', discount, paid: kind === 'invoice' ? order.paid_amount : undefined,
    signLeft: kind === 'invoice' ? 'Issued by / អ្នកចេញ' : undefined, signRight: kind === 'invoice' ? 'Received by customer / អតិថិជនទទួល' : undefined,
  });
  g = fillItems(g, order.items.map((it) => ({ sku: it.sku, name: it.name, unit: it.unit, qty: it.qty, price: it.price })));
  return fitToPage(g);
}

/** Remove empty item rows from the bottom of the item table until the page fits on one A4 sheet. */
export function fitToPage(g: Grid): Grid {
  const usable = 297 - 2 * g.margin;
  let out = g;
  const height = (x: Grid) => x.rows.reduce((a, b) => a + b, 0);
  while (height(out) > usable + 0.5 && out.meta.itemEnd > out.meta.itemStart) {
    const r = out.meta.itemEnd; const c = out.meta.col;
    const empty = ![c.sku, c.name].some((ci) => ci >= 0 && out.cells[key(r, ci)]?.v);
    if (!empty) break;
    out = deleteRow(out, r);
  }
  return out;
}

export async function createDoc(kind: Exclude<DocKind, 'quotation'>, order: Order, ctx: {
  settings: Settings; rates: ExchangeRate[]; customer: Customer | null; salesPerson?: Profile | null; userId?: string; receipt?: { amount: number; method: string; paidBefore: number };
}): Promise<Doc> {
  const existing = await db.list<Doc>('documents', { kind });
  const number = nextNumber(kind, existing, ctx.settings);
  const layout = await defaultLayout(kind);
  const grid = await buildDocForOrder(kind, order, { ...ctx, number, layout });
  const rate = order.rate || rateOn(ctx.rates, today());
  const total = kind === 'receipt' ? (ctx.receipt?.amount ?? order.paid_amount) : readItems(grid, rate).total || order.total;
  const [d] = await db.insert<Doc>('documents', {
    kind, number, order_id: order.id, customer_id: order.customer_id, date: today(), grid, rate, total,
    amount: kind === 'receipt' ? (ctx.receipt?.amount ?? order.paid_amount) : null, created_by: ctx.userId,
  });
  return d;
}
