import { db } from './db';
import type { Collection, Colour, Product, Sale } from './types';

/** Fabric catalogue helpers: Brand → Collection → Design (with colours inside). */
export const USES = ['Upholstery', 'Drapery', 'Blackout', 'Sheers'] as const;

/** "Charcoal (01), Taupe, Olive (03)" → colours. Separate with commas, new lines or " / ". */
export function parseColours(text: string): Colour[] {
  return String(text || '').split(/[,\n;]|\s\/\s/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = s.match(/^(.*?)\s*\(([^)]+)\)$/);
    return m ? { name: m[1].trim(), code: m[2].trim() } : { name: s };
  });
}
export const coloursText = (cs?: Colour[]) => (cs || []).map((c) => (c.code ? `${c.name} (${c.code})` : c.name)).join(', ');

/** How a design (and colour) is written on quotations and sales lines. */
export const designLabel = (p: Pick<Product, 'name'>, colour?: string) => (colour ? `${p.name} – ${colour}` : p.name);
export const lineCode = (p: Pick<Product, 'sku'>, c?: Colour) => c?.code || p.sku || '';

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
  for (const p of products) {
    if (p.sku) byCode.set(p.sku.toLowerCase(), p);
    (p.colours || []).forEach((c) => { if (c.code) byCode.set(c.code.toLowerCase(), p); });
    byName.set(p.name.toLowerCase(), p);
  }
  return (s: Pick<Sale, 'sku' | 'product'>): Product | undefined => {
    const code = (s.sku || '').toLowerCase();
    if (code && byCode.has(code)) return byCode.get(code);
    const n = (s.product || '').toLowerCase();
    if (!n) return undefined;
    return byName.get(n) || byName.get(n.split(/\s[–-]\s/)[0].trim());
  };
}
