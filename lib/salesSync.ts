import { customerKey, customerResolver, loadMerges } from './customers';
import * as XLSX from 'xlsx';
import { db, uid } from './db';
import { daysBetween, rateOn } from './utils';
import type { Customer, ExchangeRate, Sale } from './types';

/**
 * Sales from an Excel file the CRM keeps in step with: the file is the master for the rows it brings in.
 * New rows are added, changed rows replaced, deleted rows removed. Sales entered any other way are left alone.
 */
export const norm = (s: any) => String(s ?? '').trim().toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ');
const brandKey = (b: any) => String(b || '').toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
export const num = (v: any): number | null => {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim(); if (!s || s === '-') return null;
  const n = parseFloat(s.replace(/[$,៛\s]|usd/gi, '').replace(/^\((.*)\)$/, '-$1'));
  return isNaN(n) ? NaN : n;
};

export type DateOrder = 'DMY' | 'MDY';
export function parseDate(v: any, order: DateOrder): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(+v)) return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())).toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = XLSX.SSF.parse_date_code(v); return ok(d.y, d.m, d.d); }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return ok(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return order === 'DMY' ? ok(y, +m[2], +m[1]) : ok(y, +m[1], +m[2]); }
  return null;
}
function ok(y: number, mo: number, d: number) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
/** 19/1/2026 can only be day/month; 1/19/2026 only month/day. */
export function guessDateOrder(values: any[]): DateOrder | null {
  let dmy = 0, mdy = 0;
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const m = v.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12 && +m[2] <= 12) dmy++; else if (+m[2] > 12 && +m[1] <= 12) mdy++;
  }
  return dmy > mdy ? 'DMY' : mdy > dmy ? 'MDY' : null;
}

/** The columns a sales file can have. `syn` are header names we recognise by themselves. */
export const SALES_COLS: { k: string; label: string; req?: boolean; hint?: string; syn: string[] }[] = [
  { k: 'date', label: 'Date', req: true, syn: ['date', 'po date', 'invoice date', 'txn date', 'sale date', 'កាលបរិច្ឆេទ'] },
  { k: 'customer', label: 'Customer', req: true, syn: ['customer', 'client', 'customer name', 'shop', 'អតិថិជន'] },
  { k: 'brand', label: 'Brand', req: true, syn: ['brand', 'supplier', 'principal', 'ម៉ាក'] },
  { k: 'invoice_no', label: 'Invoice No.', syn: ['invoice no', 'invoice n0', 'invoice number', 'invoice', 'inv no', 'bill no', 'doc no', 'លេខវិក្កយបត្រ'] },
  { k: 'design', label: 'Design / product', syn: ['design', 'product', 'item', 'description', 'product name', 'ផលិតផល'] },
  { k: 'colour', label: 'Colour', hint: 'added to the design, e.g. “Staunch – 21-Fungi”', syn: ['color', 'colour', 'colour name', 'shade', 'ពណ៌'] },
  { k: 'sku', label: 'Code', syn: ['sku', 'code', 'item code', 'product code', 'design code'] },
  { k: 'qty', label: 'Quantity', syn: ['qty', 'quantity', 'meters', 'metres', 'units', 'បរិមាណ'] },
  { k: 'unit_price', label: 'Price per unit', syn: ['price/unit(usd)', 'price/unit', 'price per unit', 'unit price', 'price', 'តម្លៃ'] },
  { k: 'discount', label: 'Discount per unit', syn: ['discount', 'disc'] },
  { k: 'amount', label: 'Total (USD)', syn: ['total', 'amount', 'line total', 'value', 'ចំនួនទឹកប្រាក់'] },
  { k: 'amount_alt', label: 'Total used when Total is empty', syn: ['exact total price in invoice', 'exact total', 'invoice total'] },
  { k: 'price_alt', label: 'Price used when Price is empty', syn: ['exact retail in invoice', 'exact price', 'invoice price'] },
  { k: 'sales_person', label: 'Sales person', syn: ['sales person', 'salesperson', 'sales rep', 'rep', 'staff'] },
  { k: 'credit', label: 'Credit notes', hint: 'rows marked “CN” are subtracted', syn: ['delivery', 'credit note', 'cn', 'doc type', 'document type', 'type'] },
];

/** “CN”, “C/N”, “Credit note”, “Credit”: money given back, so the row is subtracted. */
export const isCredit = (v: any) => /^\s*(c\s*\/?\s*n|cr\s*note|credit(\s*note)?)\b/i.test(String(v ?? ''));
const clean = (h: any) => norm(String(h ?? '').replace(/\s*\(.*?\)\s*/g, (x) => x.trim()));
export function autoMap(headers: string[]): Record<string, string> {
  const m: Record<string, string> = {};
  const used = new Set<string>();
  // exact names first, then names that contain one of ours
  for (const pass of [0, 1] as const)
    for (const f of SALES_COLS) {
      if (m[f.k]) continue;
      const hit = headers.find((h) => !used.has(h) && (pass === 0 ? f.syn.includes(clean(h)) || clean(h) === norm(f.label) : f.syn.some((s) => s.length > 3 && clean(h).includes(s))));
      if (hit) { m[f.k] = hit; used.add(hit); }
    }
  return m;
}

export type SheetTable = { sheet: string; headerRow: number; headers: string[]; rows: any[][] };
/** Find the sheet and header row that look most like a sales list. */
export function readTable(wb: XLSX.WorkBook, sheet?: string): SheetTable | null {
  const names = sheet && wb.SheetNames.includes(sheet) ? [sheet] : wb.SheetNames;
  let bestT: SheetTable | null = null, bestScore = -1;
  for (const name of names) {
    const aoa = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    for (let i = 0; i < Math.min(aoa.length, 15); i++) {
      const hs = (aoa[i] || []).map((x) => String(x ?? '').trim());
      const score = Object.keys(autoMap(hs)).length;
      if (score > bestScore) { bestScore = score; bestT = { sheet: name, headerRow: i, headers: hs.map((h, j) => h || `Column ${j + 1}`), rows: aoa.slice(i + 1) }; }
    }
  }
  return bestT;
}

export type Line = { row: number; invoice_no: string; date: string; customer: string; brand: string; product: string; sku: string; qty: number; unit_price: number; amount: number; sales_person: string; credit?: boolean;
  /** what the TOTAL cell itself says (null when empty), and how the amount was found when it isn't the TOTAL cell */
  fileTotal?: number | null; how?: string };
export type Skipped = { row: number; why: string; total?: number | null; customer?: string; product?: string; invoice_no?: string };

/**
 * Turn the sheet into sales lines. Empty rows are ignored; rows that can't be used are listed with the reason.
 * By default only the TOTAL column counts, exactly like an Excel pivot of TOTAL: an empty TOTAL is $0 and a credit note
 * needs its minus in TOTAL. With `fillEmpty`, an empty TOTAL is filled from the backup total or quantity × price,
 * and rows marked as credit notes are subtracted.
 */
export function toLines(t: SheetTable, map: Record<string, string>, order: DateOrder, o: { fillEmpty?: boolean } = {}): { lines: Line[]; skipped: Skipped[] } {
  const idx = (k: string) => (map[k] ? t.headers.indexOf(map[k]) : -1);
  const I = Object.fromEntries(SALES_COLS.map((c) => [c.k, idx(c.k)]));
  const get = (r: any[], k: string) => (I[k] >= 0 ? r[I[k]] : '');
  const txt = (v: any) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const lines: Line[] = [], skipped: Skipped[] = [];
  t.rows.forEach((r, i) => {
    const row = t.headerRow + 2 + i;
    const customer = txt(get(r, 'customer')), brand = txt(get(r, 'brand'));
    const qtyN = num(get(r, 'qty')), priceN = num(get(r, 'unit_price')) ?? num(get(r, 'price_alt')), disc = num(get(r, 'discount')) || 0;
    let amount = num(get(r, 'amount'));
    const fileTotal = amount != null && !Number.isNaN(amount) ? amount : null;
    let how = '';
    if (!customer && fileTotal == null && !txt(get(r, 'design'))) return; // empty row
    if (!o.fillEmpty) { if (fileTotal == null) { amount = 0; how = 'TOTAL is empty: counted as $0'; } }
    else {
      if (amount == null || Number.isNaN(amount)) { amount = num(get(r, 'amount_alt')); if (amount != null && !Number.isNaN(amount)) how = `TOTAL is empty: used “${map.amount_alt}”`; }
      if ((amount == null || Number.isNaN(amount)) && qtyN != null && priceN != null && !Number.isNaN(qtyN) && !Number.isNaN(priceN)) { amount = +(qtyN * (priceN - disc)).toFixed(2); how = 'TOTAL is empty: worked out as quantity × price'; }
    }
    const date = parseDate(get(r, 'date'), order);
    const why = !customer ? 'no customer' : !brand ? 'no brand' : !date ? `date “${txt(get(r, 'date')) || 'empty'}” not understood` : amount == null || Number.isNaN(amount) ? 'no total, and no quantity × price' : '';
    if (why) { skipped.push({ row, why, total: fileTotal, customer, product: [txt(get(r, 'design')), txt(get(r, 'colour'))].filter(Boolean).join(' – '), invoice_no: txt(get(r, 'invoice_no')) }); return; }
    const design = txt(get(r, 'design')), colour = txt(get(r, 'colour'));
    let qty = qtyN != null && !Number.isNaN(qtyN) ? qtyN : 1;
    const unit = priceN != null && !Number.isNaN(priceN) ? +(priceN - disc).toFixed(4) : qty ? Math.abs(+(amount! / qty).toFixed(4)) : Math.abs(amount!);
    // a credit note gives money back: it comes off the sales (and the metres)
    const credit = isCredit(get(r, 'credit')) || /^\s*c\s*\/?\s*n\b/i.test(txt(get(r, 'invoice_no')));
    if (credit && o.fillEmpty) { if (amount! > 0) how = how ? how + ', credit note so subtracted' : 'credit note: subtracted'; amount = -Math.abs(amount!); qty = -Math.abs(qty); }
    else if (amount! < 0) qty = -Math.abs(qty);      // money given back, typed with a minus in TOTAL
    lines.push({ row, invoice_no: txt(get(r, 'invoice_no')), date: date!, customer, brand, product: [design, colour].filter(Boolean).join(' – '), sku: txt(get(r, 'sku')), qty, unit_price: unit, amount: +amount!.toFixed(2), sales_person: txt(get(r, 'sales_person')), ...(credit ? { credit } : {}), fileTotal, ...(how ? { how } : {}) });
  });
  return { lines, skipped };
}

type CheckRow = { row: number; customer: string; product: string; invoice_no: string; excel: number | null; crm: number | null; why: string };
export type Check = { excel: number; crm: number; n: number; diffs: CheckRow[]; empty?: CheckRow[] };
/** The file's TOTAL column next to what the CRM counts, and every row where the two differ (and why). */
export function compareWithExcel(lines: Line[], skipped: Skipped[]): Check {
  let excel = 0, crm = 0;
  const diffs: Check['diffs'] = [];
  for (const l of lines) {
    excel += l.fileTotal ?? 0; crm += l.amount;
    if (Math.abs((l.fileTotal ?? 0) - l.amount) >= 0.005) diffs.push({ row: l.row, customer: l.customer, product: l.product, invoice_no: l.invoice_no, excel: l.fileTotal ?? null, crm: l.amount, why: l.how || 'different' });
  }
  for (const s of skipped) if (s.total) { excel += s.total; diffs.push({ row: s.row, customer: s.customer || '', product: s.product || '', invoice_no: s.invoice_no || '', excel: s.total, crm: null, why: `not in the CRM: ${s.why}` }); }
  diffs.sort((a, b) => a.row - b.row);
  const empty = lines.filter((l) => l.fileTotal == null && Math.abs(l.amount) < 0.005).map((l) => ({ row: l.row, customer: l.customer, product: l.product, invoice_no: l.invoice_no, excel: null, crm: 0, why: l.credit ? 'credit note with an empty TOTAL: type it with a minus' : 'TOTAL is empty: counted as $0' }));
  return { excel: +excel.toFixed(2), crm: +crm.toFixed(2), n: diffs.length, diffs: diffs.slice(0, 100), empty: empty.slice(0, 100) };
}

/** The same sale gives the same key, in the file and in the CRM. */
const keyOf = (x: { invoice_no?: string; date: string; customer: string; brand: string; product?: string; qty?: number | null; amount: number }) =>
  [norm(x.invoice_no), x.date, customerKey(x.customer), brandKey(x.brand), norm(x.product), (+(x.qty ?? 1)).toFixed(3), (+x.amount).toFixed(2)].join('|');
/** The same sale, recognised by the customer it belongs to (survives renames and merges). */
const idKeyOf = (customerId: string, x: { invoice_no?: string; date: string; brand: string; product?: string; qty?: number | null; amount: number }) =>
  [norm(x.invoice_no), x.date, 'id:' + customerId, brandKey(x.brand), norm(x.product), (+(x.qty ?? 1)).toFixed(3), (+x.amount).toFixed(2)].join('|');

const q3 = (n: any) => (+(n ?? 1)).toFixed(3), a2 = (n: any) => (+(n ?? 0)).toFixed(2);
const designOf = (p?: string) => norm(String(p || '').split(/\s[–-]\s/)[0]);
type KeyIn = { invoice_no?: string; date: string; customer: string; product?: string; qty?: number | null; amount: number };
/**
 * Looser ways to recognise the same sale saved a little differently, e.g. by an earlier upload that kept only the
 * design (not the colour) or read the date the other way round: same invoice + customer + quantity + total, or
 * same invoice + customer + design + quantity, or same date + customer + quantity + total.
 */
const looseKeys = (x: KeyIn) => {
  const inv = norm(x.invoice_no), c = customerKey(x.customer), out: string[] = [];
  if (inv) out.push(['i', inv, c, q3(x.qty), a2(x.amount)].join('|'), ['p', inv, c, designOf(x.product), q3(x.qty)].join('|'));
  out.push(['d', x.date, c, q3(x.qty), a2(x.amount)].join('|'));
  // an earlier upload may have read 2/1/2026 the other way round
  const m = String(x.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m && +m[3] <= 12 && m[2] !== m[3]) out.push(['d', `${m[1]}-${m[3]}-${m[2]}`, c, q3(x.qty), a2(x.amount)].join('|'));
  return out;
};

export type SyncResult = { added: number; removed: number; matched: number; kept: number; newCustomers: number; needsOk?: boolean; fromQuotes?: number };

/** A line's design and colour as letters and digits only: "Cozy – 07-Pomegranate" (Excel) and "Cozy 07-Pomegranate" (quotation) both give "cozy07pomegranate". */
export const itemKey = (p?: string | null) => String(p ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
const designPart = (p?: string | null) => itemKey(String(p ?? '').split(/\s[–—-]\s/)[0]);
/**
 * The same sale recorded from a converted quotation and found in the Excel file: same customer, same design
 * (and colour, when both give it), same quantity and the same total (within 5 cents), dated close together
 * (the invoice usually comes a little after the quotation was converted).
 */
export function sameOrderLine(crm: { customer_id: string; product?: string | null; qty?: number | null; amount: number; date: string }, file: { customerId: string; product?: string | null; qty?: number | null; amount: number; date: string }, daysBefore = 14, daysAfter = 120) {
  if (crm.customer_id !== file.customerId) return false;
  if (Math.abs(+(crm.qty ?? 1) - +(file.qty ?? 1)) > 0.0005 || Math.abs(+crm.amount - +file.amount) > 0.05) return false;
  const d = daysBetween(crm.date, file.date);
  if (d < -daysBefore || d > daysAfter) return false;
  const a = itemKey(crm.product), b = itemKey(file.product);
  if (!a || !b) return false;
  if (a === b) return true;
  // one side without the colour, or the colour written differently: the design must still match
  const da = designPart(crm.product), dbp = designPart(file.product);
  return Math.min(da.length, dbp.length) >= 3 && (a.startsWith(dbp) || b.startsWith(da));
}

/**
 * Bring the CRM in step with the file. `linkId` marks the sales that belong to the file.
 * Sales already in the CRM that match a file row (e.g. imported from this file before) are taken over instead of
 * being added twice. If the file would remove a lot at once, nothing changes unless `force` is set.
 */
export async function syncSales(lines: Line[], linkId: string, o: { rates: ExchangeRate[]; force?: boolean; dryRun?: boolean }): Promise<SyncResult> {
  const [customers, sales, products, profiles, merges] = await Promise.all([db.list<Customer>('customers'), db.list<Sale>('sales'), db.list<any>('products'), db.list<any>('profiles').catch(() => []), loadMerges()]);
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  // finds a customer by spelling, by the same name with other case/spaces/"Co., Ltd.", or by a merged-away name
  const R = customerResolver(customers, merges);
  const saleKey = (s: Sale) => keyOf({ invoice_no: s.invoice_no, date: s.date, customer: s.customer_name || cname.get(s.customer_id) || '', brand: s.brand, product: s.product, qty: s.qty, amount: s.amount });

  const mine = sales.filter((s) => s.import_id === linkId);
  // the file's sales already in the CRM, by name as written and by the customer they belong to
  const idPool = new Map<string, Sale[]>(); mine.forEach((s) => { const k = idKeyOf(s.customer_id, s); idPool.set(k, [...(idPool.get(k) || []), s]); });
  const usedMine = new Set<string>();
  const takeMine = (list?: Sale[]) => { const s = list?.find((x) => !usedMine.has(x.id)); if (s) usedMine.add(s.id); return s; };
  const others = sales.filter((s) => s.import_id !== linkId && !s.order_id);
  const pool = new Map<string, Sale[]>(); mine.forEach((s) => { const k = saleKey(s); pool.set(k, [...(pool.get(k) || []), s]); });
  const otherPool = new Map<string, Sale[]>(); others.forEach((s) => { const k = saleKey(s); otherPool.set(k, [...(otherPool.get(k) || []), s]); });
  const view = (s: Sale): KeyIn => ({ invoice_no: s.invoice_no, date: s.date, customer: s.customer_name || cname.get(s.customer_id) || '', product: s.product, qty: s.qty, amount: s.amount });
  const loosePool = new Map<string, Sale[]>(); others.forEach((s) => looseKeys(view(s)).forEach((k) => loosePool.set(k, [...(loosePool.get(k) || []), s])));
  const used = new Set<string>();
  const take = (list?: Sale[]) => { const s = list?.find((x) => !used.has(x.id)); if (s) used.add(s.id); return s; };
  // sales recorded when a quotation was converted, waiting for the invoice to appear in the file
  const fromOrders = sales.filter((s) => s.order_id && s.import_id !== linkId);
  const usedOrder = new Set<string>();
  const toAdopt: { s: Sale; l: Line }[] = [];

  const toAdd: Line[] = [], toClaim: Sale[] = [], toReplace: Sale[] = [];
  let kept = 0;
  for (const l of lines) {
    const k = keyOf(l);
    // already in the CRM: same name as written, or the same customer (also after a merge or a rename)
    const known = R.find(l.customer);
    if (takeMine(pool.get(k)) || (known && takeMine(idPool.get(idKeyOf(known.id, l))))) { kept++; continue; }
    const same = take(otherPool.get(k));
    if (same) { toClaim.push(same); continue; }
    // the same line from a converted quotation: the file's row takes it over (no second copy)
    if (known && fromOrders.length) {
      const os = fromOrders.find((x) => !usedOrder.has(x.id) && sameOrderLine(x, { customerId: known.id, product: l.product, qty: l.qty, amount: l.amount, date: l.date }));
      if (os) { usedOrder.add(os.id); toAdopt.push({ s: os, l }); continue; }
    }
    // saved a little differently before (e.g. without the colour): replace that copy with the file's row
    let old: Sale | undefined;
    for (const lk of looseKeys(l)) { old = take(loosePool.get(lk)); if (old) break; }
    if (old) toReplace.push(old);
    toAdd.push(l);
  }
  const toRemove = mine.filter((s) => !usedMine.has(s.id));
  const res: SyncResult = { added: toAdd.length - toReplace.length, removed: toRemove.length, matched: toClaim.length + toReplace.length, kept, newCustomers: 0, fromQuotes: toAdopt.length };
  // a big drop usually means the wrong sheet, a filter, or rows deleted by mistake: ask first
  if (!o.force && toRemove.length > 5 && toRemove.length > mine.length * 0.2) return { ...res, needsOk: true };

  const brandSpell = new Map<string, string>();
  [...products.map((p) => p.brand), ...sales.map((x) => x.brand)].forEach((b) => { if (b && !brandSpell.has(brandKey(b))) brandSpell.set(brandKey(b), b); });
  const newCust: any[] = [];
  // a new customer only when no customer (and no merged-away name) matches
  for (const l of toAdd) if (!R.find(l.customer)) { const c = { id: uid(), name: l.customer.trim().replace(/\s+/g, ' '), assigned_to: null, tags: [] } as any; R.add(c); newCust.push(c); }
  res.newCustomers = newCust.length;
  if (o.dryRun) return res;

  const person = (v: string) => { const s = norm(v); return s ? profiles.find((p: any) => norm(p.name) === s || norm(p.email) === s)?.id || null : null; };
  const rows = toAdd.map((l) => {
    const c = R.find(l.customer)!;
    if (!brandSpell.has(brandKey(l.brand))) brandSpell.set(brandKey(l.brand), l.brand);
    return {
      invoice_no: l.invoice_no, date: l.date, customer_id: c.id,
      customer_name: l.customer, // the name as written in the file
      brand: brandSpell.get(brandKey(l.brand))!, product: l.product, sku: l.sku, qty: l.qty, unit_price: l.unit_price, amount: l.amount, cost: null,
      sales_person: person(l.sales_person) || c.assigned_to || null, rate: rateOn(o.rates, l.date), import_id: linkId,
    };
  });
  // add first, remove last: if saving stops halfway, no sale is lost (the next sync finishes the job)
  if (newCust.length) await db.insert('customers', newCust);
  for (let i = 0; i < rows.length; i += 500) await db.insert('sales', rows.slice(i, i + 500));
  if (toClaim.length) await db.updateIds('sales', toClaim.map((s) => s.id), { import_id: linkId });
  // sales from converted quotations now belong to the file: they take the invoice's number, date and exact total, and keep their order
  for (const { s, l } of toAdopt) {
    if (!brandSpell.has(brandKey(l.brand))) brandSpell.set(brandKey(l.brand), l.brand);
    await db.update('sales', s.id, { import_id: linkId, invoice_no: l.invoice_no, date: l.date, customer_name: l.customer, brand: brandSpell.get(brandKey(l.brand))!, product: l.product, sku: l.sku || s.sku || '', qty: l.qty, unit_price: l.unit_price, amount: l.amount, rate: rateOn(o.rates, l.date) });
  }
  if (toRemove.length || toReplace.length) await db.remove('sales', [...toRemove, ...toReplace].map((s) => s.id));
  return res;
}

/**
 * Sales outside the link that look like copies of rows from the file, e.g. the same file uploaded in Data Import
 * before it was linked. Sales made from orders in the CRM are never counted.
 */
export async function findCopies(linkId: string): Promise<Sale[]> {
  const [sales, customers] = await Promise.all([db.list<Sale>('sales'), db.list<Customer>('customers')]);
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  const view = (s: Sale): KeyIn => ({ invoice_no: s.invoice_no, date: s.date, customer: s.customer_name || cname.get(s.customer_id) || '', product: s.product, qty: s.qty, amount: s.amount });
  const mine = sales.filter((s) => s.import_id === linkId);
  if (!mine.length) return [];
  const keys = new Set(mine.flatMap((s) => looseKeys(view(s))));
  return sales.filter((s) => s.import_id !== linkId && !s.order_id && looseKeys(view(s)).some((k) => keys.has(k)));
}

/** Remove every sale the link brought in (used when unlinking, if asked). */
export async function removeLinkedSales(linkId: string) {
  const ids = (await db.list<Sale>('sales')).filter((s) => s.import_id === linkId).map((s) => s.id);
  if (ids.length) await db.remove('sales', ids);
  return ids.length;
}
