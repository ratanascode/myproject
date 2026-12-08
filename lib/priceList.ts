import { db, uid } from './db';
import type { Collection, Colour, Product } from './types';

/**
 * Price lists → Brand → Collection → Design.
 * Used by Data Import (Excel), Products → Upload price list (PDF) and Products → Tidy up.
 */
export const norm = (s: any) => String(s ?? '').trim().toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ');
const key = (brand: any, name: any) => norm(brand) + '|' + norm(name);
export type PriceRow = { brand: string; collection: string; design: string; code?: string; collection_code?: string; colour?: string; colour_code?: string; image?: string; use?: string; price?: number | null; unit?: string; cost?: number | null; launch?: string; width?: any; composition?: string };
export type Backup = { table: string; row: any }[];

/** Codes the old PDF upload made up from the brand and design name, e.g. "ACA-ABEDC". A real code from a price list replaces them. */
export const madeUpCode = (p: Pick<Product, 'sku' | 'brand' | 'name'>) =>
  !!p.sku && p.sku.toUpperCase() === (String(p.brand || '').slice(0, 3).toUpperCase() + '-' + String(p.name || '').replace(/\W+/g, '').slice(0, 10)).toUpperCase();
const realCode = (p: Product) => !!p.sku && !madeUpCode(p);

/** Which copy of a design to keep: one in a collection, with a real code, still on sale, added first. */
const rank = (p: Product) => (p.collection_id ? 0 : 4) + (realCode(p) ? 0 : 2) + (p.active !== false ? 0 : 1);
export const best = (list: Product[]) => [...list].sort((a, b) => rank(a) - rank(b) || (a.created_at || '').localeCompare(b.created_at || ''));
const groupBy = <T,>(xs: T[], f: (x: T) => string) => { const m = new Map<string, T[]>(); xs.forEach((x) => { const k = f(x); m.set(k, [...(m.get(k) || []), x]); }); return m; };
const mode = <T,>(xs: T[]) => { const m = new Map<T, number>(); xs.forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return Array.from(m).sort((a, b) => b[1] - a[1])[0]?.[0]; };
const first = (xs: (string | undefined)[]) => (xs.filter(Boolean) as string[]).sort()[0] || null;

type Refs = Record<'group_prices' | 'price_history' | 'samples' | 'sample_stock', any[]>;

/** Collects design changes and saves them 500 at a time (thousands of single saves would take minutes). */
class Writes {
  private saved = new Map<string, any>(); private dropped = new Set<string>(); private backedUp = new Set<string>(); hist: any[] = [];
  constructor(public backup: Backup) {}
  /** Remember a row as it is now. Fields about to change that the row doesn't have yet are remembered as empty, so Undo clears them. */
  keep(table: string, row: any, fields: string[] = []) {
    const k = table + ':' + row.id;
    if (this.backedUp.has(k)) return;
    this.backedUp.add(k);
    const copy = { ...row };
    fields.forEach((f) => { if (!(f in copy)) copy[f] = f === 'colours' ? [] : f === 'price_own' ? true : null; });
    this.backup.push({ table, row: copy });
  }
  save(p: Product, patch: any) { this.keep('products', p, Object.keys(patch)); Object.assign(p, patch); if (!this.dropped.has(p.id)) this.saved.set(p.id, p); }
  drop(p: Product) { this.keep('products', p); this.dropped.add(p.id); this.saved.delete(p.id); }
  async flush() {
    const rows = Array.from(this.saved.values());
    for (let i = 0; i < rows.length; i += 500) await db.upsert('products', rows.slice(i, i + 500));
    if (this.dropped.size) await db.remove('products', Array.from(this.dropped));
    for (let i = 0; i < this.hist.length; i += 500) await db.insert('price_history', this.hist.slice(i, i + 500)).catch(() => {});
    this.saved.clear(); this.dropped.clear(); this.hist = [];
  }
}

/** Undo: put every row back the way it was before the first change (rows that were deleted come back too). */
export async function restoreBackup(backup: Backup) {
  const by = new Map<string, Map<string, any>>();
  for (const b of backup) { const m = by.get(b.table) || new Map(); if (!m.has(b.row.id)) m.set(b.row.id, b.row); by.set(b.table, m); }
  // collections first, so restored designs can point at them
  const order = Array.from(by.keys()).sort((a, b) => (a === 'collections' ? -1 : b === 'collections' ? 1 : a === 'products' ? -1 : b === 'products' ? 1 : 0));
  for (const t of order) { const rows = Array.from(by.get(t)!.values()); for (let i = 0; i < rows.length; i += 500) await db.upsert(t, rows.slice(i, i + 500)); }
}
async function loadRefs(): Promise<Refs> {
  const get = (t: string) => db.list(t).catch(() => []);
  const [group_prices, price_history, samples, sample_stock] = await Promise.all([get('group_prices'), get('price_history'), get('samples'), get('sample_stock')]);
  return { group_prices, price_history, samples, sample_stock };
}

/**
 * Merge copies of one design into `keep`: colours, a real code, the collection, group prices, price history and
 * samples move over, then the copies are deleted. Everything changed goes into `backup`, so it can be undone.
 */
async function mergeInto(keep: Product, extras: Product[], refs: Refs, w: Writes, extra: Partial<Product> = {}) {
  const ids = new Set(extras.map((e) => e.id));
  const have = new Set((keep.colours || []).map((c) => norm(c.name)));
  const colours: Colour[] = [...(keep.colours || [])];
  extras.forEach((e) => (e.colours || []).forEach((c) => { if (!have.has(norm(c.name))) { have.add(norm(c.name)); colours.push(c); } }));
  const patch: any = { ...extra };
  if (colours.length !== (keep.colours || []).length) patch.colours = colours;
  if (!realCode({ ...keep, ...patch } as Product)) { const r = extras.find(realCode); if (r) patch.sku = r.sku; }
  if (!keep.collection_id && !patch.collection_id) { const c = extras.find((e) => e.collection_id); if (c) patch.collection_id = c.collection_id; }
  if (keep.active === false && extras.some((e) => e.active !== false)) patch.active = true;
  if (keep.cost == null) { const c = extras.find((e) => e.cost != null); if (c) patch.cost = c.cost; }
  if (!keep.unit) { const u = extras.find((e) => e.unit); if (u) patch.unit = u.unit; }
  if (Object.keys(patch).length) w.save(keep, { ...patch, updated_at: new Date().toISOString() });
  if (!extras.length) return;
  const groups = new Set(refs.group_prices.filter((g) => g.product_id === keep.id).map((g) => norm(g.group_name)));
  for (const g of refs.group_prices.filter((g) => ids.has(g.product_id))) {
    w.keep('group_prices', g);
    if (groups.has(norm(g.group_name))) await db.remove('group_prices', g.id);
    else { groups.add(norm(g.group_name)); await db.update('group_prices', g.id, { product_id: keep.id }); g.product_id = keep.id; }
  }
  for (const t of ['price_history', 'samples', 'sample_stock'] as const) {
    const rows = refs[t].filter((r) => ids.has(r.product_id));
    if (!rows.length) continue;
    rows.forEach((r) => w.keep(t, r));
    await db.updateIds(t, rows.map((r) => r.id), { product_id: keep.id });
    rows.forEach((r) => { r.product_id = keep.id; });
  }
  extras.forEach((e) => w.drop(e));
}

/**
 * Bring a price list in: new collections and designs are added, existing ones get the new price, colours and
 * code. Designs already on the list without a collection (e.g. from an older upload) are moved into their
 * collection instead of being added again, and copies of them are merged.
 */
export async function importPriceList(rows: PriceRow[], created: string[], backup: Backup) {
  const [cols, prods, refs] = await Promise.all([db.list<Collection>('collections'), db.list<Product>('products'), loadRefs()]);
  const colBy = new Map(cols.map((c) => [key(c.brand, c.name), c]));
  // the same collection name under a differently spelled brand ("Fibre Guard" / "FibreGuard") counts as the same collection
  const colByName = groupBy(cols, (c) => norm(c.name));
  const desBy = new Map(prods.filter((p) => p.collection_id).map((p) => [p.collection_id + '|' + norm(p.name), p]));
  const bySku = new Map(prods.filter(realCode).map((p) => [norm(p.sku), p]));
  const loose = prods.filter((p) => !p.collection_id);
  const looseByBN = groupBy(loose, (p) => key(p.brand, p.name)), looseByN = groupBy(loose, (p) => norm(p.name));
  // design names used by more than one design in the file can only be matched together with the brand
  // (when two brands use the same design name, the price tells them apart if it differs)
  const fileNames = new Map<string, Map<string, number | null>>();
  rows.forEach((r) => { const n = norm(r.design); const m = fileNames.get(n) || new Map(); const k = key(r.brand, r.collection); if (!m.has(k) || m.get(k) == null) m.set(k, r.price ?? null); fileNames.set(n, m); });
  const taken = new Set<string>();
  const takeLoose = (brand: string, name: string, price?: number | null) => {
    let c = (looseByBN.get(key(brand, name)) || []).filter((p) => !taken.has(p.id));
    const same = fileNames.get(norm(name));
    if (!c.length && same?.size === 1) c = (looseByN.get(norm(name)) || []).filter((p) => !taken.has(p.id));
    if (!c.length && same && same.size > 1 && price != null && Array.from(same.values()).filter((x) => x === price).length === 1)
      c = (looseByN.get(norm(name)) || []).filter((p) => !taken.has(p.id) && p.price === price);
    c.forEach((p) => taken.add(p.id));
    return best(c);
  };

  const groups = new Map<string, { brand: string; name: string; designs: Map<string, PriceRow[]> }>();
  rows.forEach((r) => {
    const ck = key(r.brand, r.collection);
    const g = groups.get(ck) || { brand: r.brand, name: r.collection, designs: new Map() };
    const dk = norm(r.design); g.designs.set(dk, [...(g.designs.get(dk) || []), r]); groups.set(ck, g);
  });
  const now = new Date().toISOString();

  // 1 · collections first, so designs can point at them
  const newCols: Collection[] = [];
  for (const [ck, g] of Array.from(groups)) {
    const all = Array.from(g.designs.values()).flat();
    const code = mode(all.map((r) => r.collection_code).filter(Boolean)) as string | undefined;
    const launched = first(all.map((r) => r.launch));
    let col = colBy.get(ck) || (colByName.get(norm(g.name))?.length === 1 ? colByName.get(norm(g.name))![0] : undefined);
    if (col) colBy.set(ck, col);
    if (!col) {
      const designPrices = Array.from(g.designs.values()).map((rs) => mode(rs.map((r) => r.price).filter((x) => x != null)));
      col = { id: uid(), brand: g.brand, name: g.name, code: code || null, launched, price: (mode(designPrices.filter((x) => x != null)) as number | undefined) ?? null,
        use: mode(all.map((r) => r.use).filter(Boolean)) || null, unit: mode(all.map((r) => r.unit).filter(Boolean)) || null, active: true, updated_at: now } as Collection;
      newCols.push(col); colBy.set(ck, col); created.push('collections:' + col.id);
    } else {
      const patch: any = {};
      if (code && !col.code) patch.code = code;
      if (launched && !col.launched) patch.launched = launched;
      if (Object.keys(patch).length) { backup.push({ table: 'collections', row: { ...col } }); await db.update('collections', col.id, patch); Object.assign(col, patch); }
    }
  }
  if (newCols.length) await db.insert('collections', newCols);

  // 2 · designs
  const w = new Writes(backup);
  const newDesigns: any[] = [];
  let updated = 0, colours = 0, adopted = 0, merged = 0;
  for (const [ck, g] of Array.from(groups)) {
    const col = colBy.get(ck)!;
    for (const [dk, rs] of Array.from(g.designs)) {
      const cs: Colour[] = rs.filter((r) => r.colour).map((r) => ({ name: r.colour!, ...(r.colour_code ? { code: String(r.colour_code) } : {}), ...(/^https?:\/\//i.test(r.image || '') ? { image: r.image } : {}) }));
      const width = mode(rs.map((r) => (r.width === '' || r.width == null ? null : Number(String(r.width).replace(/[^0-9.]/g, '')))).filter((x) => x != null && !isNaN(x as number) && (x as number) > 0)) as number | undefined;
      const composition = mode(rs.map((r) => String(r.composition ?? '').trim()).filter(Boolean)) as string | undefined;
      const price = mode(rs.map((r) => r.price).filter((x) => x != null)) as number | undefined;
      const use = mode(rs.map((r) => r.use).filter(Boolean)) as string | undefined;
      const unit = rs.find((r) => r.unit)?.unit;
      const code = rs.find((r) => r.code)?.code;
      let ex = desBy.get(col.id + '|' + dk) || (code ? bySku.get(norm(code)) : undefined);
      let copies: Product[] = [];
      if (ex) taken.add(ex.id);
      else { const found = takeLoose(g.brand, rs[0].design, price); if (found.length) { ex = found[0]; copies = found.slice(1); adopted++; } }
      if (ex) {
        const have = new Set((ex.colours || []).map((c) => norm(c.name)));
        const add = cs.filter((c) => (have.has(norm(c.name)) ? false : (have.add(norm(c.name)), true)));
        // colours already there get the file's picture when they have none (or a different one)
        const pic = new Map(cs.filter((c) => c.image).map((c) => [norm(c.name), c.image!]));
        let repic = false;
        const kept = (ex.colours || []).map((c) => { const u = pic.get(norm(c.name)); if (u && u !== c.image) { repic = true; return { ...c, image: u }; } return c; });
        const patch: any = { updated_at: now };
        if (add.length || repic) patch.colours = [...kept, ...add];
        if (width != null && width !== (ex as any).width_cm) patch.width_cm = width;
        if (composition && composition !== (ex as any).composition) patch.composition = composition;
        if (price != null) { patch.price = price; patch.price_own = price !== col.price; }
        if (code && (!ex.sku || madeUpCode(ex))) patch.sku = code;
        if (unit && !ex.unit) patch.unit = unit;
        if (ex.collection_id !== col.id) { patch.collection_id = col.id; patch.name = rs[0].design; patch.brand = col.brand; patch.use = use && use !== col.use ? use : null; if (price == null) patch.price_own = ex.price !== col.price; }
        if (price != null && price !== ex.price) w.hist.push({ product_id: ex.id, sku: patch.sku || ex.sku, old_price: ex.price, new_price: price, changed_at: now });
        w.save(ex, patch);
        if (copies.length) { await mergeInto(ex, copies, refs, w); merged += copies.length; }
        desBy.set(col.id + '|' + dk, ex);
        updated++; colours += add.length;
      } else {
        const seen = new Set<string>(); const uniq = cs.filter((c) => (seen.has(norm(c.name)) ? false : (seen.add(norm(c.name)), true)));
        const d = { id: uid(), brand: col.brand, collection_id: col.id, sku: code || '', name: rs[0].design, colours: uniq, use: use && use !== col.use ? use : null,
          unit: unit || col.unit || '', price: price ?? col.price ?? 0, price_own: price != null && price !== col.price, cost: rs.find((r) => r.cost != null)?.cost ?? null, active: true, updated_at: now,
          ...(width != null ? { width_cm: width } : {}), ...(composition ? { composition } : {}) };
        newDesigns.push(d); desBy.set(col.id + '|' + dk, d as any); created.push('products:' + d.id); colours += uniq.length;
      }
    }
  }
  if (newDesigns.length) await db.insert('products', newDesigns);
  await w.flush();
  return { newCols: newCols.length, newDesigns: newDesigns.length, updated, colours, adopted, merged };
}

/** What Tidy up would do. `place` puts loose designs into a collection; `merge` folds copies of a design into one. */
export type TidyStep = { keep: Product; extras: Product[]; into?: Collection; reason: 'same design in a collection' | 'collection of the same name' | 'copies' };

/** Find copies of designs and loose designs that belong to a collection already on the list. Changes nothing. */
export function planTidy(products: Product[], collections: Collection[]): { steps: TidyStep[]; looseLeft: number } {
  const live = collections.filter((c) => c.active !== false);
  const colById = new Map(collections.map((c) => [c.id, c]));
  const inCol = products.filter((p) => p.collection_id && colById.has(p.collection_id));
  const loose = products.filter((p) => !p.collection_id || !colById.has(p.collection_id));
  const inByBN = groupBy(inCol, (p) => key(p.brand, p.name)), inByN = groupBy(inCol, (p) => norm(p.name));
  const inBySku = groupBy(inCol.filter(realCode), (p) => norm(p.sku));
  const colByBN = groupBy(live, (c) => key(c.brand, c.name)), colByN = groupBy(live, (c) => norm(c.name));
  const one = <T,>(xs?: T[]) => (xs && xs.length === 1 ? xs[0] : undefined);
  const steps: TidyStep[] = [];
  let looseLeft = 0;
  for (const list of Array.from(groupBy(loose, (p) => key(p.brand, p.name)).values())) {
    const p = list[0];
    const code = list.find(realCode)?.sku;
    const target = (code && one(inBySku.get(norm(code)))) || one(inByBN.get(key(p.brand, p.name))) || one(inByN.get(norm(p.name)))
      || one((inByN.get(norm(p.name)) || []).filter((d) => d.price === p.price));
    if (target) { steps.push({ keep: target, extras: list, into: colById.get(target.collection_id!), reason: 'same design in a collection' }); continue; }
    const col = one(colByBN.get(key(p.brand, p.name))) || one(colByN.get(norm(p.name)));
    const [keep, ...rest] = best(list);
    if (col) { steps.push({ keep, extras: rest, into: col, reason: 'collection of the same name' }); continue; }
    if (rest.length) steps.push({ keep, extras: rest, reason: 'copies' });
    looseLeft++;
  }
  for (const list of Array.from(groupBy(inCol, (p) => p.collection_id + '|' + norm(p.name)).values())) {
    if (list.length < 2) continue;
    const [keep, ...rest] = best(list);
    steps.push({ keep, extras: rest, into: colById.get(keep.collection_id!), reason: 'copies' });
  }
  return { steps, looseLeft };
}

/** Carry out a Tidy up plan. Returns how many designs were placed and how many copies were removed. */
export async function runTidy(steps: TidyStep[], backup: Backup) {
  const refs = await loadRefs();
  const w = new Writes(backup);
  let placed = 0, removed = 0;
  for (const s of steps) {
    const extra: Partial<Product> = {};
    if (s.into && s.keep.collection_id !== s.into.id) {
      Object.assign(extra, { collection_id: s.into.id, brand: s.into.brand, price_own: s.into.price == null || s.keep.price !== s.into.price });
      if (s.keep.use && s.keep.use === s.into.use) extra.use = null;
    }
    if (s.reason !== 'copies') placed++;
    removed += s.extras.length;
    await mergeInto(s.keep, s.extras, refs, w, extra);
  }
  await w.flush();
  return { placed, removed };
}
