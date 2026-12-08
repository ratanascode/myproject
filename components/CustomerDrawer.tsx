'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { HEALTH_INFO, CustomerStats } from '@/lib/insights';
import { goWithTransition } from '@/lib/viewTransition';
import { cls, today } from '@/lib/utils';
import { Badge, Btn, StatusPill } from './ui';
import { QUOTE_TONE } from '@/lib/status';
import { Spark } from './Spark';
import { CustomerLogo } from './CustomerLogo';
import { Person } from './Avatar';
import { SalesPersonSelect } from './AssignSales';
import type { Activity, Customer, Order, Profile, Quotation, Task } from '@/lib/types';

/** Customer details sliding in from the right; the list stays where it was. ↑ ↓ move to the next customer, Esc closes. */
export function CustomerDrawer({ c, stats, profiles, orders, quotations, onClose, onPrev, onNext }: {
  c: Customer | null; stats?: CustomerStats; profiles: Profile[]; orders: Order[]; quotations: Quotation[];
  onClose: () => void; onPrev?: () => void; onNext?: () => void;
}) {
  const { money, can, t, me } = useApp();
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [acts, setActs] = useState<Activity[]>([]);
  const [shown, setShown] = useState<Customer | null>(c);
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (c) { setShown(c); setClosing(false); } else if (shown) { setClosing(true); const x = setTimeout(() => { setShown(null); setClosing(false); }, 260); return () => clearTimeout(x); } }, [c]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!c) return;
    db.list<Task>('tasks', { customer_id: c.id }).then(setTasks).catch(() => setTasks([]));
    db.list<Activity>('activities', { customer_id: c.id }).then(setActs).catch(() => setActs([]));
  }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!c) return;
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); onNext?.(); }
      if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); onPrev?.(); }
      if (e.key === 'Enter') openFull();
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (c) panel.current?.focus(); }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown) return null;
  const x = shown;
  const h = HEALTH_INFO[stats?.health || 'none'];
  const myOrders = orders.filter((o) => o.customer_id === x.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const owed = myOrders.filter((o) => o.delivery_status !== 'cancelled').reduce((a, o) => a + Math.max(0, o.total - (o.paid_amount || 0)), 0);
  const openQ = quotations.filter((q) => q.customer_id === x.id && ['draft', 'sent', 'accepted'].includes(q.status));
  const tg = x.telegram ? (x.telegram.startsWith('@') ? `https://t.me/${x.telegram.slice(1)}` : `https://t.me/+${x.telegram.replace(/\D/g, '')}`) : '';
  const openTasks = tasks.filter((k) => !k.done).sort((a, b) => (a.due < b.due ? -1 : 1));
  const recent = [
    ...myOrders.slice(0, 4).map((o) => ({ d: o.date, k: 'Order', txt: `${o.number} · ${money(o.total, o.rate)}` })),
    ...acts.map((a) => ({ d: a.date, k: a.type[0].toUpperCase() + a.type.slice(1), txt: a.text })),
  ].sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 5);
  function openFull() { goWithTransition(router, `/customers/${x.id}`, panel.current?.querySelector<HTMLElement>('[data-hero]')); }

  return createPortal(
    <div className="fixed inset-0 z-[60] no-print" role="dialog" aria-modal="true" aria-label={x.name}>
      <div className={cls('absolute inset-0 bg-black/25', closing ? 'drawer-fade-out' : 'backdrop-in')} onClick={onClose} />
      <div ref={panel} tabIndex={-1} className={cls('absolute right-0 top-0 bottom-0 w-full sm:w-[440px] bg-bg border-l border-line shadow-2xl flex flex-col outline-none', closing ? 'drawer-out' : 'drawer-in')}>
        <div className="flex items-center gap-1 px-3 h-12 border-b border-line shrink-0">
          <button className="btn-fx h-8 w-8 rounded-lg hover:bg-panel" onClick={onClose} aria-label="Close" title="Close (Esc)">✕</button>
          <span className="text-xs text-muted ml-1 hidden sm:inline">↑ ↓ next customer · Enter opens</span>
          <span className="ml-auto flex gap-1">
            {onPrev && <button className="btn-fx h-8 w-8 rounded-lg hover:bg-panel" onClick={onPrev} aria-label="Previous customer">↑</button>}
            {onNext && <button className="btn-fx h-8 w-8 rounded-lg hover:bg-panel" onClick={onNext} aria-label="Next customer">↓</button>}
          </span>
        </div>
        <div key={x.id} className="flex-1 overflow-y-auto p-5 space-y-5 drawer-body">
          <div data-hero className="flex items-start gap-3">
            <CustomerLogo c={x} size={52} />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold tracking-tight leading-tight">{x.name}</h2>
              <p className="text-sm text-muted">{[x.company !== x.name && x.company, x.group_name].filter(Boolean).join(' · ') || '—'}</p>
              <div className="flex flex-wrap items-center gap-2 mt-1.5"><span title={h.hint}><Badge tone={h.tone}>{h.label}</Badge></span>{me?.role === 'admin' ? <SalesPersonSelect c={x} profiles={profiles} /> : <Person p={profiles.find((p) => p.id === x.assigned_to)} fallback="" />}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {x.phone && <a href={`tel:${x.phone.replace(/\s/g, '')}`}><Btn>☎ Call</Btn></a>}
            {tg && <a href={tg} target="_blank" rel="noreferrer"><Btn>✈ Telegram</Btn></a>}
            {can('quotations', 'create') && <Link href={`/quotations/quick?customer=${x.id}`}><Btn>⚡ Quote</Btn></Link>}
            <Btn variant="primary" className="ml-auto" onClick={openFull}>Open full page →</Btn>
          </div>
          <div className="surface p-4">
            <div className="flex items-end justify-between gap-3">
              <div><div className="text-xs text-muted">Last 12 months</div><div className="text-2xl font-semibold tabular-nums display">{money(stats?.last12 || 0)}</div>
                <div className="text-xs text-muted mt-0.5">{stats?.prev12 ? <>Before: {money(stats.prev12)} · <span className={stats.growth! >= 0 ? 'text-ok' : 'text-bad'}>{stats.growth! >= 0 ? '▲' : '▼'} {Math.abs(stats.growth! * 100).toFixed(0)}%</span></> : 'No sales the year before'}</div></div>
              {stats && <Spark data={stats.months} className="w-32 h-12" tone={h.tone === 'ok' ? 'ok' : h.tone === 'warn' ? 'warn' : h.tone === 'bad' ? 'bad' : 'fg'} />}
            </div>
            <div className="grid grid-cols-3 gap-3 mt-4 pt-3 border-t border-line/70 text-sm">
              <div><div className="text-[11px] text-muted">This year</div><div className="font-medium tabular-nums">{money(stats?.ytd || 0)}</div></div>
              <div><div className="text-[11px] text-muted">Owes</div><div className={cls('font-medium tabular-nums', owed > 0.009 && 'text-bad')}>{owed > 0.009 ? money(owed) : '—'}</div></div>
              <div><div className="text-[11px] text-muted">Last order</div><div className="font-medium">{stats?.last || '—'}</div></div>
            </div>
          </div>
          <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-1.5 text-sm">
            {([['contact_person', x.contact_person], ['phone', x.phone], ['telegram', x.telegram], ['address', x.address], ['payment_terms', x.payment_terms]] as const).filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-muted">{t(k)}</dt><dd className="break-words">{v}</dd></div>
            ))}
          </dl>
          {openTasks.length > 0 && <section><h3 className="text-xs uppercase tracking-wider text-muted mb-2">Follow-ups</h3><ul className="space-y-1.5">{openTasks.slice(0, 4).map((k) => (
            <li key={k.id} className="flex items-center gap-2 text-sm"><span className="flex-1 min-w-0 truncate">{k.title}</span><Badge tone={k.due < today() ? 'bad' : 'gray'}>{k.due}</Badge></li>))}</ul></section>}
          {openQ.length > 0 && <section><h3 className="text-xs uppercase tracking-wider text-muted mb-2">Open quotations</h3><ul className="space-y-1.5">{openQ.map((q) => (
            <li key={q.id} className="flex items-center gap-2 text-sm"><Link className="underline" href={`/quotations/${q.id}`}>{q.number}</Link><StatusPill status={q.status} tone={QUOTE_TONE[q.status]} /><span className="ml-auto tabular-nums">{money(q.total, q.rate)}</span></li>))}</ul></section>}
          <section><h3 className="text-xs uppercase tracking-wider text-muted mb-2">Recent</h3>
            {recent.length ? <ol className="relative border-l border-line ml-1.5 space-y-2.5">{recent.map((e, i) => (
              <li key={i} className="ml-4 text-sm"><span className="absolute -left-[4.5px] mt-1.5 w-2 h-2 rounded-full bg-fg" /><span className="text-xs text-muted mr-2">{e.d}</span><Badge>{e.k}</Badge> <span>{e.txt}</span></li>))}</ol>
              : <p className="text-sm text-muted">Nothing yet.</p>}
          </section>
        </div>
      </div>
    </div>, document.body);
}
