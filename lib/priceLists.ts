import { db } from './db';
import type { PriceList, PriceListItem } from './types';

/** The countries the database update (019) starts with; demo mode gets the same. */
export const DEFAULT_LISTS: PriceList[] = [
  { id: 'kh', name: 'Cambodia', currency: 'USD', symbol: '$', source: 'products' },
  { id: 'my', name: 'Malaysia', currency: 'MYR', symbol: 'RM', source: 'upload' },
  { id: 'th', name: 'Thailand', currency: 'THB', symbol: '฿', source: 'upload' },
  { id: 'vn', name: 'Vietnam', currency: 'VND', symbol: '₫', source: 'upload' },
  { id: 'lk', name: 'Sri Lanka', currency: 'LKR', symbol: 'Rs', source: 'upload' },
  { id: 'hk', name: 'Hong Kong', currency: 'HKD', symbol: 'HK$', source: 'upload' },
];

/** Usual symbol for a currency code, for new lists. */
export const SYMBOLS: Record<string, string> = { USD: '$', MYR: 'RM', THB: '฿', VND: '₫', LKR: 'Rs', HKD: 'HK$', SGD: 'S$', IDR: 'Rp', PHP: '₱', KHR: '៛', EUR: '€', GBP: '£', AUD: 'A$', CNY: '¥', INR: '₹' };

export async function seedPriceListsDemo() {
  if ((await db.list('price_lists')).length) return;
  await db.insert('price_lists', DEFAULT_LISTS.map((l) => ({ ...l, active: true })));
}

/** "RM 210.00 / m", "$38.40 / m", "950,000 ₫ / m". */
export function fmtPrice(list: Pick<PriceList, 'currency' | 'symbol'>, n: number, unit?: string | null) {
  const whole = list.currency === 'VND' || list.currency === 'IDR' || list.currency === 'KHR';
  const num = n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
  const sym = list.symbol || list.currency;
  const txt = whole ? `${num} ${sym}` : sym.length === 1 ? `${sym}${num}` : `${sym} ${num}`;
  return unit ? `${txt} / ${unit}` : txt;
}

export const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/\*/g, '').replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();
/** A design code by its digits: "D23071", "23071" and the website's design number 23071 are the same design. */
const codeKey = (s: unknown) => (String(s ?? '').match(/\d+/g) || []).join('').replace(/^0+/, '');

/**
 * Finds a design's price in one country's list: the same collection and design, else the same design,
 * else the same design code, else a price given for the whole collection (a row with no design).
 */
export function priceFinder(items: PriceListItem[]) {
  const byBoth = new Map<string, PriceListItem>(), byDesign = new Map<string, PriceListItem>(), byCode = new Map<string, PriceListItem>(), byCol = new Map<string, PriceListItem>();
  for (const it of items) {
    const d = norm(it.design), c = norm(it.collection), k = codeKey(it.code);
    if (d && c && !byBoth.has(c + '|' + d)) byBoth.set(c + '|' + d, it);
    if (d && !byDesign.has(d)) byDesign.set(d, it);
    if (k && k.length >= 3 && !byCode.has(k)) byCode.set(k, it);
    if (!d && c && !byCol.has(c)) byCol.set(c, it);
  }
  return (q: { collection?: string | null; design: string; code?: string | number | null }): PriceListItem | null => {
    const d = norm(q.design), c = norm(q.collection), k = codeKey(q.code);
    return (c && byBoth.get(c + '|' + d)) || byDesign.get(d) || (k.length >= 3 ? byCode.get(k) : undefined) || (c ? byCol.get(c) : undefined) || byCol.get(d) || null;
  };
}

// ---------------------------------------------------------------- reading an uploaded price list
export type Field = '' | 'brand' | 'collection' | 'design' | 'code' | 'price' | 'unit';
export const FIELDS: { k: Field; label: string }[] = [
  { k: '', label: '— ignore —' }, { k: 'collection', label: 'Collection' }, { k: 'design', label: 'Design' }, { k: 'code', label: 'Design code' },
  { k: 'price', label: 'Price' }, { k: 'unit', label: 'Unit' }, { k: 'brand', label: 'Brand' },
];
const SYN: Record<Exclude<Field, ''>, string[]> = {
  collection: ['collection', 'collection name', 'sample book', 'book', 'range', 'koleksi'],
  design: ['design', 'design name', 'product', 'product name', 'item', 'item name', 'name', 'quality', 'description', 'article name'],
  code: ['code', 'design code', 'design id', 'sku', 'item code', 'article', 'article no', 'ref', 'reference'],
  price: ['price', 'retail', 'retail price', 'selling price', 'unit price', 'price per m', 'price/m', 'rrp', 'harga', 'ราคา', 'giá', 'list price'],
  unit: ['unit', 'uom', 'per'],
  brand: ['brand'],
};
const fieldOf = (h: string): Field => {
  const x = norm(h).replace(/\(.*?\)/g, '').trim();
  for (const [k, words] of Object.entries(SYN) as [Exclude<Field, ''>, string[]][]) if (words.includes(x)) return k;
  for (const [k, words] of Object.entries(SYN) as [Exclude<Field, ''>, string[]][]) if (words.some((w) => w.length > 3 && x.includes(w))) return k;
  return '';
};
/** The header row: the first of the first 20 rows that names a price and a design or collection. */
export function findHeader(rows: string[][]): { at: number; map: Field[] } {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const map = rows[i].map((h) => fieldOf(h));
    if (map.includes('price') && (map.includes('design') || map.includes('collection'))) {
      // one column per field: keep the first
      const seen = new Set<Field>();
      return { at: i, map: map.map((f) => (f && !seen.has(f) ? (seen.add(f), f) : '')) };
    }
  }
  return { at: -1, map: (rows[0] || []).map(() => '') };
}
/** "RM 1,234.50", "1.234,50", "฿1500" → a number (null when there is none). */
export function readPrice(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v ?? '').replace(/[^\d.,-]/g, '');
  if (!s) return null;
  if (/,\d{1,2}$/.test(s) && !/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  return isFinite(n) && n > 0 ? n : null;
}
/** Rows of the sheet → price list rows (rows without a price, or without a design or collection, are left out). */
export function toItems(rows: string[][], header: number, map: Field[]) {
  const out: Omit<PriceListItem, 'id' | 'price_list_id'>[] = [];
  let lastCol = '';
  for (const r of rows.slice(header + 1)) {
    const get = (f: Field) => { const i = map.indexOf(f); return i >= 0 ? String(r[i] ?? '').trim() : ''; };
    const price = readPrice(map.indexOf('price') >= 0 ? r[map.indexOf('price')] : null);
    const collection = get('collection') || (map.includes('collection') ? lastCol : '');
    if (get('collection')) lastCol = get('collection');
    const design = get('design');
    if (price == null || (!design && !collection)) continue;
    out.push({ brand: get('brand') || null, collection: collection || null, design: design || null, code: get('code') || null, price, unit: get('unit') || null });
  }
  return out;
}
