'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cache } from '@/lib/db';
import { useApp } from '@/lib/store';
import { customerStats, HEALTH_INFO, CustomerStats } from '@/lib/insights';
import { Badge } from './ui';
import { Spark } from './Spark';
import { CustomerLogo } from './CustomerLogo';
import type { Customer, Order, Profile, Quotation, Sale } from '@/lib/types';

let memo: { sales: any; days: number; map: Map<string, CustomerStats> } | null = null;
/** Health and trend for every customer, worked out once per change of the sales table. */
export function statsFor(sales: Sale[] | null, inactiveDays: number) {
  if (!sales) return new Map<string, CustomerStats>();
  if (memo && memo.sales === sales && memo.days === inactiveDays) return memo.map;
  memo = { sales, days: inactiveDays, map: customerStats(sales, inactiveDays) };
  return memo.map;
}

type Target = { kind: 'customer' | 'order' | 'quotation'; id: string; rect: DOMRect };

function targetOf(el: Element | null): { kind: Target['kind']; id: string; node: HTMLElement } | null {
  const a = el?.closest<HTMLElement>('[data-peek], a[href]');
  if (!a || a.closest('[data-no-peek], .paper, nav, aside')) return null;
  const p = a.dataset.peek;
  if (p) { const [kind, id] = p.split(':'); return { kind: kind as any, id, node: a }; }
  const href = a.getAttribute('href') || '';
  let m = href.match(/^\/customers\/([^/?#]+)$/);
  if (m && !['map', 'compare'].includes(m[1])) return { kind: 'customer', id: m[1], node: a };
  m = href.match(/^\/quotations\/([^/?#]+)$/);
  if (m && !['new', 'quick'].includes(m[1])) return { kind: 'quotation', id: m[1], node: a };
  m = href.match(/^\/orders\?highlight=([^&#]+)/);
  if (m) return { kind: 'order', id: m[1], node: a };
  return null;
}

/** Point at any customer, quotation or order link to see a small card about it. Hold a finger on it on phones. */
export function PeekHost() {
  const [t, setT] = useState<Target | null>(null);
  const showTimer = useRef<any>(null), hideTimer = useRef<any>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const longPress = useRef(false);

  useEffect(() => {
    if (!window.matchMedia('(hover: hover)').matches) return;
    const over = (e: MouseEvent) => {
      if (cardRef.current?.contains(e.target as Node)) { clearTimeout(hideTimer.current); return; }
      const x = targetOf(e.target as Element);
      clearTimeout(showTimer.current);
      if (!x) { clearTimeout(hideTimer.current); hideTimer.current = setTimeout(() => setT(null), 180); return; }
      clearTimeout(hideTimer.current);
      showTimer.current = setTimeout(() => setT({ kind: x.kind, id: x.id, rect: x.node.getBoundingClientRect() }), 380);
    };
    const away = () => { clearTimeout(showTimer.current); setT(null); };
    document.addEventListener('mouseover', over);
    window.addEventListener('scroll', away, true);
    document.addEventListener('mousedown', (e) => { if (!cardRef.current?.contains(e.target as Node)) away(); });
    return () => { document.removeEventListener('mouseover', over); window.removeEventListener('scroll', away, true); };
  }, []);

  // phones: press and hold a link
  useEffect(() => {
    let timer: any;
    const start = (e: TouchEvent) => {
      const x = targetOf(e.target as Element); if (!x) return;
      longPress.current = false;
      timer = setTimeout(() => { longPress.current = true; navigator.vibrate?.(8); setT({ kind: x.kind, id: x.id, rect: x.node.getBoundingClientRect() }); }, 480);
    };
    const cancel = () => clearTimeout(timer);
    const click = (e: MouseEvent) => { if (longPress.current) { e.preventDefault(); e.stopPropagation(); longPress.current = false; } };
    const menu = (e: Event) => { if (targetOf(e.target as Element) && longPress.current) e.preventDefault(); };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', cancel, { passive: true });
    document.addEventListener('touchend', cancel);
    document.addEventListener('click', click, true);
    document.addEventListener('contextmenu', menu);
    return () => { document.removeEventListener('touchstart', start); document.removeEventListener('touchmove', cancel); document.removeEventListener('touchend', cancel); document.removeEventListener('click', click, true); document.removeEventListener('contextmenu', menu); };
  }, []);

  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && setT(null); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  if (!t) return null;
  const W = 300;
  const below = t.rect.bottom + 8 + 220 < window.innerHeight;
  const left = Math.max(12, Math.min(t.rect.left, window.innerWidth - W - 12));
  const style: React.CSSProperties = below ? { top: t.rect.bottom + 8, left, width: W } : { bottom: window.innerHeight - t.rect.top + 8, left, width: W };
  return createPortal(
    <div ref={cardRef} style={{ position: 'fixed', ...style }} className="peek-in z-[70] rounded-2xl border border-line bg-bg shadow-2xl p-3.5 text-sm"
      onMouseLeave={() => { hideTimer.current = setTimeout(() => setT(null), 180); }} role="dialog" aria-label="Preview">
      <PeekBody t={t} close={() => setT(null)} />
    </div>, document.body);
}

function PeekBody({ t, close }: { t: Target; close: () => void }) {
  const { money, settings } = useApp();
  const router = useRouter();
  const customers = (cache.get('customers') || []) as Customer[];
  const profiles = (cache.get('profiles') || []) as Profile[];
  const pname = (id?: string | null) => profiles.find((p) => p.id === id)?.name;
  const go = (href: string) => { close(); router.push(href); };
  if (t.kind === 'customer') {
    const c = customers.find((x) => x.id === t.id);
    if (!c) return <p className="text-muted">Loading…</p>;
    const st = statsFor(cache.get('sales') as Sale[] | null, settings.inactive_days || 60).get(c.id);
    const h = HEALTH_INFO[st?.health || 'none'];
    const owed = ((cache.get('orders') || []) as Order[]).filter((o) => o.customer_id === c.id && o.delivery_status !== 'cancelled').reduce((a, o) => a + Math.max(0, o.total - (o.paid_amount || 0)), 0);
    return (
      <div className="space-y-2.5">
        <div className="flex items-center gap-2.5">
          <CustomerLogo c={c} size={40} />
          <div className="min-w-0"><div className="font-semibold truncate">{c.name}</div><div className="text-xs text-muted truncate">{[c.group_name, pname(c.assigned_to)].filter(Boolean).join(' · ') || c.company || '—'}</div></div>
        </div>
        <div className="flex items-end justify-between gap-3">
          <div><div className="text-[11px] text-muted">Last 12 months</div><div className="font-semibold tabular-nums">{money(st?.last12 || 0)}</div></div>
          {st && <Spark data={st.months} className="w-28 h-8" tone={h.tone === 'ok' ? 'ok' : h.tone === 'warn' ? 'warn' : h.tone === 'bad' ? 'bad' : 'fg'} />}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span title={h.hint}><Badge tone={h.tone}>{h.label}</Badge></span>
          {st?.last && <span className="text-muted">Last order {st.last}</span>}
          {owed > 0.009 && <span className="text-bad">Owes {money(owed)}</span>}
        </div>
        <div className="flex gap-1.5 pt-1">
          {c.phone && <a className="btn-fx h-7 px-2.5 rounded-lg border border-line text-xs grid place-items-center" href={`tel:${c.phone.replace(/\s/g, '')}`}>☎ Call</a>}
          <button className="btn-fx h-7 px-2.5 rounded-lg bg-fg text-bg text-xs ml-auto" onClick={() => go(`/customers/${c.id}`)}>Open →</button>
        </div>
      </div>
    );
  }
  if (t.kind === 'quotation') {
    const q = ((cache.get('quotations') || []) as Quotation[]).find((x) => x.id === t.id);
    if (!q) return <p className="text-muted">Loading…</p>;
    const c = customers.find((x) => x.id === q.customer_id);
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2"><span className="font-semibold">{q.number}</span><Badge tone={q.status === 'accepted' ? 'ok' : q.status === 'sent' ? 'warn' : q.status === 'rejected' ? 'bad' : q.status === 'converted' ? 'solid' : 'gray'}>{q.status}</Badge></div>
        <div className="text-muted truncate">{c?.name || 'No customer'}</div>
        <div className="flex justify-between text-xs text-muted"><span>{q.date}{q.valid_until ? ` · valid until ${q.valid_until}` : ''}</span><span className="text-fg font-semibold text-sm tabular-nums">{money(q.total, q.rate)}</span></div>
        {pname(q.sales_person) && <div className="text-xs text-muted">Sales person: {pname(q.sales_person)}</div>}
        <button className="btn-fx h-7 w-full rounded-lg bg-fg text-bg text-xs" onClick={() => go(`/quotations/${q.id}`)}>Open →</button>
      </div>
    );
  }
  const o = ((cache.get('orders') || []) as Order[]).find((x) => x.id === t.id);
  if (!o) return <p className="text-muted">Loading…</p>;
  const c = customers.find((x) => x.id === o.customer_id);
  const bal = o.total - (o.paid_amount || 0);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2"><span className="font-semibold">{o.number}</span><Badge tone={o.delivery_status === 'delivered' ? 'ok' : o.delivery_status === 'cancelled' ? 'bad' : 'warn'}>{o.delivery_status.replace('_', ' ')}</Badge></div>
      <div className="text-muted truncate">{c?.name}</div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div><div className="text-muted">Total</div><div className="font-semibold text-sm tabular-nums">{money(o.total, o.rate)}</div></div>
        <div><div className="text-muted">Balance</div><div className={bal > 0.009 ? 'font-semibold text-sm text-bad tabular-nums' : 'text-sm'}>{bal > 0.009 ? money(bal, o.rate) : 'Paid ✓'}</div></div>
      </div>
      <div className="text-xs text-muted">{o.items.length} item{o.items.length === 1 ? '' : 's'}{o.delivery_due ? ` · delivery ${o.delivery_due}` : ''}</div>
      <button className="btn-fx h-7 w-full rounded-lg bg-fg text-bg text-xs" onClick={() => go(`/orders?highlight=${o.id}`)}>Open →</button>
    </div>
  );
}
