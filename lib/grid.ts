// Spreadsheet-on-A4 model used by quotations.
export type Fmt = 'text' | 'usd' | 'khr' | 'pct' | 'num' | 'date' | 'acct' | 'n2' | 'dmy';
export type BorderW = 0 | 1 | 2;
export interface CellStyle {
  b?: boolean; i?: boolean; u?: boolean;
  font?: string; size?: number;
  ha?: 'left' | 'center' | 'right'; va?: 'top' | 'middle' | 'bottom';
  wrap?: boolean; fmt?: Fmt; shade?: string; hz?: boolean; // hz = hide zero values
  color?: string;                // text colour
  sym?: string; dp?: number;     // accounting format: currency symbol at the left (default $) and decimals (default 2)
  bt?: BorderW; br?: BorderW; bb?: BorderW; bl?: BorderW;
}
export interface Cell { v: string; s?: CellStyle }
export interface Merge { r: number; c: number; rs: number; cs: number }
export interface GridMeta {
  itemStart: number; itemEnd: number;
  col: { no: number; sku: number; name: number; unit: number; qty: number; price: number; amount: number; retail?: number };
  totalCell?: string; // "r,c"
  discountCell?: string;
  paidCell?: string;
  /** wholesale discount on every line, e.g. 30 = retail price less 30% (the DISC name in price formulas) */
  discountPct?: number;
}
export interface Grid { cols: number[]; rows: number[]; cells: Record<string, Cell>; merges: Merge[]; margin: number; meta: GridMeta }

export const key = (r: number, c: number) => `${r},${c}`;
export const colName = (c: number) => { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
export const colIndex = (s: string) => s.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
export const ref = (r: number, c: number) => colName(c) + (r + 1);

export function parseNum(v: string | undefined): number | null {
  if (v == null) return null;
  let s = String(v).trim();
  if (!s) return null;
  const isPct = s.endsWith('%');
  s = s.replace(/[$៛,%\s]|USD|KHR/gi, '');
  if (!/^-?\d*\.?\d+(e-?\d+)?$/i.test(s)) return null;
  const n = parseFloat(s);
  return isPct ? n / 100 : n;
}

// ---------- formulas ----------
type Getter = (r: number, c: number) => number;

export function evaluate(expr: string, get: Getter, names: Record<string, number> = {}): number {
  // expand SUM/AVG/MIN/MAX(range)
  let e = expr.replace(/\b(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)/gi, (_m, fn, c1, r1, c2, r2) => {
    const vals: number[] = [];
    const ca = colIndex(c1.toUpperCase()), cb = colIndex(c2.toUpperCase());
    for (let r = Math.min(+r1, +r2) - 1; r <= Math.max(+r1, +r2) - 1; r++)
      for (let c = Math.min(ca, cb); c <= Math.max(ca, cb); c++) vals.push(get(r, c));
    const f = fn.toUpperCase();
    const v = f === 'SUM' ? vals.reduce((a, b) => a + b, 0)
      : f === 'MIN' ? Math.min(...vals) : f === 'MAX' ? Math.max(...vals)
      : f === 'COUNT' ? vals.filter((x) => x !== 0).length
      : vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
    return `(${v})`;
  });
  e = e.replace(/\b([A-Z]+)(\d+)\b/gi, (m, c, r) => (names[m.toUpperCase()] !== undefined ? m : `(${get(+r - 1, colIndex(c.toUpperCase()))})`));
  e = e.replace(/\b([A-Z_]+)\b/gi, (m) => (names[m.toUpperCase()] !== undefined ? `(${names[m.toUpperCase()]})` : m));
  e = e.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
  return arith(e);
}

function arith(src: string): number {
  let i = 0;
  const s = src.replace(/\s+/g, '');
  const peek = () => s[i];
  const num = (): number => {
    if (peek() === '(') { i++; const v = add(); if (peek() === ')') i++; return v; }
    if (peek() === '-') { i++; return -num(); }
    if (peek() === '+') { i++; return num(); }
    const m = /^\d*\.?\d+(e-?\d+)?/i.exec(s.slice(i));
    if (!m) throw new Error('bad');
    i += m[0].length; return parseFloat(m[0]);
  };
  const mul = (): number => { let v = num(); while (peek() === '*' || peek() === '/') { const op = s[i++]; const b = num(); v = op === '*' ? v * b : v / b; } return v; };
  const add = (): number => { let v = mul(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const b = mul(); v = op === '+' ? v + b : v - b; } return v; };
  const v = add();
  if (i < s.length) throw new Error('bad');
  return v;
}

/** Compute every cell's numeric value (formulas resolved, with cycle guard). */
export function computeAll(g: Grid, names: Record<string, number>) {
  names = { DISC: (g.meta?.discountPct || 0) / 100, ...names };
  const memo = new Map<string, number>();
  const errs = new Set<string>();
  const visiting = new Set<string>();
  const get = (r: number, c: number): number => {
    const k = key(r, c);
    if (memo.has(k)) return memo.get(k)!;
    const cell = g.cells[k];
    if (!cell || !cell.v) return 0;
    let v = 0;
    if (cell.v.startsWith('=')) {
      if (visiting.has(k)) { errs.add(k); return 0; }
      visiting.add(k);
      try { v = evaluate(cell.v.slice(1), get, names); if (!isFinite(v)) v = 0; } catch { errs.add(k); v = 0; }
      visiting.delete(k);
    } else v = parseNum(cell.v) ?? 0;
    memo.set(k, v);
    return v;
  };
  return { get, errs };
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatValue(raw: string, num: number | null, fmt: Fmt | undefined, dp?: number) {
  if (fmt === 'dmy') { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw); return m ? `${m[3]}-${MON[+m[2] - 1]}-${m[1]}` : raw; }
  if (fmt === 'acct' && num !== null && Math.abs(num) >= 0.005) return num.toLocaleString('en-US', { minimumFractionDigits: dp ?? 2, maximumFractionDigits: dp ?? 2 });
  if (!fmt || fmt === 'text') return raw.startsWith('=') ? (num ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) : raw;
  if (num === null) return raw;
  if (fmt === 'usd') return '$' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (fmt === 'khr') return '៛' + Math.round(num).toLocaleString('en-US');
  if (fmt === 'pct') return (num * 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%';
  if (fmt === 'num') return num.toLocaleString('en-US', { maximumFractionDigits: 4 });
  if (fmt === 'date') return raw;
  if (fmt === 'n2') return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (fmt === 'acct') return Math.abs(num) < 0.005 ? '-' : num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return raw;
}

// ---------- structural edits ----------
function shiftRefs(f: string, axis: 'r' | 'c', at: number, delta: number) {
  return f.replace(/\b([A-Z]+)(\d+)\b/g, (m, c, r) => {
    let ci = colIndex(c), ri = +r - 1;
    if (axis === 'r' && ri >= at) ri = Math.max(0, ri + delta);
    if (axis === 'c' && ci >= at) ci = Math.max(0, ci + delta);
    return colName(ci) + (ri + 1);
  });
}

export function insertRow(g: Grid, at: number, height?: number): Grid {
  const cells: Record<string, Cell> = {};
  for (const [k, cell] of Object.entries(g.cells)) {
    const [r, c] = k.split(',').map(Number);
    const nc = cell.v.startsWith('=') ? { ...cell, v: shiftRefs(cell.v, 'r', at, 1) } : cell;
    cells[key(r >= at ? r + 1 : r, c)] = nc;
  }
  // copy style of row above for nice continuation
  if (at > 0) for (let c = 0; c < g.cols.length; c++) {
    const above = cells[key(at - 1, c)];
    if (above?.s) cells[key(at, c)] = { v: '', s: { ...above.s } };
  }
  const rows = [...g.rows]; rows.splice(at, 0, height ?? g.rows[Math.max(0, at - 1)] ?? 7);
  const merges = g.merges.map((m) => m.r >= at ? { ...m, r: m.r + 1 } : m.r + m.rs > at ? { ...m, rs: m.rs + 1 } : m);
  const meta = adjustMeta(g.meta, 'r', at, 1);
  return { ...g, cells, rows, merges, meta };
}

export function deleteRow(g: Grid, at: number): Grid {
  if (g.rows.length <= 1) return g;
  const cells: Record<string, Cell> = {};
  for (const [k, cell] of Object.entries(g.cells)) {
    const [r, c] = k.split(',').map(Number);
    if (r === at) continue;
    // a range that ends on the deleted row now ends on the row above it, e.g. SUM(G12:G25) without row 25 → SUM(G12:G24)
    const trimmed = cell.v.startsWith('=') ? cell.v.replace(/([A-Z]+)(\d+):([A-Z]+)(\d+)/g, (m, c1, r1, c2, r2) => (+r2 - 1 === at && +r1 - 1 < at ? `${c1}${r1}:${c2}${at}` : m)) : cell.v;
    const nc = trimmed.startsWith('=') ? { ...cell, v: shiftRefs(trimmed, 'r', at + 1, -1) } : cell;
    cells[key(r > at ? r - 1 : r, c)] = nc;
  }
  const rows = [...g.rows]; rows.splice(at, 1);
  const merges = g.merges
    .filter((m) => !(m.r === at && m.rs === 1))
    .map((m) => m.r > at ? { ...m, r: m.r - 1 } : m.r + m.rs > at ? { ...m, rs: m.rs - 1 } : m);
  return { ...g, cells, rows, merges, meta: adjustMeta(g.meta, 'r', at, -1) };
}

export function insertCol(g: Grid, at: number): Grid {
  const cells: Record<string, Cell> = {};
  for (const [k, cell] of Object.entries(g.cells)) {
    const [r, c] = k.split(',').map(Number);
    const nc = cell.v.startsWith('=') ? { ...cell, v: shiftRefs(cell.v, 'c', at, 1) } : cell;
    cells[key(r, c >= at ? c + 1 : c)] = nc;
  }
  const cols = [...g.cols];
  // keep page width: take width from the widest column
  const w = 15; const widest = cols.indexOf(Math.max(...cols));
  cols[widest] = Math.max(8, cols[widest] - w);
  cols.splice(at, 0, w);
  const merges = g.merges.map((m) => m.c >= at ? { ...m, c: m.c + 1 } : m.c + m.cs > at ? { ...m, cs: m.cs + 1 } : m);
  return { ...g, cells, cols, merges, meta: adjustMeta(g.meta, 'c', at, 1) };
}

export function deleteCol(g: Grid, at: number): Grid {
  if (g.cols.length <= 1) return g;
  const cells: Record<string, Cell> = {};
  for (const [k, cell] of Object.entries(g.cells)) {
    const [r, c] = k.split(',').map(Number);
    if (c === at) continue;
    const nc = cell.v.startsWith('=') ? { ...cell, v: shiftRefs(cell.v, 'c', at + 1, -1) } : cell;
    cells[key(r, c > at ? c - 1 : c)] = nc;
  }
  const cols = [...g.cols]; const w = cols.splice(at, 1)[0];
  cols[Math.max(0, at - 1)] += w;
  const merges = g.merges
    .filter((m) => !(m.c === at && m.cs === 1))
    .map((m) => m.c > at ? { ...m, c: m.c - 1 } : m.c + m.cs > at ? { ...m, cs: m.cs - 1 } : m);
  return { ...g, cells, cols, merges, meta: adjustMeta(g.meta, 'c', at, -1) };
}

function adjustMeta(m: GridMeta, axis: 'r' | 'c', at: number, d: number): GridMeta {
  const n = { ...m, col: { ...m.col } };
  if (axis === 'r') {
    if (n.itemStart >= at + (d < 0 ? 1 : 0)) n.itemStart += d;
    if (n.itemEnd >= at) n.itemEnd += d;
    if (n.itemEnd < n.itemStart) n.itemEnd = n.itemStart;
  } else {
    (Object.keys(n.col) as (keyof GridMeta['col'])[]).forEach((k) => { if (n.col[k] >= at + (d < 0 ? 1 : 0)) n.col[k] += d; });
  }
  if (n.totalCell) {
    const [r, c] = n.totalCell.split(',').map(Number);
    if (axis === 'r' && r >= at) n.totalCell = key(r + d, c);
    if (axis === 'c' && c >= at) n.totalCell = key(r, c + d);
  }
  return n;
}

/** Find merge that covers (r,c). */
export function mergeAt(g: Grid, r: number, c: number) {
  return g.merges.find((m) => r >= m.r && r < m.r + m.rs && c >= m.c && c < m.c + m.cs);
}

// ---------- default quotation template ----------
export interface TemplateInfo {
  company: { name: string; address: string; phone: string; email: string; tagline?: string };
  number: string; date: string; validUntil: string;
  customer?: { name: string; company?: string; contact_person?: string; phone?: string; address?: string };
  salesPerson?: string;
  terms: string[];
  footer: string;
  vatPct: number;
  itemRows?: number;
  /** document title, e.g. INVOICE (default QUOTATION) */
  title?: string; kmTitle?: string;
  /** reference lines under No./Date, e.g. [['Due date', '2026-12-31'], ['Order No.', 'SO-…']] */
  refs?: [string, string][];
  /** false = delivery note (quantities only, no prices) */
  prices?: boolean;
  discount?: number;
  /** invoice: amount already paid → adds Paid and Balance due rows */
  paid?: number;
  signLeft?: string; signRight?: string;
}

export function buildTemplate(t: TemplateInfo): Grid {
  const cols = [10, 26, 64, 15, 15, 25, 35]; // = 190mm
  const rows: number[] = [];
  const cells: Record<string, Cell> = {};
  const merges: Merge[] = [];
  let r = 0;
  const set = (c: number, v: string, s: CellStyle = {}) => (cells[key(r, c)] = { v, s });
  const merge = (c: number, cs: number, rs = 1) => merges.push({ r, c, rs, cs });
  const row = (h = 6.5) => { rows.push(h); r++; };

  // header
  set(0, t.company.name, { b: true, size: 16, va: 'bottom' }); merge(0, 4);
  set(4, t.title || 'QUOTATION', { b: true, size: 18, ha: 'right', va: 'bottom' }); merge(4, 3); row(11);
  set(0, t.company.tagline || '', { size: 8, i: true }); merge(0, 4);
  set(4, t.kmTitle ?? 'សម្រង់តម្លៃ', { size: 10, ha: 'right' }); merge(4, 3); row(6);
  set(0, t.company.address, { size: 8, wrap: true }); merge(0, 3);
  set(3, 'No.', { size: 9, ha: 'right' }); merge(3, 2); set(5, t.number, { size: 9, b: true, ha: 'right' }); merge(5, 2); row(6);
  set(0, `Tel: ${t.company.phone}   Email: ${t.company.email}`, { size: 8 }); merge(0, 3);
  set(3, 'Date', { size: 9, ha: 'right' }); merge(3, 2); set(5, t.date, { size: 9, ha: 'right', fmt: 'date' }); merge(5, 2); row(6);
  const refs = t.refs ?? [['Valid until', t.validUntil]];
  refs.forEach(([label, value], i) => {
    set(3, label, { size: 9, ha: 'right' }); merge(3, 2); set(5, value, { size: 9, ha: 'right', fmt: 'date' }); merge(5, 2);
    if (i === refs.length - 1) for (let c = 0; c < 7; c++) cells[key(r, c)] = { ...(cells[key(r, c)] || { v: '' }), s: { ...(cells[key(r, c)]?.s || {}), bb: 2 } };
    merge(0, 3); row(6);
  });
  row(4);
  // bill to
  set(0, 'BILL TO / ជូនចំពោះ', { b: true, size: 8, shade: '#e5e5e5', bt: 1, bb: 1, bl: 1, br: 1 }); merge(0, 4);
  set(4, 'SALES PERSON / អ្នកលក់', { b: true, size: 8, shade: '#e5e5e5', bt: 1, bb: 1, bl: 1, br: 1 }); merge(4, 3); row(6);
  set(0, t.customer?.name || '', { b: true, size: 10, bl: 1, br: 1 }); merge(0, 4);
  set(4, t.salesPerson || '', { size: 9, bl: 1, br: 1 }); merge(4, 3); row(6);
  set(0, [t.customer?.company && t.customer.company !== t.customer.name ? t.customer.company : '', t.customer?.contact_person ? `Attn: ${t.customer.contact_person}` : ''].filter(Boolean).join(' · '), { size: 9, bl: 1, br: 1 }); merge(0, 4); set(4, '', { bl: 1, br: 1 }); merge(4, 3); row(5.5);
  set(0, t.customer?.phone ? 'Tel: ' + t.customer.phone : '', { size: 9, bl: 1, br: 1 }); merge(0, 4); set(4, '', { bl: 1, br: 1 }); merge(4, 3); row(5.5);
  set(0, t.customer?.address || '', { size: 9, wrap: true, bl: 1, br: 1, bb: 1 }); merge(0, 4); set(4, '', { bl: 1, br: 1, bb: 1 }); merge(4, 3); row(9);
  row(4);
  if (t.prices === false) return finishDeliveryNote(t, { cols, rows, cells, merges, r });
  // table header
  const hdr = ['No.', 'Code', 'Description / ការពិពណ៌នា', 'Unit', 'Qty', 'Unit Price', 'Amount (USD)'];
  hdr.forEach((h, c) => set(c, h, { b: true, size: 8, ha: c === 2 ? 'left' : 'center', va: 'middle', shade: '#d4d4d4', bt: 1, bb: 1, bl: 1, br: 1, wrap: true }));
  row(8);
  const itemStart = r;
  const n = t.itemRows ?? 12;
  for (let i = 0; i < n; i++) {
    const b = { bl: 1, br: 1, bb: 1 } as CellStyle;
    set(0, '', { ...b, ha: 'center', size: 9 });
    set(1, '', { ...b, size: 8 });
    set(2, '', { ...b, size: 9, wrap: true });
    set(3, '', { ...b, ha: 'center', size: 9 });
    set(4, '', { ...b, ha: 'right', size: 9, fmt: 'num' });
    set(5, '', { ...b, ha: 'right', size: 9, fmt: 'usd' });
    set(6, `=${ref(r, 4)}*${ref(r, 5)}`, { ...b, ha: 'right', size: 9, fmt: 'usd', hz: true });
    row(6.5);
  }
  const itemEnd = r - 1;
  const lab = (text: string, s: CellStyle = {}) => { set(3, text, { ha: 'right', size: 9, ...s }); merge(3, 3); };
  lab('Subtotal / សរុបរង'); set(6, `=SUM(${ref(itemStart, 6)}:${ref(itemEnd, 6)})`, { ha: 'right', fmt: 'usd', size: 9, bl: 1, br: 1, bb: 1 });
  const sub = r; row(6.5);
  lab('Discount / បញ្ចុះតម្លៃ'); set(6, String(t.discount ?? 0), { ha: 'right', fmt: 'usd', size: 9, bl: 1, br: 1, bb: 1 }); const disc = r; row(6.5);
  lab(`VAT ${t.vatPct}% / អាករ`); set(6, `=(${ref(sub, 6)}-${ref(disc, 6)})*${t.vatPct}%`, { ha: 'right', fmt: 'usd', size: 9, bl: 1, br: 1, bb: 1 }); const vat = r; row(6.5);
  lab('TOTAL (USD) / សរុប', { b: true, size: 10 }); set(6, `=${ref(sub, 6)}-${ref(disc, 6)}+${ref(vat, 6)}`, { b: true, ha: 'right', fmt: 'usd', size: 10, shade: '#e5e5e5', bt: 2, bb: 2, bl: 2, br: 2 });
  const tot = r; row(7.5);
  lab('TOTAL (KHR) / សរុបជារៀល', { size: 9 }); set(6, `=${ref(tot, 6)}*RATE`, { ha: 'right', fmt: 'khr', size: 9, bl: 1, br: 1, bb: 1 }); row(6.5);
  let paidCell: string | undefined;
  if (t.paid !== undefined) {
    lab('Paid / បានបង់'); set(6, String(t.paid), { ha: 'right', fmt: 'usd', size: 9, bl: 1, br: 1, bb: 1 }); paidCell = key(r, 6); const pr = r; row(6.5);
    lab('BALANCE DUE / នៅខ្វះ', { b: true, size: 10 }); set(6, `=${ref(tot, 6)}-${ref(pr, 6)}`, { b: true, ha: 'right', fmt: 'usd', size: 10, bt: 2, bb: 2, bl: 2, br: 2 }); row(7.5);
  }
  set(3, '', {}); merge(3, 3); set(6, '', { size: 7, ha: 'right', i: true });
  cells[key(r, 3)] = { v: 'Exchange rate: 1 USD = ', s: { size: 7, ha: 'right', i: true } };
  cells[key(r, 6)] = { v: '=RATE', s: { size: 7, ha: 'right', i: true, fmt: 'khr' } }; row(5);
  row(3);
  set(0, 'TERMS & CONDITIONS / លក្ខខណ្ឌ', { b: true, size: 8, bb: 1 }); merge(0, 7); row(6);
  t.terms.forEach((line) => { set(0, line, { size: 8, wrap: true }); merge(0, 7); row(5); });
  row(8);
  set(0, t.signLeft || 'Prepared by / រៀបចំដោយ', { size: 8, ha: 'center' }); merge(0, 3);
  set(4, t.signRight || 'Customer acceptance / ការយល់ព្រម', { size: 8, ha: 'center' }); merge(4, 3); row(6);
  row(14);
  set(0, '________________________', { size: 8, ha: 'center' }); merge(0, 3);
  set(4, '________________________', { size: 8, ha: 'center' }); merge(4, 3); row(6);
  set(0, 'Name / Date', { size: 7, ha: 'center' }); merge(0, 3); set(4, 'Name / Signature / Date', { size: 7, ha: 'center' }); merge(4, 3); row(5);
  row(4);
  set(0, t.footer, { size: 8, ha: 'center', i: true, bt: 1 }); merge(0, 7); row(7);

  return {
    cols, rows, cells, merges, margin: 10,
    meta: { itemStart, itemEnd, col: { no: 0, sku: 1, name: 2, unit: 3, qty: 4, price: 5, amount: 6 }, totalCell: key(tot, 6), discountCell: key(disc, 6), paidCell },
  };
}

/** A line's unit price from a retail price: the quotation's discount % comes off (=27.56*(1-DISC)). */
export const retailPrice = (n: number) => `=${+(+n || 0).toFixed(4)}*(1-DISC)`;

/**
 * Set the same discount % on every line of a quotation. The first time, prices already on the page (from the
 * price list) are taken as retail prices; prices typed in by hand later are used as they are.
 */
export function setLineDiscount(g: Grid, pct: number): Grid {
  const cells = { ...g.cells };
  const { itemStart, itemEnd, col } = g.meta;
  if (g.meta.discountPct === undefined && col.price >= 0)
    for (let r = itemStart; r <= itemEnd; r++) {
      const c = cells[key(r, col.price)];
      const n = c?.v && !c.v.startsWith('=') ? parseNum(c.v) : null;
      if (n != null) cells[key(r, col.price)] = { ...c, v: retailPrice(n) };
    }
  return { ...g, cells, meta: { ...g.meta, discountPct: Math.max(0, Math.min(100, +pct || 0)) } };
}

/** A quotation's lines with their retail price (before the discount), to move them to another design. */
export function linesWithRetail(g: Grid, rate: number) {
  const { get } = computeAll(g, { RATE: rate });
  const { col, itemStart, itemEnd } = g.meta, d = (g.meta.discountPct || 0) / 100;
  const out: { sku: string; name: string; unit: string; qty: number; price: number; retail: number }[] = [];
  for (let r = itemStart; r <= itemEnd; r++) {
    const v = (c: number) => (c >= 0 ? g.cells[key(r, c)]?.v || '' : '');
    if (!v(col.name) && !v(col.sku)) continue;
    const price = col.price >= 0 ? get(r, col.price) : 0;
    const raw = v(col.price), m = /^=\s*(-?[\d.]+)\s*\*\s*\(1-DISC\)\s*$/i.exec(raw);
    const retail = col.retail !== undefined && col.retail >= 0 ? get(r, col.retail) : m ? +m[1] : g.meta.discountPct === undefined || d >= 1 ? price : price / (1 - d);
    out.push({ sku: v(col.sku), name: v(col.name), unit: v(col.unit), qty: get(r, col.qty), price, retail: +retail.toFixed(4) });
  }
  return out;
}

/** Put product lines into item rows (used when creating a quotation programmatically). */
/** Add item rows until there are `count` of them (same look, formulas and merged cells as the row above). */
export function growItems(g: Grid, count: number): Grid {
  while (g.meta.itemEnd - g.meta.itemStart + 1 < count) {
    const at = g.meta.itemEnd;
    g = insertRow(g, at);
    const merges = [...g.merges, ...g.merges.filter((m) => m.r === at - 1 && m.rs === 1).map((m) => ({ ...m, r: at }))];
    const cells = { ...g.cells }, { col } = g.meta;
    const set = (c: number, v: string) => { if (c >= 0) cells[key(at, c)] = { v, s: cells[key(at, c)]?.s }; };
    if (col.retail !== undefined && col.retail >= 0) set(col.price, `=${ref(at, col.retail)}*(1-DISC)`);
    if (col.amount >= 0 && col.price >= 0) set(col.amount, `=${ref(at, col.qty)}*${ref(at, col.price)}`);
    g = { ...g, cells, merges };
  }
  return g;
}

export function fillItems(g: Grid, items: { sku: string; name: string; unit: string; qty: number; price: number; priceCell?: string; retail?: number }[]) {
  g = growItems(g, items.length);
  const cells = { ...g.cells };
  const { col } = g.meta;
  items.forEach((it, i) => {
    const r = g.meta.itemStart + i; if (r > g.meta.itemEnd) return;
    const put = (c: number, v: string) => { if (c >= 0) cells[key(r, c)] = { v, s: cells[key(r, c)]?.s }; };
    put(col.no, String(i + 1)); put(col.sku, it.sku); put(col.name, it.name); put(col.unit, it.unit); put(col.qty, String(it.qty));
    if (col.retail !== undefined && col.retail >= 0) { put(col.retail, String(it.retail ?? it.price)); put(col.price, `=${ref(r, col.retail)}*(1-DISC)`); }
    else put(col.price, it.priceCell ?? (it.retail !== undefined ? retailPrice(it.retail) : retailPrice(it.price)));
  });
  return { ...g, cells };
}

export function readItems(g: Grid, rate: number) {
  const { get } = computeAll(g, { RATE: rate });
  const items: { sku: string; name: string; unit: string; qty: number; price: number; amount: number }[] = [];
  for (let r = g.meta.itemStart; r <= g.meta.itemEnd; r++) {
    const v = (c: number) => (c >= 0 ? g.cells[key(r, c)]?.v || '' : '');
    const name = v(g.meta.col.name), sku = v(g.meta.col.sku);
    const qty = get(r, g.meta.col.qty), price = g.meta.col.price >= 0 ? get(r, g.meta.col.price) : 0;
    if (!name && !sku) continue;
    items.push({ sku, name, unit: v(g.meta.col.unit), qty, price, amount: (g.meta.col.amount >= 0 ? get(r, g.meta.col.amount) : 0) || qty * price });
  }
  let total = 0;
  if (g.meta.totalCell) { const [r, c] = g.meta.totalCell.split(',').map(Number); total = get(r, c); }
  else total = items.reduce((a, b) => a + b.amount, 0);
  return { items, total };
}


// ---------- delivery note (quantities, no prices) ----------
function finishDeliveryNote(t: TemplateInfo, b: { cols: number[]; rows: number[]; cells: Record<string, Cell>; merges: Merge[]; r: number }): Grid {
  // same 7 columns so the header above lines up: No | Code | Description | Unit | Qty | Received | Remark
  const { cols, rows, cells, merges } = b; let r = b.r;
  const set = (c: number, v: string, s: CellStyle = {}) => (cells[key(r, c)] = { v, s });
  const merge = (c: number, cs: number, rs = 1) => merges.push({ r, c, rs, cs });
  const row = (h = 6.5) => { rows.push(h); r++; };
  const hdr = ['No.', 'Code', 'Description / ការពិពណ៌នា', 'Unit', 'Qty', 'Received', 'Remark / ផ្សេងៗ'];
  hdr.forEach((h, c) => set(c, h, { b: true, size: 8, ha: c === 2 ? 'left' : 'center', va: 'middle', shade: '#d4d4d4', bt: 1, bb: 1, bl: 1, br: 1, wrap: true }));
  row(8);
  const itemStart = r;
  for (let i = 0; i < (t.itemRows ?? 12); i++) {
    const bd = { bl: 1, br: 1, bb: 1 } as CellStyle;
    set(0, '', { ...bd, ha: 'center', size: 9 }); set(1, '', { ...bd, size: 8 }); set(2, '', { ...bd, size: 9, wrap: true });
    set(3, '', { ...bd, ha: 'center', size: 9 }); set(4, '', { ...bd, ha: 'right', size: 9, fmt: 'num' });
    set(5, '', { ...bd, ha: 'right', size: 9 }); set(6, '', { ...bd, size: 8 });
    row(6.5);
  }
  const itemEnd = r - 1;
  set(0, 'Total quantity / បរិមាណសរុប', { ha: 'right', size: 9, b: true }); merge(0, 4);
  set(4, `=SUM(${ref(itemStart, 4)}:${ref(itemEnd, 4)})`, { b: true, ha: 'right', fmt: 'num', size: 9, bt: 2, bb: 2, bl: 2, br: 2 }); row(7.5);
  row(4);
  set(0, 'Please check the goods on delivery. Report missing or damaged items within 24 hours. / សូមពិនិត្យទំនិញពេលទទួល', { size: 8, wrap: true, i: true }); merge(0, 7); row(9);
  row(6);
  set(0, t.signLeft || 'Delivered by / អ្នកដឹកជញ្ជូន', { size: 8, ha: 'center' }); merge(0, 3);
  set(4, t.signRight || 'Received by / អ្នកទទួល', { size: 8, ha: 'center' }); merge(4, 3); row(6);
  row(16);
  set(0, '________________________', { size: 8, ha: 'center' }); merge(0, 3); set(4, '________________________', { size: 8, ha: 'center' }); merge(4, 3); row(6);
  set(0, 'Name / Date', { size: 7, ha: 'center' }); merge(0, 3); set(4, 'Name / Signature / Date', { size: 7, ha: 'center' }); merge(4, 3); row(5);
  row(4);
  set(0, t.footer, { size: 8, ha: 'center', i: true, bt: 1 }); merge(0, 7); row(7);
  return { cols, rows, cells, merges, margin: 10, meta: { itemStart, itemEnd, col: { no: 0, sku: 1, name: 2, unit: 3, qty: 4, price: -1, amount: -1 } } };
}

// ---------- receipt ----------
export interface ReceiptInfo {
  company: TemplateInfo['company']; number: string; date: string;
  customer?: TemplateInfo['customer']; amount: number; method: string; forDoc: string;
  invoiceTotal: number; paidBefore: number; footer: string;
}
export function buildReceipt(t: ReceiptInfo): Grid {
  const cols = [45, 50, 45, 50]; // 190mm
  const rows: number[] = []; const cells: Record<string, Cell> = {}; const merges: Merge[] = [];
  let r = 0;
  const set = (c: number, v: string, s: CellStyle = {}) => (cells[key(r, c)] = { v, s });
  const merge = (c: number, cs: number) => merges.push({ r, c, rs: 1, cs });
  const row = (h = 7) => { rows.push(h); r++; };
  const line = (label: string, value: string, s: CellStyle = {}) => { set(0, label, { size: 9, va: 'middle' }); set(1, value, { size: 10, bb: 1, ...s }); merge(1, 3); row(8); };
  set(0, t.company.name, { b: true, size: 16, va: 'bottom' }); merge(0, 2); set(2, 'RECEIPT', { b: true, size: 18, ha: 'right', va: 'bottom' }); merge(2, 2); row(11);
  set(0, t.company.address, { size: 8, wrap: true }); merge(0, 2); set(2, 'បង្កាន់ដៃទទួលប្រាក់', { size: 10, ha: 'right' }); merge(2, 2); row(7);
  set(0, `Tel: ${t.company.phone}   Email: ${t.company.email}`, { size: 8 }); merge(0, 2);
  set(2, 'No.', { size: 9, ha: 'right' }); set(3, t.number, { size: 9, b: true, ha: 'right' }); row(6);
  for (let c = 0; c < 4; c++) cells[key(r, c)] = { v: '', s: { bb: 2 } };
  set(2, 'Date', { size: 9, ha: 'right', bb: 2 }); set(3, t.date, { size: 9, ha: 'right', fmt: 'date', bb: 2 }); merge(0, 2); row(6);
  row(8);
  line('Received from / ទទួលពី', t.customer?.name || '', { b: true });
  line('Company / ក្រុមហ៊ុន', t.customer?.company || '');
  line('For / សម្រាប់', t.forDoc);
  line('Payment method / វិធីបង់', t.method);
  row(6);
  set(0, 'AMOUNT RECEIVED (USD) / ចំនួនទឹកប្រាក់', { b: true, size: 10, va: 'middle' }); merge(0, 2);
  set(2, String(t.amount), { b: true, size: 16, ha: 'right', fmt: 'usd', shade: '#e5e5e5', bt: 2, bb: 2, bl: 2, br: 2 }); merge(2, 2); const amt = r; row(13);
  set(0, 'In riel / ជាប្រាក់រៀល', { size: 9 }); merge(0, 2); set(2, `=${ref(amt, 2)}*RATE`, { size: 10, ha: 'right', fmt: 'khr' }); merge(2, 2); row(8);
  set(0, 'Exchange rate: 1 USD =', { size: 7, i: true }); merge(0, 2); set(2, '=RATE', { size: 7, i: true, ha: 'right', fmt: 'khr' }); merge(2, 2); row(6);
  row(6);
  set(0, 'Invoice total / សរុបវិក្កយបត្រ', { size: 9 }); merge(0, 2); set(2, String(t.invoiceTotal), { size: 9, ha: 'right', fmt: 'usd' }); merge(2, 2); const it = r; row(7);
  set(0, 'Paid before / បានបង់មុន', { size: 9 }); merge(0, 2); set(2, String(t.paidBefore), { size: 9, ha: 'right', fmt: 'usd' }); merge(2, 2); const pb = r; row(7);
  set(0, 'This payment / ការបង់លើកនេះ', { size: 9 }); merge(0, 2); set(2, `=${ref(amt, 2)}`, { size: 9, ha: 'right', fmt: 'usd' }); merge(2, 2); row(7);
  set(0, 'Balance remaining / នៅខ្វះ', { b: true, size: 10 }); merge(0, 2); set(2, `=${ref(it, 2)}-${ref(pb, 2)}-${ref(amt, 2)}`, { b: true, size: 10, ha: 'right', fmt: 'usd', bt: 1 }); merge(2, 2); row(8);
  row(20);
  set(0, 'Paid by / អ្នកបង់', { size: 8, ha: 'center' }); merge(0, 2); set(2, 'Received by / អ្នកទទួល', { size: 8, ha: 'center' }); merge(2, 2); row(6);
  row(16);
  set(0, '________________________', { size: 8, ha: 'center' }); merge(0, 2); set(2, '________________________', { size: 8, ha: 'center' }); merge(2, 2); row(6);
  row(10);
  set(0, t.footer, { size: 8, ha: 'center', i: true, bt: 1 }); merge(0, 4); row(7);
  return { cols, rows, cells, merges, margin: 10, meta: { itemStart: r + 100, itemEnd: r + 99, col: { no: -1, sku: -1, name: -1, unit: -1, qty: -1, price: -1, amount: -1 }, totalCell: key(amt, 2) } };
}

// ---------- saved layouts ----------
// A layout is a document grid with its details swapped for {{tokens}} and the item rows emptied.
export type LayoutValues = Record<string, string>;
const TOKENS = ['number', 'date', 'ref1', 'ref2', 'customer.name', 'customer.line2', 'customer.company', 'customer.contact', 'customer.address', 'sales_person'];

export function toLayout(g: Grid, v: LayoutValues): Grid {
  const cells: Record<string, Cell> = {};
  for (const [k, c] of Object.entries(g.cells)) {
    let val = c.v;
    if (val && !val.startsWith('=')) {
      for (const t of TOKENS) if (v[t] && val === v[t]) { val = `{{${t}}}`; break; }
      if (v['customer.phone'] && val === 'Tel: ' + v['customer.phone']) val = 'Tel: {{customer.phone}}';
    }
    cells[k] = { ...c, v: val };
  }
  const { itemStart, itemEnd, col } = g.meta;
  for (let r = itemStart; r <= itemEnd; r++) for (const c of [col.no, col.sku, col.name, col.unit, col.qty, ...(col.retail !== undefined && col.retail >= 0 ? [col.retail] : [col.price])])
    if (c >= 0 && cells[key(r, c)]) cells[key(r, c)] = { ...cells[key(r, c)], v: '' };
  if (g.meta.discountCell && cells[g.meta.discountCell]) cells[g.meta.discountCell] = { ...cells[g.meta.discountCell], v: '{{discount}}' };
  if (g.meta.paidCell && cells[g.meta.paidCell]) cells[g.meta.paidCell] = { ...cells[g.meta.paidCell], v: '{{paid}}' };
  return { ...g, cells };
}

export function fromLayout(layout: Grid, v: LayoutValues): Grid {
  const cells: Record<string, Cell> = {};
  for (const [k, c] of Object.entries(layout.cells)) cells[k] = { ...c, v: c.v.replace(/\{\{([\w.]+)\}\}/g, (_m, t) => v[t] ?? '') };
  return JSON.parse(JSON.stringify({ ...layout, cells }));
}
