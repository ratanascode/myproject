'use client';
import Link from 'next/link';
import { Copyright } from './Copyright';
import { useSlidingIndicator } from './motion';
import { LiveLinkWatcher } from './LiveLink';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { DEMO } from '@/lib/db';
import { cls } from '@/lib/utils';
import { PageSkeleton } from './ui';
import { CommandPalette } from './CommandPalette';
import { Backdrop } from './Backdrop';
import { useInstall } from '@/lib/pwa';
import { NotificationBell } from './Notifications';
import { SaveStatus } from './SaveStatus';
import { ConfirmHost } from './Confirm';
import { Avatar } from './Avatar';
import { Icon, IconName } from './Icon';
import { CelebrateHost } from './Celebrate';
import { PeekHost } from './Peek';
import { pageShown } from '@/lib/viewTransition';
import { setPage, startLive } from '@/lib/live';
import { runRules } from '@/lib/rules';
import { EditBar, LayoutProvider, useLayout } from './Rearrange';
import { resolveMenu } from '@/lib/layout';
import type { Module } from '@/lib/types';

const NAV: { href: string; key: string; mod: Module; icon: IconName; group: string }[] = [
  { href: '/', key: 'dashboard', mod: 'dashboard', icon: 'space_dashboard', group: 'overview' },
  { href: '/calendar', key: 'calendar', mod: 'dashboard', icon: 'calendar_month', group: 'overview' },
  { href: '/sales', key: 'sales_records', mod: 'customers', icon: 'receipt_long', group: 'overview' },
  { href: '/reports', key: 'reports', mod: 'dashboard', icon: 'pie_chart', group: 'overview' },
  { href: '/reports/management', key: 'monthly_reports', mod: 'dashboard', icon: 'description', group: 'overview' },
  { href: '/customers', key: 'customers', mod: 'customers', icon: 'group', group: 'customers' },
  { href: '/customers/map', key: 'customer_map', mod: 'customers', icon: 'map', group: 'customers' },
  { href: '/customers/compare', key: 'compare', mod: 'customers', icon: 'trending_up', group: 'customers' },
  { href: '/postcards', key: 'postcards', mod: 'postcards', icon: 'mail', group: 'customers' },
  { href: '/products', key: 'products', mod: 'products', icon: 'inventory_2', group: 'selling' },
  { href: '/samples', key: 'samples', mod: 'samples', icon: 'menu_book', group: 'selling' },
  { href: '/quotations', key: 'quotations', mod: 'quotations', icon: 'request_quote', group: 'selling' },
  { href: '/orders', key: 'orders', mod: 'orders', icon: 'local_shipping', group: 'selling' },
  { href: '/documents', key: 'documents', mod: 'orders', icon: 'folder_open', group: 'selling' },
  { href: '/import', key: 'import', mod: 'import', icon: 'upload_file', group: 'admin' },
  { href: '/audit', key: 'audit', mod: 'audit', icon: 'history', group: 'admin' },
  { href: '/settings', key: 'settings', mod: 'settings', icon: 'settings', group: 'admin' },
];
const GROUP_LABEL: Record<string, string> = { overview: 'nav_overview', customers: 'customers', selling: 'nav_selling', admin: 'nav_admin' };

/** Language switch (EN / ខ្មែរ). Currency and dark mode live in Settings → Appearance (or Ctrl+K). */
export function Toggles({ compact }: { compact?: boolean }) {
  const { lang, setLang } = useApp();
  const box = React.useRef<HTMLDivElement>(null), ind = React.useRef<HTMLSpanElement>(null);
  useSlidingIndicator(box, ind, lang);
  const opt = (v: 'en' | 'km', label: string) => (
    <button type="button" role="radio" aria-checked={lang === v} onClick={() => setLang(v)}
      className={cls('btn-fx relative z-[1] h-7 rounded-full text-xs font-medium', lang === v ? 'text-fg' : 'text-muted hover:text-fg')}>{label}</button>
  );
  return (
    <div className={cls('flex items-center', compact && 'justify-center')}>
      <div ref={box} role="radiogroup" aria-label="Language" title="Language" className="relative grid grid-cols-2 w-full max-w-[200px] rounded-full bg-panel p-[3px] ring-1 ring-inset ring-line">
        <span ref={ind} aria-hidden="true" className="seg-indicator rounded-full bg-bg shadow-sm ring-1 ring-line" />
        {opt('en', 'EN')}{opt('km', 'ខ្មែរ')}
      </div>
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  return <LayoutProvider><ShellInner>{children}</ShellInner></LayoutProvider>;
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const { ready, me, t, can, signOut, theme, setTheme, settings, currency, setCurrency } = useApp();
  const L = useLayout();
  const [mdrag, setMdrag] = useState<string | null>(null);
  const logo = (settings.company as any)?.logo as string | undefined;
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const install = useInstall();

  useEffect(() => { if (ready && !me) router.replace('/login'); }, [ready, me, router]);
  useEffect(() => { setOpen(false); pageShown(); setPage(path); }, [path]);
  useEffect(() => { if (!me) return; const stop = startLive(me.id); return stop; }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && me) { const t = setTimeout(() => runRules(me, settings).catch(() => {}), 4000); return () => clearTimeout(t); } }, [ready, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { setCollapsed(localStorage.getItem('pref:sidebar') === 'collapsed'); } catch {} }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch((s) => !s); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  // after logging in, open the start page chosen in the menu layout
  useEffect(() => {
    if (!ready || !me) return;
    let flag: string | null = null; try { flag = sessionStorage.getItem('crm:justLoggedIn'); } catch {}
    if (!flag) return;
    const start = L.menu?.start;
    if (start && start !== '/' && path === '/') { router.replace(start); try { sessionStorage.removeItem('crm:justLoggedIn'); } catch {} return; }
    const tm = setTimeout(() => { try { sessionStorage.removeItem('crm:justLoggedIn'); } catch {} }, 3000);
    return () => clearTimeout(tm);
  }, [ready, me?.id, L.menu?.start]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleCollapsed = () => setCollapsed((c) => { try { localStorage.setItem('pref:sidebar', c ? 'open' : 'collapsed'); } catch {} return !c; });

  // The phone menu's real height (taller on iPhones with a home bar), so bars that sit on top of it are never hidden under it.
  const navRef = React.useRef<HTMLElement>(null);
  useEffect(() => {
    const el = navRef.current; if (!el) return;
    const put = () => document.documentElement.style.setProperty('--bottom-nav', `${el.offsetHeight}px`);
    put(); const ro = new ResizeObserver(put); ro.observe(el, { box: 'border-box' }); window.addEventListener('resize', put);
    return () => { ro.disconnect(); window.removeEventListener('resize', put); };
  }, [ready, !!me]);   // the menu appears once loading is done
  if (!ready || !me) return <div className="min-h-screen p-6 md:p-10 max-w-6xl mx-auto"><PageSkeleton kpis rows={8} /></div>;

  const items = NAV.filter((n) => n.key === 'settings' || can(n.mod, 'view'));
  const active = (h: string) => (h === '/' ? path === '/' : path === h || (path.startsWith(h + '/') && !items.some((i) => i.href !== h && i.href.startsWith(h) && path.startsWith(i.href))));
  const menuAll = resolveMenu(items, L.menu, true);
  const menu = menuAll.filter((n) => !n.hidden);
  const name = (n: { key: string; custom?: string }) => n.custom || t(n.key);
  // keep section headings only while each section's pages stay together
  const grouped = menu.every((n, i) => i === 0 || n.group === menu[i - 1].group || !menu.slice(0, i).some((x) => x.group === n.group));
  const tabs = L.menu ? menu.filter((n) => n.href !== '/settings').slice(0, 4) : menu.filter((n) => ['/', '/customers', '/quotations', '/orders'].includes(n.href));
  const base = (): import('@/lib/layout').MenuLayout => ({ order: menuAll.map((x) => x.href), hidden: menuAll.filter((x) => x.hidden).map((x) => x.href), names: { ...(L.menu?.names || {}) }, start: L.menu?.start });
  const setM = (fn: (m: import('@/lib/layout').MenuLayout) => import('@/lib/layout').MenuLayout) => L.setMenu(fn(base()));
  const swap = (a: number, b: number) => setM((m) => { const o = [...m.order]; if (b < 0 || b >= o.length) return m; [o[a], o[b]] = [o[b], o[a]]; return { ...m, order: o }; });
  const pages = [
    ...menuAll.map((n) => ({ kind: 'Page', label: name(n), href: n.href })),
    // quick switches (they also live in Settings → Appearance)
    { kind: 'Setting', label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', href: '', keywords: 'theme dark light night', run: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
    ...(['USD', 'KHR', 'BOTH'] as const).filter((c) => c !== currency).map((c) => ({ kind: 'Setting', label: c === 'USD' ? 'Show money in US dollars' : c === 'KHR' ? 'Show money in riel (៛)' : 'Show money in dollars and riel', href: '', keywords: 'currency usd khr riel dollar', run: () => setCurrency(c) })),
    { kind: 'Setting', label: 'Display settings', href: '/settings?tab=appearance', keywords: 'appearance currency theme dark background' },
    ...(me?.role === 'admin' ? [{ kind: 'Setting', label: 'Assign sales people to customers', href: '/customers/assign', keywords: 'assign sales person salesperson territory unassigned owner' }] : []),
  ];

  const editMenu = (
    <div className="flex flex-col gap-1.5">
      <label className="px-1 text-[11px] text-muted flex flex-col gap-1">Start page after logging in
        <select className="h-8 rounded-lg border border-line bg-bg px-2 text-sm text-fg" value={L.menu?.start || '/'} onChange={(e) => setM((m) => ({ ...m, start: e.target.value }))}>
          {menu.map((n) => <option key={n.href} value={n.href}>{name(n)}</option>)}
        </select></label>
      <ul className="flex flex-col gap-1" aria-label="Menu pages">
        {menuAll.map((n, i) => (
          <li key={n.href} draggable onDragStart={() => setMdrag(n.href)} onDragEnd={() => setMdrag(null)}
            onDragOver={(e) => { if (mdrag && mdrag !== n.href) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); if (!mdrag) return; setM((m) => { const o = m.order.filter((h) => h !== mdrag); o.splice(o.indexOf(n.href) + (menuAll.findIndex((x) => x.href === mdrag) < i ? 1 : 0), 0, mdrag); return { ...m, order: o }; }); setMdrag(null); }}
            className={cls('flex items-center gap-1 rounded-lg border border-dashed px-1.5 py-1 bg-bg cursor-grab', mdrag === n.href ? 'opacity-40' : '', n.hidden ? 'border-line opacity-55' : 'border-brand/50')}>
            <Icon name="drag_indicator" size={16} className="text-muted" />
            <Icon name={n.icon} size={18} className="text-muted" />
            <input key={n.custom || n.key} defaultValue={name(n)} aria-label={`Name for ${t(n.key)}`} className={cls('min-w-0 flex-1 bg-transparent text-sm px-1 h-7 rounded outline-none focus:bg-panel', n.hidden && 'line-through')}
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== name(n)) setM((m) => ({ ...m, names: { ...m.names, [n.href]: v && v !== t(n.key) ? v : '' } })); }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
            <button className="h-6 w-6 rounded text-xs text-muted hover:text-fg hover:bg-panel" onClick={() => swap(i, i - 1)} aria-label={`Move ${name(n)} up`} title="Move up">↑</button>
            {n.href !== '/settings' && <button className="h-6 px-1.5 rounded text-[11px] font-medium text-brand hover:bg-panel" onClick={() => setM((m) => ({ ...m, hidden: n.hidden ? m.hidden.filter((h) => h !== n.href) : [...m.hidden, n.href] }))}>{n.hidden ? 'Show' : 'Hide'}</button>}
          </li>
        ))}
      </ul>
      <p className="px-1 text-[11px] text-muted">Hidden pages leave the menu, but people can still open them from links and search.</p>
    </div>
  );

  const nav = (mini: boolean) => (L.editing && !mini ? editMenu :
    <nav className="flex flex-col gap-0.5">
      {menu.map((n, i) => (<React.Fragment key={n.href}>
        {grouped && (i === 0 || menu[i - 1].group !== n.group) && (mini ? (i > 0 && <hr className="my-1.5 border-line/70" />)
          : <div className={cls('px-2.5 pb-1 text-[10px] uppercase tracking-[0.12em] text-muted/80', i > 0 && 'pt-3')}>{t(GROUP_LABEL[n.group])}</div>)}
        <Link href={n.href} title={mini ? name(n) : undefined}
          className={cls('flex items-center gap-3 rounded-xl py-2 text-sm transition-colors', mini ? 'justify-center px-0' : 'px-3', active(n.href) ? 'bg-brand text-brandfg font-medium shadow-sm' : 'text-muted hover:text-fg hover:bg-panel')}>
          <Icon name={n.icon} filled={active(n.href)} size={20} className={cls(active(n.href) ? 'icon-pop' : 'opacity-90')} />{!mini && <span className="truncate">{name(n)}</span>}
          {mini && <span className="sr-only">{name(n)}</span>}
        </Link>
      </React.Fragment>))}
    </nav>
  );

  const searchBtn = (mini: boolean) => (
    <button onClick={() => setSearch(true)} title="Quick search (Ctrl+K)"
      className={cls('btn-fx w-full flex items-center gap-2 rounded-lg border border-line bg-canvas text-sm text-muted h-8', mini ? 'justify-center' : 'px-2.5')}>
      <Icon name="search" size={18} />{!mini && <><span className="flex-1 text-left">{t('search')}</span><kbd className="text-[10px] border border-line rounded px-1">Ctrl K</kbd></>}
      {mini && <span className="sr-only">Search</span>}
    </button>
  );


  return (
    <div className="min-h-screen md:flex">
      <Backdrop />
      <aside className={cls('sidebar no-print hidden md:flex shrink-0 flex-col border-r border-line/70 bg-bg px-3 pt-3 pb-4 gap-4 sticky top-0 h-[100dvh] overflow-hidden', L.editing ? 'w-72' : collapsed ? 'w-[60px]' : 'w-[220px]')}>
        <div className={cls('flex items-center pt-1', collapsed ? 'justify-center' : 'justify-between px-2')}>
          {!collapsed && <Link href="/" className="min-w-0 flex items-center gap-2">
            {logo && <img src={logo} alt="" className="h-8 max-w-[44px] object-contain shrink-0" />}
            <span className="min-w-0"><span className="block font-semibold tracking-tight truncate leading-tight">{settings.company?.name || t('app_name')}</span>
            <span className="block text-[11px] text-muted truncate">{DEMO ? 'Demo mode · browser storage' : t('app_name')}</span></span></Link>}
          <button onClick={toggleCollapsed} className="btn-fx h-7 w-7 grid place-items-center rounded-lg text-muted hover:text-fg hover:bg-panel" aria-label={collapsed ? 'Expand menu' : 'Collapse menu'} title={collapsed ? 'Expand menu' : 'Collapse menu'}>
            <Icon name={collapsed ? 'left_panel_open' : 'left_panel_close'} size={20} />
          </button>
        </div>
        <div className={cls('flex gap-1.5', collapsed ? 'flex-col items-center' : 'items-center')}>
          <div className="flex-1 min-w-0 w-full">{searchBtn(collapsed)}</div>
          <NotificationBell />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">{nav(collapsed && !L.editing)}</div>
        <div className="shrink-0 border-t border-line pt-3 space-y-3">
          {!L.editing && <button onClick={L.start} title="Rearrange this page and the menu" className={cls('btn-fx w-full flex items-center gap-2 rounded-lg h-8 text-sm text-muted hover:text-fg hover:bg-panel', collapsed ? 'justify-center' : 'px-2.5')}>
            <Icon name="edit" size={18} />{!collapsed && <span className="truncate">Customize</span>}{collapsed && <span className="sr-only">Customize</span>}</button>}
          {!collapsed && <Toggles />}
          <div className={cls('flex items-center', collapsed ? 'flex-col gap-2' : 'justify-between px-1')}>
            {collapsed && <Link href="/settings?tab=security" title="My profile" className="rounded-full"><Avatar p={me} size={32} /></Link>}
            {!collapsed && <Link href="/settings?tab=security" title="My profile" className="shrink-0 mr-2"><Avatar p={me} size={32} /></Link>}
            {!collapsed && <div className="min-w-0 flex-1">
              <div className="text-sm truncate">{me.name}</div>
              <div className="text-[11px] text-muted truncate flex gap-2">{me.role === 'admin' ? 'Admin' : me.title || 'Staff'}<SaveStatus /></div>
            </div>}
            <button onClick={signOut} className="btn-fx h-8 w-8 grid place-items-center rounded-lg text-muted hover:text-fg hover:bg-panel" title={t('logout')} aria-label={t('logout')}><Icon name="logout" size={19} /></button>
          </div>
        </div>
      </aside>

      <header className="no-print md:hidden sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line/70 bg-bg px-4 h-12">
        <Link href="/" className="flex items-center gap-2 min-w-0">{logo && <img src={logo} alt="" className="h-7 max-w-[40px] object-contain" />}<span className="font-semibold truncate">{settings.company?.name || t('app_name')}</span></Link>
        <span className="flex items-center gap-1 shrink-0"><SaveStatus />
          <button onClick={() => setSearch(true)} className="btn-fx h-8 w-8 grid place-items-center rounded-lg hover:bg-panel" aria-label="Search" title="Search"><Icon name="search" size={21} /></button>
          <NotificationBell align="right" /></span>
      </header>

      {open && (
        <div className="backdrop-in no-print md:hidden fixed inset-0 z-40 bg-black/40" onClick={() => setOpen(false)}>
          <div className="modal-in absolute inset-x-0 bottom-0 max-h-[80vh] rounded-t-xl bg-bg border-t border-line p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] space-y-4 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="min-w-0"><div className="text-sm font-medium truncate">{me.name}</div><div className="text-[11px] text-muted">{me.role === 'admin' ? 'Admin' : me.title || 'Staff'}</div></div>
              <button onClick={signOut} className="text-xs underline text-muted">{t('logout')}</button>
            </div>
            {nav(false)}
            {!L.editing && <button onClick={() => { setOpen(false); L.start(); }} className="btn-fx w-full flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"><Icon name="edit" size={18} />Customize this page and the menu</button>}
            {!install.installed && <Link href="/settings?tab=install" className="btn-fx flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"><img src="/icons/icon-192.png" alt="" className="w-6 h-6 rounded-md" />Install the app on this phone</Link>}
            <Toggles />
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0 p-4 pb-24 md:p-6 lg:p-8 flex flex-col"><EditBar /><LiveLinkWatcher /><div className="flex-1 min-w-0">{children}</div><Copyright className="mt-12 pt-4 border-t border-line/50 text-center" /></main>

      <nav ref={navRef} className="no-print md:hidden fixed inset-x-0 bottom-0 z-30 bg-bg border-t border-line/70 flex pb-[env(safe-area-inset-bottom,0px)]" aria-label="Main">
        {tabs.map((n) => (
          <Link key={n.href} href={n.href} className={cls('flex-1 flex flex-col items-center gap-0.5 py-2 text-[11px] transition-colors', active(n.href) ? 'text-fg font-semibold' : 'text-muted')}>
            <span className={cls('h-7 w-12 grid place-items-center rounded-full transition-colors', active(n.href) && 'bg-soft text-brand')}><Icon name={n.icon} filled={active(n.href)} size={22} className={active(n.href) ? 'icon-pop' : ''} /></span>
            <span className="truncate max-w-full px-1">{n.custom || t(n.key === 'orders' ? 'orders_short' : n.key)}</span>
          </Link>
        ))}
        <button onClick={() => setOpen(true)} className="flex-1 flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted">
          <span className={cls('h-7 w-12 grid place-items-center rounded-full', open && 'bg-soft text-brand')}><Icon name="more_horiz" size={22} /></span>More
        </button>
      </nav>

      <CommandPalette open={search} onClose={() => setSearch(false)} pages={pages} />
      <ConfirmHost />
      <CelebrateHost />
      <PeekHost />
    </div>
  );
}
