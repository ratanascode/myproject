import { db } from './db';
import type { Collection, Colour, Product, Sale } from './types';

/** Fabric catalogue helpers: Brand → Collection → Design (with colours inside). */
export const USES = ['Upholstery', 'Drapery', 'Sheers', 'Blackout', 'Dimout', 'Sun Block', 'Dual Purpose', 'Multi-purpose', 'Mix & Match'] as const;

/** "upholstery", "UPH", "dual purpose", "Sheers 295 cm", "sunblock" … → one of the uses above (anything else is kept as written). */
export function useName(v: any): string {
  const s = String(v ?? '').toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/dim ?out/.test(s)) return 'Dimout';
  if (/black ?out/.test(s)) return 'Blackout';
  if (/sun ?block|sunscreen/.test(s)) return 'Sun Block';
  if (/dual/.test(s)) return 'Dual Purpose';
  if (/multi/.test(s)) return 'Multi-purpose';
  if (/mix/.test(s)) return 'Mix & Match';
  if (/sheer|voile/.test(s)) return 'Sheers';
  if (/drap|curtain/.test(s)) return 'Drapery';
  if (/uph|sofa|furniture/.test(s)) return 'Upholstery';
  return String(v).trim();
}

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Launch dates as written in price lists → "2016-04" (or "2025" when only the year is known).
 *  Understands "Apr 2016", "Jun/22", "2025", "Q1 2009", "7/1/2023", Excel date numbers (44713) and real dates. */
export function launchOf(v: any): string {
  if (v == null || v === '') return '';
  if (v instanceof Date && !isNaN(+v)) return v.toISOString().slice(0, 7);
  let s = String(v).trim().replace(/^[‘'’`]+/, '');
  if (/^\d{4,5}(\.\d+)?$/.test(s) && +s > 20000 && +s < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(+s) * 864e5).toISOString().slice(0, 7);
  let m = s.match(/^(\d{4})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}`;
  if (/^\d{4}$/.test(s)) return s;
  m = s.match(/^([A-Za-z]{3})[a-z]*[\s\/\-.']*(\d{2,4})$/);
  if (m && MON.includes(m[1].toLowerCase())) { const y = m[2].length === 2 ? '20' + m[2] : m[2]; return `${y}-${String(MON.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}`; }
  m = s.match(/^q([1-4])\s*(\d{4})$/i); if (m) return `${m[2]}-${String((+m[1] - 1) * 3 + 1).padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return `${m[3]}-${m[1].padStart(2, '0')}`;
  m = s.match(/(19|20)\d{2}/); return m ? m[0] : '';
}
/** "2016-04" → "Apr 2016"; "2025" → "2025". */
export const launchLabel = (l?: string | null) => { if (!l) return ''; const [y, mo] = l.split('-'); return mo ? `${MON[+mo - 1][0].toUpperCase()}${MON[+mo - 1].slice(1)} ${y}` : y; };
/** Newest collections first: by launch date, then by when they were added. */
export const byNewest = (a: Collection, b: Collection) => (b.launched || '').localeCompare(a.launched || '') || (b.created_at || '').localeCompare(a.created_at || '');

/** "Charcoal (01), Taupe, Olive (03)" → colours. Separate with commas, new lines or " / ". */
/** Colours typed as text, e.g. "Charcoal (01), Taupe". Pass the old colours so their pictures are kept. */
export function parseColours(text: string, prev?: Colour[]): Colour[] {
  const pics = new Map((prev || []).filter((c) => c.image).map((c) => [c.name.trim().toLowerCase(), c.image!]));
  return String(text || '').split(/[,\n;]|\s\/\s/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = s.match(/^(.*?)\s*\(([^)]+)\)$/);
    const c: Colour = m ? { name: m[1].trim(), code: m[2].trim() } : { name: s };
    const image = pics.get(c.name.toLowerCase());
    return image ? { ...c, image } : c;
  });
}
/** A colour picture at another size: Thumbnail (600 px) or Preview (1600 px) for supplier links that have them. */
export const colourImage = (url: string, size: 'Thumbnail' | 'Preview') => url.replace(/\/(Thumbnail|Preview|Large)\.jpg$/i, `/${size}.jpg`);
export const coloursText = (cs?: Colour[]) => (cs || []).map((c) => (c.code ? `${c.name} (${c.code})` : c.name)).join(', ');

/** How a design (and colour) is written on quotations and sales lines. */
/** A colour as written in price lists and sales sheets: code first, "01-Passion" (or just the name when it has no code). */
export const colourLabel = (c?: Colour | string | null) => {
  if (!c) return '';
  if (typeof c === 'string') return c;
  const code = String(c.code || '').trim();
  return code && !c.name.toLowerCase().startsWith(code.toLowerCase()) ? `${code}-${c.name}` : c.name;
};
/** How a design and colour are written on quotations: "Cozy 01-Passion". */
export const designLabel = (p: Pick<Product, 'name'>, colour?: Colour | string | null) => { const c = colourLabel(colour); return c ? `${p.name} ${c}` : p.name; };
/** The Code column of a quotation line: the design's own code (the colour code is in the description). */
export const lineCode = (p: Pick<Product, 'sku'>, c?: Colour) => p.sku || c?.code || '';

/** The collection's use, unless the design has its own. */
export const useOf = (p: Product, col?: Collection | null) => p.use || col?.use || '';

/**
 * Change a collection's price: designs that follow the collection price get the new price
 * (and a line in the price history); designs with their own price keep it.
 */
export async function setCollectionPrice(col: Collection, price: number | null, designs: Product[]) {
  await db.update('collections', col.id, { price, updated_at: new Date().toISOString() });
  if (price == null) return 0;
  const follow = designs.filter((d) => d.collection_id === col.id && d.price_own === false && d.price !== price);
  const now = new Date().toISOString();
  for (const d of follow) await db.update('products', d.id, { price, updated_at: now });
  if (follow.length) await db.insert('price_history', follow.map((d) => ({ product_id: d.id, sku: d.sku, old_price: d.price, new_price: price, changed_at: now }))).catch(() => {});
  return follow.length;
}

/** Find the design a sales line belongs to (by code, colour code or name), for reports by collection and design. */
export function designFinder(products: Product[]) {
  const byCode = new Map<string, Product>(), byName = new Map<string, Product>();
  // colour codes like "01" repeat across designs: only a code used by one design identifies it
  const colourCodes = new Map<string, Product[]>();
  for (const p of products) {
    if (p.sku) byCode.set(p.sku.toLowerCase(), p);
    (p.colours || []).forEach((c) => { if (c.code) { const k = c.code.toLowerCase(); colourCodes.set(k, [...(colourCodes.get(k) || []), p]); } });
    byName.set(p.name.toLowerCase().trim(), p);
  }
  colourCodes.forEach((ps, k) => { if (ps.length === 1 && !byCode.has(k)) byCode.set(k, ps[0]); });
  return (s: Pick<Sale, 'sku' | 'product'>): Product | undefined => {
    const code = (s.sku || '').toLowerCase().trim();
    if (code && byCode.has(code)) return byCode.get(code);
    const n = (s.product || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!n) return undefined;
    const hit = byName.get(n) || byName.get(n.split(/\s[–-]\s/)[0].trim());
    if (hit) return hit;
    // "Cozy 01-Passion", "Sleep In Sleepy 42-Jade": the longest design name the line starts with
    const words = n.split(' ');
    for (let k = words.length - 1; k >= 1; k--) { const d = byName.get(words.slice(0, k).join(' ')); if (d) return d; }
    return undefined;
  };
}
