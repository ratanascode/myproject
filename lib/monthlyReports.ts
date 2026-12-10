/**
 * The three reports sent to management every month:
 *   1. Sales by brand: brands down the side, months 1–12 across (the Excel pivot "Sum of TOTAL").
 *   2. Collection: money received from customers in one month.
 *   3. Employee Claim Form: one person's expenses in one month, split by category.
 */
import type * as XLSXNS from 'xlsx';
import { MONTHS } from './utils';
import type { Sale } from './types';

export const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (ym: string) => FULL_MONTHS[+ym.slice(5, 7) - 1] || '';

// ---------- 1. sales by brand ----------
export type Basis = 'invoice' | 'date';

/** "BAI2026/11/0118" → "2026-11". Credit notes ("CN2026/11/…") work the same. */
export function invoiceMonth(invoiceNo?: string | null): string | null {
  const m = /(20\d{2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]/.exec(invoiceNo || '');
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  return `${m[1]}-${m[2].padStart(2, '0')}`;
}

/** The month a sale counts in: the month in its invoice number (like the Excel pivot's INVOICE MONTH), or its date. */
export function saleMonth(s: Sale, basis: Basis): { ym: string; fallback: boolean } {
  if (basis === 'invoice') {
    const m = invoiceMonth(s.invoice_no);
    if (m) return { ym: m, fallback: false };
    return { ym: (s.date || '').slice(0, 7), fallback: true };
  }
  return { ym: (s.date || '').slice(0, 7), fallback: false };
}

export interface Pivot {
  year: number;
  brands: string[];
  /** brand → 12 monthly sums (index 0 = January) */
  cells: Map<string, number[]>;
  rowTotal: Map<string, number>;
  colTotal: number[];
  grand: number;
  lines: number;
  /** lines whose invoice number has no month, so their sale date was used */
  fallback: number;
}

export const NO_BRAND = '(no brand)';

export function brandPivot(sales: Sale[], year: number, basis: Basis): Pivot {
  const cells = new Map<string, number[]>();
  let lines = 0, fallback = 0;
  const y = String(year);
  for (const s of sales) {
    const { ym, fallback: fb } = saleMonth(s, basis);
    if (ym.slice(0, 4) !== y) continue;
    const mi = +ym.slice(5, 7) - 1;
    if (mi < 0 || mi > 11) continue;
    const b = (s.brand || '').trim() || NO_BRAND;
    let row = cells.get(b);
    if (!row) { row = Array(12).fill(0); cells.set(b, row); }
    row[mi] += +s.amount || 0;
    lines++; if (fb) fallback++;
  }
  const brands = Array.from(cells.keys()).sort((a, b) => (a === NO_BRAND ? 1 : b === NO_BRAND ? -1 : a.localeCompare(b, 'en', { sensitivity: 'base' })));
  const rowTotal = new Map(brands.map((b) => [b, cells.get(b)!.reduce((a, v) => a + v, 0)]));
  const colTotal = Array.from({ length: 12 }, (_, i) => brands.reduce((a, b) => a + cells.get(b)![i], 0));
  return { year, brands, cells, rowTotal, colTotal, grand: colTotal.reduce((a, v) => a + v, 0), lines, fallback };
}

/** 16082.4 → "USD 16,082" (the pivot shows whole dollars). */
export const usd0 = (n: number) => (n < 0 ? '-' : '') + 'USD ' + Math.abs(Math.round(n)).toLocaleString('en-US');
/** 1234.5 → "USD 1,234.50" */
export const usd2 = (n: number) => (n < 0 ? '-' : '') + 'USD ' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------- 2. collection ----------
export interface Payment {
  id: string;
  date: string;
  customer_id?: string | null;
  customer_name?: string | null;
  amount: number;
  method?: string | null;
  invoice_no?: string | null;
  order_id?: string | null;
  note?: string | null;
  recorded_by?: string | null;
  created_at?: string;
}

// ---------- 3. employee claim form ----------
/** The category columns of the claim form, in the same order as the Excel sheet. */
export const CLAIM_CATEGORIES = ['Petrol', 'Toll & Parking', 'Entertainment', 'Staff Welfare', 'Event', 'Medical', 'Air Tickets', 'Hotel', 'Travelling Expenses', 'Office Equipment', 'Tuk Tuk Delivery', 'Others'] as const;
export type ClaimCategory = (typeof CLAIM_CATEGORIES)[number];

export interface ExpenseClaim {
  id: string;
  user_id: string;
  date: string;
  category: string;
  /** USD. For riel: amount_khr / rate (not rounded, like "=12174/4000" in the sheet) */
  amount: number;
  amount_khr?: number | null;
  rate?: number | null;
  remarks?: string | null;
  created_at?: string;
}

export const DEFAULT_CLAIM_RATE = 4000;

export function matchCategory(s: string): ClaimCategory | null {
  const k = (s || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!k) return null;
  for (const c of CLAIM_CATEGORIES) if (c.toLowerCase().replace(/[^a-z]/g, '') === k) return c;
  if (/tuktuk|delivery/.test(k)) return 'Tuk Tuk Delivery';
  if (/toll|parking/.test(k)) return 'Toll & Parking';
  if (/fuel|gas|petrol/.test(k)) return 'Petrol';
  if (/travel|grab|taxi/.test(k)) return 'Travelling Expenses';
  if (/flight|air/.test(k)) return 'Air Tickets';
  if (/hotel|room/.test(k)) return 'Hotel';
  if (/meal|dinner|lunch|entertain/.test(k)) return 'Entertainment';
  if (/welfare|staff/.test(k)) return 'Staff Welfare';
  if (/medic|doctor|clinic/.test(k)) return 'Medical';
  if (/office|equipment|stationery/.test(k)) return 'Office Equipment';
  if (/event/.test(k)) return 'Event';
  if (/other/.test(k)) return 'Others';
  return null;
}

export function claimTotals(rows: ExpenseClaim[]) {
  const by = new Map<string, number>(CLAIM_CATEGORIES.map((c) => [c, 0]));
  let total = 0;
  for (const r of rows) {
    const c = (CLAIM_CATEGORIES as readonly string[]).includes(r.category) ? r.category : 'Others';
    by.set(c, (by.get(c) || 0) + (+r.amount || 0));
    total += +r.amount || 0;
  }
  return { by, total };
}

// ---------- reading the Excel files used before ----------
/** Excel day number → "2026-11-03" (always the date shown in Excel, whatever the time zone). */
export function serialToISO(n: number) {
  return new Date(Math.round((n - 25569) * 86400000)).toISOString().slice(0, 10);
}
const MON3: Record<string, number> = Object.fromEntries(MONTHS.map((m, i) => [m.toLowerCase(), i + 1]));
/** "03-Nov-26", "3/11/2026", "2026-11-03" → "2026-11-03" (day first, as in Cambodia). */
export function textToISO(s: string): string | null {
  const t = (s || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[\s\-\/.]([A-Za-z]{3})[A-Za-z]*[\s\-\/.,]+(\d{2,4})$/.exec(t);
  if (m && MON3[m[2].toLowerCase()]) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${String(MON3[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(t);
  if (m && +m[2] <= 12) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
type Cell = XLSXNS.CellObject;
let XLSX: typeof XLSXNS; // loaded when a file is read, so the page itself stays light
async function loadXLSX() { if (!XLSX) { const m: any = await import('xlsx'); XLSX = m.default?.utils ? m.default : m; } return XLSX; }
function cellDate(c: Cell | undefined): string | null {
  if (!c) return null;
  if (c.t === 'n' && c.z && XLSX.SSF.is_date(String(c.z)) && (c.v as number) > 20000 && (c.v as number) < 80000) return serialToISO(c.v as number);
  if (c.t === 's') return textToISO(String(c.v));
  if (c.t === 'd' && c.v instanceof Date) return serialToISO((c.v.getTime() - c.v.getTimezoneOffset() * 60000) / 86400000 + 25569);
  return null;
}
const cellNum = (c: Cell | undefined): number | null => {
  if (!c) return null;
  if (c.t === 'n' && isFinite(c.v as number)) return c.v as number;
  if (c.t === 's') { const s = String(c.v).replace(/usd|\$|,|\s/gi, ''); return s && isFinite(+s) ? +s : null; }
  return null;
};
const cellText = (c: Cell | undefined) => (c && c.v != null ? String(c.w ?? c.v).trim() : '');

function readBook(buf: ArrayBuffer) {
  return XLSX.read(buf, { type: 'array', cellFormula: true, cellNF: true, cellDates: false });
}
function eachRow(ws: XLSXNS.WorkSheet, fn: (r: number, cell: (c: number) => Cell | undefined, c0: number, c1: number) => void | false) {
  if (!ws['!ref']) return;
  const R = XLSX.utils.decode_range(ws['!ref']);
  for (let r = R.s.r; r <= R.e.r; r++) {
    const cell = (c: number) => ws[XLSX.utils.encode_cell({ r, c })] as Cell | undefined;
    if (fn(r, cell, R.s.c, R.e.c) === false) break;
  }
}

export interface ImportedClaim { date: string; category: ClaimCategory; amount: number; amount_khr: number | null; rate: number | null; remarks: string }
export interface ClaimFile { employee: string; month: string; rows: ImportedClaim[]; unknownCategories: string[] }

/** Reads an Employee Claim Form like Claim_November_2026.xlsx. "=12174/4000" in Amount is read as 12,174 riel at 4,000. */
export async function parseClaimFile(buf: ArrayBuffer): Promise<ClaimFile> {
  await loadXLSX();
  const wb = readBook(buf);
  let best: ClaimFile | null = null;
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const out: ClaimFile = { employee: '', month: '', rows: [], unknownCategories: [] };
    let col: { date: number; cat: number; amt: number; rem: number } | null = null;
    eachRow(ws, (r, cell, c0, c1) => {
      const texts: string[] = [];
      for (let c = c0; c <= c1; c++) texts.push(cellText(cell(c)));
      const line = texts.join(' ');
      const emp = /employee\s*name\s*:?\s*(.+)/i.exec(line); if (emp && !out.employee) out.employee = emp[1].trim();
      const mon = /^\s*month\s*:?\s*(.+)/i.exec(line); if (mon && !out.month) out.month = mon[1].trim();
      if (!col) {
        const at = (re: RegExp) => { for (let c = c0; c <= c1; c++) if (re.test(cellText(cell(c)))) return c; return -1; };
        const d = at(/^date$/i), k = at(/^category$/i), a = at(/^amount$/i);
        if (d >= 0 && k >= 0 && a >= 0) col = { date: d, cat: k, amt: a, rem: at(/^remarks?$/i) };
        return;
      }
      if (texts.some((t) => /^total\s*:?$/i.test(t))) return false;
      const amt = cellNum(cell(col.amt));
      if (amt == null || amt === 0) return;
      const date = cellDate(cell(col.date));
      if (!date) return;
      const rawCat = cellText(cell(col.cat));
      const cat = matchCategory(rawCat);
      if (!cat && rawCat && !out.unknownCategories.includes(rawCat)) out.unknownCategories.push(rawCat);
      const f = String(cell(col.amt)?.f || '').replace(/^=/, '');
      const fx = /^\s*([\d.,]+)\s*\/\s*([\d.,]+)\s*$/.exec(f);
      const khr = fx ? +fx[1].replace(/,/g, '') : null, rate = fx ? +fx[2].replace(/,/g, '') : null;
      const rem = col.rem >= 0 ? cellText(cell(col.rem)) : '';
      out.rows.push({ date, category: cat || 'Others', amount: amt, amount_khr: khr && rate && rate > 100 ? khr : null, rate: khr && rate && rate > 100 ? rate : null, remarks: !cat && rawCat ? `${rawCat}${rem ? ' · ' + rem : ''}` : rem });
    });
    if (!best || out.rows.length > best.rows.length) best = out;
  }
  return best || { employee: '', month: '', rows: [], unknownCategories: [] };
}

export interface ImportedPayment { date: string; customer: string; amount: number; note: string }

/** Reads a collection list like November_2026_Collection.xlsx: each row with a date, a customer name and an amount. */
export async function parseCollectionFile(buf: ArrayBuffer): Promise<ImportedPayment[]> {
  await loadXLSX();
  const wb = readBook(buf);
  let best: ImportedPayment[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rows: ImportedPayment[] = [];
    eachRow(ws, (r, cell, c0, c1) => {
      let date: string | null = null, customer = '', amount: number | null = null; const extra: string[] = [];
      for (let c = c0; c <= c1; c++) {
        const x = cell(c); if (!x || x.v == null || x.v === '') continue;
        if (/^total\b/i.test(cellText(x))) return;
        if (!date) { const d = cellDate(x); if (d) { date = d; continue; } }
        if (date && !customer && x.t === 's' && cellNum(x) == null) { customer = cellText(x); continue; }
        if (customer && amount == null) { const n = cellNum(x); if (n != null) { amount = n; continue; } }
        if (customer && amount != null) extra.push(cellText(x));
      }
      if (date && customer && amount) rows.push({ date, customer, amount, note: extra.join(' · ') });
    });
    if (rows.length > best.length) best = rows;
  }
  return best;
}

/** A picked signature photo or scan → a small PNG data URL (kept in the person's settings): white paper made see-through, margins trimmed. */
export function shrinkImage(file: File, maxW = 420, maxH = 140): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      // work at a moderate size first (phone photos are huge)
      const k0 = Math.min(1, 1200 / img.width, 1200 / img.height);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k0)); c.height = Math.max(1, Math.round(img.height * k0));
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height);
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4, v = Math.min(d.data[i], d.data[i + 1], d.data[i + 2]);
        const a = v > 200 ? 0 : v > 150 ? Math.round(((200 - v) / 50) * d.data[i + 3]) : d.data[i + 3];
        d.data[i + 3] = a;
        if (a > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) { reject(new Error('The picture looks empty. Sign in dark ink on white paper and try again.')); return; }
      g.putImageData(d, 0, 0);
      const pad = 6, sx = Math.max(0, x0 - pad), sy = Math.max(0, y0 - pad), sw = Math.min(c.width - sx, x1 - x0 + 1 + pad * 2), sh = Math.min(c.height - sy, y1 - y0 + 1 + pad * 2);
      const k = Math.min(1, maxW / sw, maxH / sh);
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(sw * k)); out.height = Math.max(1, Math.round(sh * k));
      const o = out.getContext('2d')!;
      o.imageSmoothingQuality = 'high';
      o.drawImage(c, sx, sy, sw, sh, 0, 0, out.width, out.height);
      resolve(out.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a picture.')); };
    img.src = url;
  });
}
