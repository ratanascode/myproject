'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { cls } from '@/lib/utils';

/**
 * The short menu: six everyday pages at the top, everything else under a collapsible "More", in three small groups.
 * Used by the phone menu sheet (below 768 px), and by the iPad / computer side menu only when the full menu
 * does not fit the screen's height.
 */

/** The phone menu's six everyday pages, in this order. */
export const PRIMARY_NAV_ITEMS: { href: string; label: string }[] = [
  { href: '/', label: 'Dashboard' },
  { href: '/stock', label: 'Stock & Price' },
  { href: '/quotations', label: 'Quotations' },
  { href: '/sales', label: 'Sales Records' },
  { href: '/orders', label: 'Orders & Deliveries' },
  { href: '/customers', label: 'Customers' },
];

/** Everything else, under "More", in this order and these groups. */
export const MORE_NAV_ITEMS: { href: string; label: string; group: string }[] = [
  { href: '/products', label: 'Products', group: 'Catalog & Field' },
  { href: '/samples', label: 'Samples', group: 'Catalog & Field' },
  { href: '/calendar', label: 'Calendar', group: 'Catalog & Field' },
  { href: '/customers/map', label: 'Customer Map', group: 'Catalog & Field' },
  { href: '/reports', label: 'Reports', group: 'Reports & Analytics' },
  { href: '/reports/management', label: 'Monthly Reports', group: 'Reports & Analytics' },
  { href: '/customers/compare', label: 'Year-over-Year', group: 'Reports & Analytics' },
  { href: '/documents', label: 'Documents', group: 'Admin & Tools' },
  { href: '/postcards', label: 'Customer Postcards', group: 'Admin & Tools' },
  { href: '/import', label: 'Data Import', group: 'Admin & Tools' },
  { href: '/audit', label: 'Activity Log', group: 'Admin & Tools' },
  { href: '/settings', label: 'Settings', group: 'Admin & Tools' },
];

/** A page the person may open (already filtered by permissions and the menu's hidden pages). */
export type MobileNavEntry = { href: string; key: string; icon: IconName; custom?: string };

/** Two looks: the phone sheet (lighter, roomier) and the iPad / computer side menu (its usual look). */
type Look = { row: (on: boolean, sub: boolean, mini: boolean) => string; icon: (on: boolean) => string; more: (hot: boolean, open: boolean, mini: boolean) => string; heading: (first: boolean) => string };
const SHEET: Look = {
  row: (on, sub) => cls('flex items-center gap-3 rounded-xl py-2.5 pr-3 text-[15px] transition-colors', sub ? 'pl-10' : 'pl-3', on ? 'bg-soft text-brand font-semibold' : 'text-fg/85 active:bg-panel'),
  icon: (on) => (on ? 'text-brand' : 'text-slate-500 dark:text-slate-400'),
  more: (hot) => cls('flex items-center gap-3 rounded-xl py-2.5 pl-3 pr-3 text-[15px] transition-colors active:bg-panel', hot ? 'text-brand font-semibold' : 'text-fg/85'),
  heading: (first) => cls('pl-10 pr-3 pb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted', first ? 'pt-1.5' : 'mt-1.5 pt-2.5 border-t border-line/50'),
};
const SIDE: Look = {
  row: (on, sub, mini) => cls('flex items-center gap-3 rounded-xl py-2 text-sm transition-colors', mini ? 'justify-center px-0' : sub ? 'pl-8 pr-3' : 'px-3', on ? 'bg-brand text-brandfg font-medium shadow-sm' : 'text-muted hover:text-fg hover:bg-panel'),
  icon: (on) => (on ? 'icon-pop' : 'opacity-90'),
  more: (hot, open, mini) => cls('flex items-center gap-3 rounded-xl py-2 text-sm transition-colors hover:bg-panel', mini ? 'justify-center px-0' : 'px-3', hot ? 'text-fg font-medium' : 'text-muted hover:text-fg', mini && open && 'bg-panel'),
  heading: (first) => cls('pl-8 pr-2.5 pb-1 text-[10px] uppercase tracking-[0.12em] text-muted/80', first ? 'pt-1.5' : 'pt-3'),
};

/**
 * The six everyday pages, then "More" with the rest (closed at first; open by itself on a page inside it).
 * `side`: the iPad / computer side menu when the full menu does not fit its height; `mini`: the narrow icon-only side menu.
 */
export function CompactNav({ items, active, label, variant = 'sheet', mini = false }: {
  items: MobileNavEntry[];
  active: (href: string) => boolean;
  /** the page's name: a name given in Customize wins, else the Title Case label (English; empty = the usual name) or the translation */
  label: (n: MobileNavEntry, title: string) => string;
  variant?: 'sheet' | 'side';
  mini?: boolean;
}) {
  const L = variant === 'side' ? SIDE : SHEET;
  const listId = variant === 'side' ? 'side-more' : 'mobile-more';
  const byHref = useMemo(() => new Map(items.map((n) => [n.href, n])), [items]);
  const primary = PRIMARY_NAV_ITEMS.flatMap((p) => (byHref.has(p.href) ? [{ n: byHref.get(p.href)!, title: p.label }] : []));
  const known = new Set([...PRIMARY_NAV_ITEMS, ...MORE_NAV_ITEMS].map((x) => x.href));
  // pages added later and not listed above go at the end of More
  const more = [
    ...MORE_NAV_ITEMS.flatMap((m) => (byHref.has(m.href) ? [{ n: byHref.get(m.href)!, title: m.label, group: m.group }] : [])),
    ...items.filter((n) => !known.has(n.href)).map((n) => ({ n, title: '', group: 'Other' })),
  ];
  const moreActive = more.some((m) => active(m.n.href));
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  useEffect(() => { if (moreActive) setIsMoreOpen(true); }, [moreActive]);

  const row = (n: MobileNavEntry, title: string, sub = false) => {
    const on = active(n.href);
    const name = label(n, title);
    return (
      <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} title={mini ? name : undefined} className={L.row(on, sub, mini)}>
        <Icon name={n.icon} filled={on} size={20} className={L.icon(on)} />
        {mini ? <span className="sr-only">{name}</span> : <span className="truncate">{name}</span>}
      </Link>
    );
  };
  const hot = moreActive && !isMoreOpen;

  return (
    <nav aria-label="Menu" className="flex flex-col gap-0.5">
      {primary.map(({ n, title }) => row(n, title))}
      {more.length > 0 && (
        <>
          <button type="button" onClick={() => setIsMoreOpen((o) => !o)} aria-expanded={isMoreOpen} aria-controls={listId} title={mini ? 'More' : undefined} className={L.more(hot, isMoreOpen, mini)}>
            <Icon name="more_horiz" size={20} className={variant === 'sheet' ? L.icon(hot) : 'opacity-90'} />
            {mini ? <span className="sr-only">More</span> : <span className="flex-1 text-left">More</span>}
            {!mini && <Icon name="keyboard_arrow_down" size={20} className={cls(variant === 'sheet' ? 'text-slate-500 dark:text-slate-400' : 'opacity-70', 'transition-transform duration-200', isMoreOpen && 'rotate-180')} />}
          </button>
          {isMoreOpen && (
            <div id={listId} className="flex flex-col gap-0.5 pb-1">
              {more.map((m, i) => (
                <div key={m.n.href}>
                  {(i === 0 || more[i - 1].group !== m.group) && (mini
                    ? <hr className="my-1.5 border-line/70" />
                    : <div className={L.heading(i === 0)}>{m.group}</div>)}
                  {row(m.n, m.title, true)}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </nav>
  );
}

/** The phone menu sheet's list. */
export function MobileNavMenu(props: { items: MobileNavEntry[]; active: (href: string) => boolean; label: (n: MobileNavEntry, title: string) => string }) {
  return <CompactNav {...props} variant="sheet" />;
}
