'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { cls } from '@/lib/utils';

/**
 * The phone menu (the sheet that opens from "More" in the bottom bar, below 768 px only).
 * Six everyday pages at the top; everything else under a collapsible "More", in three small groups.
 * The computer and iPad side menu is separate and unchanged.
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

export function MobileNavMenu({ items, active, label }: {
  items: MobileNavEntry[];
  active: (href: string) => boolean;
  /** the page's name: a name given in Customize wins, else the Title Case label (English; empty = the usual name) or the translation */
  label: (n: MobileNavEntry, title: string) => string;
}) {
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
    return (
      <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
        className={cls('flex items-center gap-3 rounded-xl py-2.5 pr-3 text-[15px] transition-colors', sub ? 'pl-10' : 'pl-3',
          on ? 'bg-soft text-brand font-semibold' : 'text-fg/85 active:bg-panel')}>
        <Icon name={n.icon} filled={on} size={20} className={on ? 'text-brand' : 'text-slate-500 dark:text-slate-400'} />
        <span className="truncate">{label(n, title)}</span>
      </Link>
    );
  };

  return (
    <nav aria-label="Menu" className="flex flex-col gap-0.5">
      {primary.map(({ n, title }) => row(n, title))}
      {more.length > 0 && (
        <>
          <button type="button" onClick={() => setIsMoreOpen((o) => !o)} aria-expanded={isMoreOpen} aria-controls="mobile-more"
            className={cls('flex items-center gap-3 rounded-xl py-2.5 pl-3 pr-3 text-[15px] transition-colors active:bg-panel', moreActive && !isMoreOpen ? 'text-brand font-semibold' : 'text-fg/85')}>
            <Icon name="more_horiz" size={20} className={moreActive && !isMoreOpen ? 'text-brand' : 'text-slate-500 dark:text-slate-400'} />
            <span className="flex-1 text-left">More</span>
            <Icon name="keyboard_arrow_down" size={20} className={cls('text-slate-500 dark:text-slate-400 transition-transform duration-200', isMoreOpen && 'rotate-180')} />
          </button>
          {isMoreOpen && (
            <div id="mobile-more" className="flex flex-col gap-0.5 pb-1">
              {more.map((m, i) => (
                <div key={m.n.href}>
                  {(i === 0 || more[i - 1].group !== m.group) && (
                    <div className={cls('pl-10 pr-3 pb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted', i === 0 ? 'pt-1.5' : 'mt-1.5 pt-2.5 border-t border-line/50')}>{m.group}</div>
                  )}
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
