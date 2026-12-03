'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { DEMO } from '@/lib/db';
import { cls } from '@/lib/utils';
import type { Module } from '@/lib/types';

const NAV: { href: string; key: string; mod: Module; icon: string }[] = [
  { href: '/', key: 'dashboard', mod: 'dashboard', icon: '◫' },
  { href: '/customers', key: 'customers', mod: 'customers', icon: '◎' },
  { href: '/customers/compare', key: 'compare', mod: 'customers', icon: '⇅' },
  { href: '/postcards', key: 'postcards', mod: 'postcards', icon: '▭' },
  { href: '/products', key: 'products', mod: 'products', icon: '▤' },
  { href: '/quotations', key: 'quotations', mod: 'quotations', icon: '▯' },
  { href: '/orders', key: 'orders', mod: 'orders', icon: '⇢' },
  { href: '/import', key: 'import', mod: 'import', icon: '⤓' },
  { href: '/audit', key: 'audit', mod: 'audit', icon: '≡' },
  { href: '/settings', key: 'settings', mod: 'settings', icon: '⚙' },
];

export function Toggles({ compact }: { compact?: boolean }) {
  const { theme, setTheme, lang, setLang, currency, setCurrency } = useApp();
  const seg = 'h-7 px-2 text-xs';
  return (
    <div className={cls('flex flex-wrap items-center gap-2', compact && 'justify-center')}>
      <div className="flex rounded-md border border-line overflow-hidden" title="Currency">
        {(['USD', 'KHR', 'BOTH'] as const).map((c) => (
          <button key={c} onClick={() => setCurrency(c)} className={cls(seg, currency === c ? 'bg-fg text-bg' : 'hover:bg-panel')}>{c === 'BOTH' ? '$+៛' : c}</button>
        ))}
      </div>
      <div className="flex rounded-md border border-line overflow-hidden" title="Language">
        <button onClick={() => setLang('en')} className={cls(seg, lang === 'en' ? 'bg-fg text-bg' : 'hover:bg-panel')}>EN</button>
        <button onClick={() => setLang('km')} className={cls(seg, lang === 'km' ? 'bg-fg text-bg' : 'hover:bg-panel')}>ខ្មែរ</button>
      </div>
      <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className={cls(seg, 'rounded-md border border-line hover:bg-panel')} title="Dark / light mode">
        {theme === 'dark' ? '☀ Light' : '☾ Dark'}
      </button>
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const { ready, me, t, can, signOut } = useApp();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => { if (ready && !me) router.replace('/login'); }, [ready, me, router]);
  useEffect(() => setOpen(false), [path]);

  if (!ready || !me) return <div className="min-h-screen grid place-items-center text-sm text-muted">Loading…</div>;

  const items = NAV.filter((n) => n.key === 'settings' || can(n.mod, 'view'));
  const active = (h: string) => (h === '/' ? path === '/' : path === h || (path.startsWith(h + '/') && !items.some((i) => i.href !== h && i.href.startsWith(h) && path.startsWith(i.href))));

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {items.map((n) => (
        <Link key={n.href} href={n.href}
          className={cls('flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm', active(n.href) ? 'bg-fg text-bg' : 'text-muted hover:text-fg hover:bg-panel')}>
          <span className="w-4 text-center opacity-80">{n.icon}</span>{t(n.key)}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen md:flex">
      <aside className="no-print hidden md:flex w-56 shrink-0 flex-col border-r border-line p-3 gap-4 sticky top-0 h-screen">
        <div className="px-2 pt-1">
          <div className="font-semibold tracking-tight">{t('app_name')}</div>
          {DEMO && <div className="text-[11px] text-muted">Demo mode · browser storage</div>}
        </div>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        <div className="border-t border-line pt-3 space-y-3">
          <Toggles />
          <div className="flex items-center justify-between px-1">
            <div className="min-w-0">
              <div className="text-sm truncate">{me.name}</div>
              <div className="text-[11px] text-muted truncate">{me.role === 'admin' ? 'Admin' : me.title || 'Staff'}</div>
            </div>
            <button onClick={signOut} className="text-xs text-muted hover:text-fg underline">{t('logout')}</button>
          </div>
        </div>
      </aside>

      <header className="no-print md:hidden sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg px-4 h-12">
        <button onClick={() => setOpen(!open)} className="text-lg" aria-label="Menu">☰</button>
        <span className="font-semibold">{t('app_name')}</span>
        <button onClick={signOut} className="text-xs underline text-muted">{t('logout')}</button>
      </header>
      {open && (
        <div className="no-print md:hidden fixed inset-0 z-40 bg-black/40" onClick={() => setOpen(false)}>
          <div className="w-64 h-full bg-bg border-r border-line p-3 space-y-4 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="px-2 text-sm">{me.name}</div>
            {nav}
            <Toggles />
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">{children}</main>
    </div>
  );
}
