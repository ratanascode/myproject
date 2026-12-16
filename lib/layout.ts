import type React from 'react';

/**
 * Rearranging pages and the menu. A page is a list of blocks; a layout says their order, which are hidden
 * and which take the full width. The admin's layout is the default for everyone; each person can adjust theirs.
 */
export type Size = 'half' | 'full';
export interface PageLayout { order: string[]; hidden: string[]; size: Record<string, Size> }
/** A menu section; `name` empty = the standard (translated) name for its id. */
export interface MenuSection { id: string; name?: string }
export interface MenuLayout {
  order: string[]; hidden: string[]; names: Record<string, string>; start?: string;
  /** sections in order, and which section each page is in (pages not listed stay in their usual section) */
  sections?: MenuSection[]; sectionOf?: Record<string, string>;
}
export interface Layouts { menu?: MenuLayout; pages?: Record<string, PageLayout> }
export interface BlockDef { id: string; label: string; node: React.ReactNode; size?: Size; hidden?: boolean }
export interface ResolvedBlock extends BlockDef { size: Size; hidden: boolean }

/** Blocks in the saved order; blocks added to the app later appear at their usual place. */
export function resolveBlocks(defs: BlockDef[], l?: PageLayout | null): ResolvedBlock[] {
  const ids = defs.map((d) => d.id);
  const known = new Set([...(l?.order || []), ...(l?.hidden || [])]);
  const order = (l?.order || []).filter((id) => ids.includes(id));
  ids.forEach((id, i) => {
    if (order.includes(id)) return;
    const prev = ids.slice(0, i).reverse().find((x) => order.includes(x));
    order.splice(prev ? order.indexOf(prev) + 1 : 0, 0, id);
  });
  const byId = new Map(defs.map((d) => [d.id, d]));
  return order.map((id) => {
    const d = byId.get(id)!;
    const hidden = known.has(id) ? !!l?.hidden.includes(id) : !!d.hidden;
    return { ...d, size: l?.size?.[id] || d.size || 'half', hidden };
  });
}
export const toLayout = (bs: ResolvedBlock[]): PageLayout => ({ order: bs.map((b) => b.id), hidden: bs.filter((b) => b.hidden).map((b) => b.id), size: Object.fromEntries(bs.map((b) => [b.id, b.size])) });

/** Menu items in the saved order, with custom names; hidden items left out unless `all`. */
export function resolveMenu<T extends { href: string }>(items: T[], l?: MenuLayout | null, all = false): (T & { hidden: boolean; custom?: string })[] {
  const hrefs = items.map((i) => i.href);
  const order = (l?.order || []).filter((h) => hrefs.includes(h));
  hrefs.forEach((h, i) => {
    if (order.includes(h)) return;
    const prev = hrefs.slice(0, i).reverse().find((x) => order.includes(x));
    order.splice(prev ? order.indexOf(prev) + 1 : 0, 0, h);
  });
  const byHref = new Map(items.map((i) => [i.href, i]));
  return order.map((h) => ({ ...byHref.get(h)!, hidden: !!l?.hidden?.includes(h), custom: l?.names?.[h] || undefined })).filter((x) => all || !x.hidden);
}

export const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Pages split into the layout's sections (in the given order), or null for a menu without sections. */
export function sectionize<T extends { href: string; group: string }>(items: T[], l?: MenuLayout | null): (MenuSection & { items: T[] })[] | null {
  if (!l?.sections?.length) return null;
  const out = l.sections.map((s) => ({ ...s, items: [] as T[] }));
  const byId = new Map(out.map((s) => [s.id, s]));
  for (const it of items) (byId.get(l.sectionOf?.[it.href] || '') || byId.get(it.group) || out[out.length - 1]).items.push(it);
  return out;
}

/**
 * A tidy menu for how the business works day to day: what you check every day, selling, the numbers,
 * paperwork, and admin. Pages keep their order within a section, their own names, and stay hidden if hidden.
 */
export const RECOMMENDED_SECTIONS: { id: string; hrefs: string[] }[] = [
  { id: 'daily', hrefs: ['/', '/calendar'] },
  { id: 'selling', hrefs: ['/quotations', '/customers', '/products', '/stock', '/samples', '/orders', '/customers/map'] },
  { id: 'reports', hrefs: ['/sales', '/reports', '/reports/management', '/customers/compare'] },
  { id: 'office', hrefs: ['/documents', '/postcards'] },
  { id: 'admin', hrefs: ['/import', '/audit', '/settings'] },
];
export function recommendedMenu(current: { href: string }[], l?: MenuLayout | null): MenuLayout {
  const pos = new Map(current.map((x, i) => [x.href, i]));
  const at = (h: string) => pos.get(h) ?? 1e6;
  const listed = new Set(RECOMMENDED_SECTIONS.flatMap((s) => s.hrefs));
  const groups = RECOMMENDED_SECTIONS.map((s) => [...s.hrefs].sort((a, b) => at(a) - at(b)));
  // pages added to the app later go with paperwork until someone moves them
  current.forEach((x) => { if (!listed.has(x.href)) groups[3].push(x.href); });
  const sectionOf: Record<string, string> = {};
  groups.forEach((g, i) => g.forEach((h) => { sectionOf[h] = RECOMMENDED_SECTIONS[i].id; }));
  return { order: groups.flat(), hidden: l?.hidden || [], names: l?.names || {}, start: l?.start, sections: RECOMMENDED_SECTIONS.map((s) => ({ id: s.id })), sectionOf };
}
