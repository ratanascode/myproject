'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import Icon from '@/components/Icon';
import { Logo } from '@/components/ui';
import LangSwitch from '@/components/LangSwitch';
import { cls } from '@/lib/utils';

const NAV = [
  { href: '/', label: 'Dashboard', icon: 'dashboard', boss: true },
  { href: '/pos', label: 'Point of Sale', icon: 'pos' },
  { href: '/orders', label: 'Orders', icon: 'orders' },
  { href: '/categories', label: 'Menu categories', icon: 'tag', boss: true },
  { href: '/items', label: 'Menu items', icon: 'cup', boss: true },
  { href: '/tables', label: 'Tables', icon: 'table' },
  { href: '/stock', label: 'Ingredient stock', icon: 'box' },
  { href: '/staff', label: 'Staff', icon: 'staff', boss: true },
  { href: '/attendance', label: 'Staff attendance', icon: 'clock' },
  { href: '/expenses', label: 'Expenses', icon: 'wallet', boss: true },
  { href: '/reports', label: 'Reports', icon: 'chart', boss: true },
  { href: '/closing', label: 'Day closing', icon: 'safe' },
];
const MANAGE = [
  { href: '/mini-app', label: 'Mini App', icon: 'phone', boss: true },
  { href: '/settings', label: 'Settings', icon: 'settings', boss: true },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { phase, shop, me, t, demo, signOut, data } = useApp();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState('');
  const incomingNow = data.orders.filter((o: any) => o.status === 'new').length;
  const lastIncoming = useRef<number | null>(null);
  // a chime and a banner when a customer orders from the Mini App
  useEffect(() => {
    if (phase !== 'ready') return;
    if (lastIncoming.current !== null && incomingNow > lastIncoming.current) {
      setToast('New order from the Mini App');
      try {
        const ac = new AudioContext(); const o = ac.createOscillator(); const g = ac.createGain();
        o.connect(g); g.connect(ac.destination); o.frequency.value = 880; g.gain.setValueAtTime(0.2, ac.currentTime);
        o.start(); o.frequency.setValueAtTime(1320, ac.currentTime + 0.15); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.5); o.stop(ac.currentTime + 0.5);
      } catch {}
      const h = setTimeout(() => setToast(''), 6000);
      lastIncoming.current = incomingNow;
      return () => clearTimeout(h);
    }
    lastIncoming.current = incomingNow;
  }, [incomingNow, phase]);

  useEffect(() => { if (phase === 'signed-out' || phase === 'no-shop') router.replace('/login'); }, [phase, router]);
  useEffect(() => setOpen(false), [path]);
  // cashiers start on the POS
  useEffect(() => { if (phase === 'ready' && me?.role === 'cashier' && path === '/') router.replace('/pos'); }, [phase, me, path, router]);

  if (phase !== 'ready' || !shop) return <div className="min-h-screen grid place-items-center text-stone-400">Loading…</div>;

  const boss = me?.role !== 'cashier';
  const incoming = data.orders.filter((o: any) => o.status === 'new').length;
  const all = [...NAV, ...MANAGE].find((n) => (n.href === '/' ? path === '/' : path.startsWith(n.href)));
  const link = (n: typeof NAV[number]) => {
    const active = n.href === '/' ? path === '/' : path.startsWith(n.href);
    return (
      <Link key={n.href} href={n.href} className={cls('flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition', active ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-lg shadow-orange-900/30' : 'text-white/75 hover:bg-white/5 hover:text-white')}>
        <Icon name={n.icon} /> <span className="flex-1">{t(n.label)}</span>
        {n.href === '/orders' && incoming > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-pink-500 text-white text-xs font-bold grid place-items-center">{incoming}</span>}
      </Link>
    );
  };

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className={cls('fixed inset-y-0 left-0 z-40 w-64 bg-gradient-to-b from-plum-800 to-plum-900 flex flex-col transition-transform no-print', open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0')}>
        <div className="px-5 pt-5 pb-4"><Logo light /></div>
        <div className="mx-3 mb-3 rounded-2xl bg-white/10 p-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-900/60 grid place-items-center text-xl overflow-hidden">{shop.settings.logo ? <img src={shop.settings.logo} alt="" className="w-full h-full object-cover" /> : '☕'}</div>
          <div className="min-w-0"><div className="text-white font-semibold truncate">{shop.settings.name_km || shop.name}</div><div className="text-white/50 text-xs truncate">{t('Café Management & POS')}</div></div>
        </div>
        <nav className="flex-1 overflow-y-auto scroll-thin px-3 space-y-0.5 pb-4">
          {NAV.filter((n) => boss || !n.boss).map(link)}
          {boss && <div className="pt-4 pb-1 px-3 text-[11px] font-bold tracking-widest text-white/40 uppercase">{t('Manage')}</div>}
          {MANAGE.filter((n) => boss || !n.boss).map(link)}
        </nav>
        <div className="p-3 border-t border-white/10">
          <button onClick={signOut} className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-white/60 hover:text-white hover:bg-white/5"><Icon name="logout" />{t('Sign out')}</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 bg-black/40 z-30 lg:hidden" onClick={() => setOpen(false)} />}

      <header className="sticky top-0 z-20 bg-cream/90 backdrop-blur border-b border-stone-200/70 no-print">
        <div className="flex items-center gap-3 px-4 lg:px-7 h-16">
          <button className="lg:hidden p-2 -ml-2" onClick={() => setOpen(true)} aria-label="Menu"><Icon name="menu" /></button>
          <div className="font-bold text-lg">{all ? t(all.label) : ''}</div>
          <div className="ml-auto flex items-center gap-3">
            <LangSwitch />
            <div className="flex items-center gap-2">
              <div className={cls('w-9 h-9 rounded-full grid place-items-center font-bold', demo ? 'bg-amber-400 text-amber-900' : 'bg-orange-500 text-white')}>{demo ? <Icon name="eye" size={18} /> : (me?.name || '?')[0]?.toUpperCase()}</div>
              <div className="hidden sm:block text-sm leading-tight"><div className="font-semibold">{demo ? t('Live demo') : me?.name}</div>{!demo && <div className="text-stone-400 text-xs capitalize">{me?.role}</div>}</div>
            </div>
          </div>
        </div>
      </header>
      <main className="p-4 lg:p-7">{children}</main>
      {toast && <Link href="/orders" onClick={() => setToast('')} className="fixed top-20 right-4 z-50 rounded-2xl bg-pink-600 text-white px-5 py-3 shadow-2xl font-semibold flex items-center gap-2 no-print"><Icon name="bell" size={18} />{toast} →</Link>}
    </div>
  );
}
