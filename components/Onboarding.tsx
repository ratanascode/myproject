'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { DEMO } from '@/lib/db';
import { useInstall } from '@/lib/pwa';
import { cls } from '@/lib/utils';
import { Btn } from './ui';

/** Admin's "get set up" list on the dashboard. Ticks itself as things get done; can be hidden. */
export function SetupChecklist() {
  const { me, settings, rates, savePrefs } = useApp();
  const { customers, products, profiles, quotations } = useData(['customers', 'products', 'profiles', 'quotations']);
  const install = useInstall();
  if (me?.role !== 'admin' || me.prefs?.setup_hidden) return null;
  const y = new Date().getFullYear();
  const items = [
    { done: !!(settings.company as any).logo && !/Mekong Trading/.test(settings.company.name), label: 'Add your company name and logo', href: '/settings?tab=appearance', cta: 'Brand' },
    { done: rates.some((r) => r.effective_date >= `${y}-01-01`), label: `Set this year’s exchange rate (USD → KHR)`, href: '/settings?tab=rates', cta: 'Set rate' },
    { done: customers.length > 0 && !DEMO, label: 'Import your customers and sales', href: '/import', cta: 'Import' },
    { done: products.length > 0 && !DEMO, label: 'Upload your product price list (PDF)', href: '/products', cta: 'Products' },
    { done: profiles.length > 1, label: 'Add your sales staff and choose what they can see', href: '/settings?tab=users', cta: 'Add staff' },
    { done: quotations.some((q) => q.created_by === me.id), label: 'Make your first quotation', href: '/quotations/quick', cta: 'Quick quote' },
    { done: !!settings.last_backup, label: 'Download your first backup', href: '/settings?tab=backup', cta: 'Back up' },
    { done: install.installed, label: 'Install the app on your phone', href: '/settings?tab=appearance', cta: 'How' },
  ];
  const n = items.filter((i) => i.done).length;
  if (n === items.length) return null;
  return (
    <section className="surface p-5 mb-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Get set up</h2>
          <p className="text-sm text-muted">{n} of {items.length} done. Each step ticks itself when it’s finished.</p>
        </div>
        <button className="text-xs underline text-muted hover:text-fg" onClick={() => savePrefs({ setup_hidden: true })}>Hide this list</button>
      </div>
      <div className="h-1.5 rounded-full bg-panel mt-3 overflow-hidden"><div className="h-full bg-brand rounded-full transition-all" style={{ width: `${(n / items.length) * 100}%` }} /></div>
      <ul className="mt-3 grid sm:grid-cols-2 gap-x-6 gap-y-1">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-2.5 py-1.5 text-sm">
            <span className={cls('h-5 w-5 rounded-full grid place-items-center text-[11px] shrink-0', i.done ? 'bg-ok text-white' : 'border border-line')} aria-hidden="true">{i.done ? '✓' : ''}</span>
            <span className={cls('flex-1 min-w-0', i.done && 'text-muted line-through')}>{i.label}</span>
            {!i.done && <Link href={i.href}><Btn className="h-7 text-xs">{i.cta}</Btn></Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}

const SLIDES = (company: string) => [
  { icon: '👋', title: `Welcome to ${company}`, text: 'This is where your team keeps customers, quotations, orders and sales in one place. Here are five things worth knowing — it takes a minute.' },
  { icon: '◫', title: 'Start each day on the Dashboard', text: 'The Today card lists the follow-ups due, and the quick buttons make a quotation, record a payment or add a customer in one click.' },
  { icon: '⌕', title: 'Find anything fast', text: 'Click Search (or press Ctrl+K on a computer) and type a few letters of a customer, quotation, order or product.' },
  { icon: '⚡', title: 'Quotations in seconds', text: 'Use Quick quote on your phone: pick the customer, tap the products, check the total. It builds the full A4 quotation for you to print or send.' },
  { icon: '🔔', title: 'Never miss a due date', text: 'The bell shows overdue deliveries and payments, follow-ups and quotations about to expire. The Calendar shows them by day.' },
  { icon: '📱', title: 'Take it with you', text: 'Install the app on your phone from Settings → Appearance. Changes save on their own — look for “Saved ✓” next to your name.' },
];

/** One-time welcome tour, shown on the dashboard until finished or skipped. */
export function WelcomeTour() {
  const { me, settings, savePrefs } = useApp();
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (me && !me.prefs?.tour_done) { const tm = setTimeout(() => setOpen(true), 600); return () => clearTimeout(tm); } setOpen(false); }, [me?.id, me?.prefs?.tour_done]); // eslint-disable-line
  if (!open || !me) return null;
  const slides = SLIDES(settings.company?.name || 'Sales CRM');
  const s = slides[i];
  const close = () => { setOpen(false); savePrefs({ tour_done: true }); };
  return (
    <div className="backdrop-in no-print fixed inset-0 z-[75] grid place-items-center bg-black/40 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="modal-in w-full max-w-md rounded-2xl border border-line bg-bg shadow-2xl p-6 text-center">
        <div className="text-4xl mb-3" aria-hidden="true">{s.icon}</div>
        <h2 id="tour-title" className="text-lg font-semibold">{s.title}</h2>
        <p className="text-sm text-muted mt-2 leading-relaxed">{s.text}</p>
        <div className="flex justify-center gap-1.5 mt-5" aria-hidden="true">{slides.map((_, j) => <span key={j} className={cls('h-1.5 rounded-full transition-all', j === i ? 'w-5 bg-brand' : 'w-1.5 bg-line')} />)}</div>
        <div className="flex items-center justify-between mt-5">
          <button className="text-sm text-muted underline" onClick={close}>Skip</button>
          <div className="flex gap-2">
            {i > 0 && <Btn onClick={() => setI(i - 1)}>Back</Btn>}
            {i < slides.length - 1 ? <Btn variant="primary" autoFocus onClick={() => setI(i + 1)}>Next</Btn> : <Btn variant="primary" onClick={close}>Let’s go</Btn>}
          </div>
        </div>
      </div>
    </div>
  );
}
