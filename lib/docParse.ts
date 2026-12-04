'use client';
import { extractPdfRows, PdfRow } from './pdfTable';
import type { Customer, Product } from './types';

/**
 * Reads a quotation or invoice PDF (your own past documents) and guesses the number, date, customer,
 * line items and totals. Everything it finds is shown for checking before anything is saved.
 */
export interface ParsedItem { sku: string; name: string; unit: string; qty: number; price: number; amount: number; brand: string }
export interface ParsedDoc {
  kind: 'quotation' | 'invoice';
  number: string; date: string;
  customerText: string; customerId: string | null;
  items: ParsedItem[];
  subtotal: number | null; vat: number | null; discount: number | null; total: number | null;
  usedOcr: boolean; lines: string[];
}

const num = (s: string): number | null => {
  const t = String(s || '').replace(/[$៛,\s]/g, '').replace(/USD|KHR|riel/gi, '');
  if (!/^-?\(?\d+(\.\d+)?\)?$/.test(t)) return null;
  return parseFloat(t.replace(/[()]/g, ''));
};
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-04", "04/12/2026" (day first, as used in Cambodia), "4-Dec-2026", "December 4, 2026" */
export function parseDate(s: string): string | null {
  let m = s.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/);
  if (m) { let d = +m[1], mo = +m[2]; if (mo > 12 && d <= 12) [d, mo] = [mo, d]; const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${pad(mo)}-${pad(d)}`; }
  m = s.match(/\b(\d{1,2})[\s\-/.]*([A-Za-z]{3,9})[\s\-/.,]*(20\d{2})\b/);
  if (m && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) return `${m[3]}-${pad(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1)}-${pad(+m[1])}`;
  m = s.match(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(20\d{2})\b/);
  if (m && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) return `${m[3]}-${pad(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1)}-${pad(+m[2])}`;
  return null;
}

const norm = (s: string) => s.toLowerCase().replace(/co\.?,?\s*ltd\.?|company|limited|\(.*?\)|[^a-z0-9ក-៿]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Best matching customer for a name found on the PDF (or null). */
export function matchCustomer(text: string, customers: Customer[]): Customer | null {
  const t = norm(text); if (!t) return null;
  let best: { c: Customer; s: number } | null = null;
  for (const c of customers) {
    for (const n of [c.name, c.company].filter(Boolean) as string[]) {
      const k = norm(n); if (!k) continue;
      let s = 0;
      if (k === t) s = 1;
      else if (t.includes(k) || k.includes(t)) s = 0.85 * Math.min(k.length, t.length) / Math.max(k.length, t.length) + 0.1;
      else { const a = new Set(k.split(' ')), b = t.split(' '); const hit = b.filter((w) => w.length > 1 && a.has(w)).length; s = hit / Math.max(a.size, b.length) * 0.8; }
      if (!best || s > best.s) best = { c, s };
    }
  }
  return best && best.s >= 0.45 ? best.c : null;
}

const HEAD: Record<string, RegExp> = {
  no: /^(no\.?|#|n°|ល\.?រ|item\s*no)$/i,
  sku: /code|sku|item\s*#|ref|លេខកូដ|កូដ/i,
  name: /desc|product|item|particular|name|goods|ការពិពណ៌នា|ឈ្មោះ|មុខទំនិញ/i,
  unit: /^unit$|uom|ឯកតា/i,
  qty: /qty|quantity|q'?ty|pcs|ចំនួន|បរិមាណ/i,
  price: /price|rate|unit\s*cost|តម្លៃ\s*ឯកតា|តម្លៃរាយ/i,
  amount: /amount|total|line\s*total|សរុប|ទឹកប្រាក់/i,
};

export async function parseDocPdf(file: File, d: { customers: Customer[]; products: Product[]; defaultBrand: string }, progress: (m: string) => void): Promise<ParsedDoc> {
  const { rows, usedOcr } = await extractPdfRows(file, { ocr: 'auto', ocrLang: 'eng' }, progress);
  const lines = rows.map((r) => r.cells.filter(Boolean).join('  ')).filter(Boolean);
  const all = lines.join('\n');
  const kind: ParsedDoc['kind'] = /invoice|វិក្កយបត្រ|receipt/i.test(all) && !/quotation|សម្រង់/i.test(all.slice(0, 600)) ? 'invoice' : /quotation|quote|សម្រង់/i.test(all) ? 'quotation' : 'invoice';

  // number: after a "No." label, else anything that looks like Q-2026-0012 / INV-1234
  let number = '';
  for (const l of lines) {
    const m = l.match(/(?:invoice|quotation|quote|inv|doc(?:ument)?|ref)?\s*(?:no\.?|number|#|n°)\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\-/_.]{2,24})/i);
    if (m && /\d/.test(m[1]) && !parseDate(m[1])) { number = m[1].replace(/[.:]$/, ''); break; }
  }
  if (!number) number = (all.match(/\b([A-Z]{1,5}[-/]?\d{2,4}[-/]\d{1,6}|[A-Z]{2,5}[-/]?\d{3,8})\b/) || [])[1] || '';

  // date: on a line with "Date", else the first date anywhere
  let date = '';
  for (const l of lines) if (/date|កាលបរិច្ឆេទ|ថ្ងៃ/i.test(l) && !/due|valid|expir/i.test(l)) { const x = parseDate(l); if (x) { date = x; break; } }
  if (!date) for (const l of lines) { const x = parseDate(l); if (x) { date = x; break; } }

  // customer: text after Bill To / Customer / To / ជូនចំពោះ
  let customerText = '';
  const ci = lines.findIndex((l) => /bill\s*to|customer|sold\s*to|^to\b|ជូនចំពោះ|អតិថិជន/i.test(l));
  if (ci >= 0) {
    const same = lines[ci].replace(/.*?(bill\s*to|customer(\s*name)?|sold\s*to|^to|ជូនចំពោះ|អតិថិជន)\s*[/:]*\s*(ជូនចំពោះ\s*[:]?)?/i, '').split(/\s{2,}|sales\s*person|date|no\./i)[0].trim();
    customerText = same.length > 2 ? same : (lines[ci + 1] || '').split(/\s{2,}/)[0].trim();
  }
  let cust = matchCustomer(customerText, d.customers);
  if (!cust) for (const l of lines.slice(0, 40)) { const c = matchCustomer(l.split(/\s{2,}/)[0], d.customers); if (c) { cust = c; customerText ||= c.name; break; } }

  // items table: find the header row, map columns, read until the totals
  const items: ParsedItem[] = [];
  const hi = rows.findIndex((r) => { const t = r.cells.join(' '); return /qty|quantity|ចំនួន/i.test(t) && /(price|amount|total|តម្លៃ)/i.test(t); });
  const totalsRe = /sub\s*-?total|grand\s*total|^total|total\s*(usd|amount)?$|vat|tax|discount|balance|សរុប|អាករ/i;
  const pick = (r: PdfRow) => r.cells.map((c) => c.trim());
  if (hi >= 0) {
    const head = pick(rows[hi]);
    const col: Record<string, number> = {};
    head.forEach((h, i) => { for (const [k, re] of Object.entries(HEAD)) if (col[k] === undefined && h && re.test(h) && !(k === 'amount' && col.price === undefined && /unit/i.test(h))) { col[k] = i; break; } });
    if (col.price !== undefined && col.amount === col.price) delete col.amount;
    for (let i = hi + 1; i < rows.length; i++) {
      const c = pick(rows[i]); const text = c.join(' ');
      if (!text.trim()) continue;
      const words = c.filter((x) => x && num(x) === null).join(' ');
      const desc = col.name !== undefined ? c[col.name] : '';
      if (totalsRe.test(words) && !(desc && !totalsRe.test(desc))) break;
      const n = (k: string) => (col[k] !== undefined ? num(c[col[k]]) : null);
      let qty = n('qty'), price = n('price'), amount = n('amount');
      const nums = c.map(num).filter((x): x is number => x !== null);
      // trust the numbers that multiply up (quantity × price = amount) over the column positions
      const ok = (q: number | null, p: number | null, a: number | null) => q !== null && p !== null && a !== null && q > 0 && Math.abs(q * p - a) <= Math.max(0.02, Math.abs(a) * 0.01);
      if (!ok(qty, price, amount) && nums.length >= 3) {
        for (let k = nums.length - 3; k >= 0; k--) { const [q, p, a] = nums.slice(k, k + 3); if (ok(q, p, a)) { [qty, price, amount] = [q, p, a]; break; } }
        if (!ok(qty, price, amount) && qty === null) [qty, price, amount] = nums.slice(-3);
      }
      if (amount === null && qty !== null && price !== null) amount = +(qty * price).toFixed(2);
      if (price === null && qty && amount !== null) price = +(amount / qty).toFixed(4);
      const name = (col.name !== undefined ? c[col.name] : c.filter((x) => x && num(x) === null).sort((a, b) => b.length - a.length)[0]) || '';
      if (qty === null || !name || num(name) !== null) {
        // a line that only continues the previous description
        if (items.length && name && qty === null && nums.length === 0) items[items.length - 1].name += ' ' + name;
        continue;
      }
      const sku = col.sku !== undefined ? c[col.sku] : '';
      const unit = col.unit !== undefined ? c[col.unit] : '';
      const prod = d.products.find((p) => sku && p.sku.toLowerCase() === sku.toLowerCase()) || d.products.find((p) => norm(p.name) === norm(name));
      items.push({ sku: sku || prod?.sku || '', name, unit: unit || prod?.unit || '', qty, price: price ?? 0, amount: amount ?? 0, brand: prod?.brand || d.defaultBrand });
    }
  }
  // fallback: any row ending in quantity, price, amount that multiply up
  if (!items.length) for (const r of rows) {
    const c = pick(r); const nums = c.map(num).filter((x): x is number => x !== null);
    if (nums.length < 3) continue;
    const [q, p, a] = nums.slice(-3);
    if (q > 0 && p > 0 && Math.abs(q * p - a) <= Math.max(0.02, a * 0.02)) {
      const name = c.filter((x) => x && num(x) === null).sort((x, y) => y.length - x.length)[0] || '';
      if (!name || totalsRe.test(name)) continue;
      const prod = d.products.find((x) => norm(x.name) === norm(name));
      items.push({ sku: prod?.sku || '', name, unit: prod?.unit || '', qty: q, price: p, amount: a, brand: prod?.brand || d.defaultBrand });
    }
  }

  const findTotal = (re: RegExp) => { for (let i = lines.length - 1; i >= 0; i--) if (re.test(lines[i])) { const ns = lines[i].split(/\s+/).map(num).filter((x): x is number => x !== null); if (ns.length) return ns[ns.length - 1]; } return null; };
  return {
    kind, number, date, customerText, customerId: cust?.id || null, items,
    subtotal: findTotal(/sub\s*-?\s*total/i), vat: findTotal(/\bvat\b|tax|អាករ/i), discount: findTotal(/discount|បញ្ចុះ/i),
    total: findTotal(/grand\s*total|total\s*(amount|usd|due)|^total\b|សរុបរួម/i), usedOcr, lines,
  };
}
