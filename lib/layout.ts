import type React from 'react';

/**
 * Rearranging pages and the menu. A page is a list of blocks; a layout says their order, which are hidden
 * and which take the full width. The admin's layout is the default for everyone; each person can adjust theirs.
 */
export type Size = 'half' | 'full';
export interface PageLayout { order: string[]; hidden: string[]; size: Record<string, Size> }
export interface MenuLayout { order: string[]; hidden: string[]; names: Record<string, string>; start?: string }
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
