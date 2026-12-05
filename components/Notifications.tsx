'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '@/lib/store';
import { Icon } from './Icon';
import { useData } from '@/lib/useData';
import { cache, db } from '@/lib/db';
import { addDays, cls, daysBetween, today } from '@/lib/utils';
import type { Comment, Task } from '@/lib/types';
import { celebrateOnce } from './Celebrate';

interface Note { id: string; at: string; tone: 'bad' | 'warn' | 'info'; title: string; detail: string; href: string }

/** Everything that needs attention, newest first. */
export function useNotifications() {
  const { me, can, settings } = useApp();
  const { orders, quotations, customers } = useData(['orders', 'quotations', 'customers']);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [sv, setSv] = useState(0);
  useEffect(() => {
    db.all<Task>('tasks', 30_000).then(setTasks).catch(() => {});
    db.all<Comment>('comments', 30_000).then(setComments).catch(() => {});
    db.all('samples', 60_000).then(() => setSv((n) => n + 1)).catch(() => {});
    return cache.subscribe((t) => {
      if (t === 'tasks') setTasks(cache.get('tasks') || []);
      if (t === 'samples') setSv((n) => n + 1);
      if (t === 'comments') { const r = cache.get('comments'); if (r) setComments(r); else db.all<Comment>('comments').then(setComments).catch(() => {}); }
    });
  }, []);
  // a customer accepted a quotation through their link: celebrate once
  useEffect(() => {
    if (!me) return;
    const since = new Date(Date.now() - 3 * 864e5).toISOString();
    quotations.forEach((q: any) => { if (q.accepted_at && q.accepted_at > since && (me.role === 'admin' || q.sales_person === me.id || q.created_by === me.id))
      celebrateOnce('accepted:' + q.id, { title: '🤝 Accepted online!', sub: `${q.accepted_by || 'Your customer'} accepted ${q.number}`, big: true }); });
  }, [quotations, me]);
  return useMemo(() => {
    if (!me) return [];
    const td = today(); const soon = settings.due_soon_days ?? 3;
    const cname = new Map(customers.map((c) => [c.id, c.name]));
    const mine = (sp?: string | null) => me.role === 'admin' || !me.visibility?.only_assigned || sp === me.id;
    const out: Note[] = [];
    if (can('orders')) for (const o of orders) {
      if (!mine(o.sales_person)) continue;
      if (!['delivered', 'cancelled'].includes(o.delivery_status) && o.delivery_due && o.delivery_due < td)
        out.push({ id: 'd' + o.id, at: o.delivery_due, tone: 'bad', title: `Delivery overdue ${daysBetween(o.delivery_due, td)}d`, detail: `${o.number} · ${cname.get(o.customer_id) || ''}`, href: `/orders?highlight=${o.id}` });
      const bal = o.total - (o.paid_amount || 0);
      if (bal > 0.009 && o.delivery_status !== 'cancelled' && o.payment_due && o.payment_due < td)
        out.push({ id: 'p' + o.id, at: o.payment_due, tone: 'bad', title: 'Payment overdue', detail: `${o.number} · ${cname.get(o.customer_id) || ''}`, href: `/orders?highlight=${o.id}` });
      if (o.created_at && o.created_at.slice(0, 10) >= addDays(td, -7) && o.sales_person !== me.id && me.role === 'admin')
        out.push({ id: 'n' + o.id, at: o.created_at.slice(0, 10), tone: 'info', title: 'New order', detail: `${o.number} · ${cname.get(o.customer_id) || ''}`, href: `/orders?highlight=${o.id}` });
    }
    for (const t of tasks) {
      if (t.done || (t.assigned_to && t.assigned_to !== me.id)) continue;
      if (t.due <= td) out.push({ id: 't' + t.id, at: t.due, tone: t.due < td ? 'bad' : 'warn', title: t.due < td ? 'Follow-up overdue' : 'Follow-up today', detail: `${t.title} · ${cname.get(t.customer_id) || ''}`, href: `/customers/${t.customer_id}` });
    }
    if (can('quotations')) for (const q of quotations) {
      if (!['draft', 'sent'].includes(q.status) || !q.valid_until || !mine(q.sales_person)) continue;
      if (q.valid_until >= td && q.valid_until <= addDays(td, soon))
        out.push({ id: 'q' + q.id, at: q.valid_until, tone: 'warn', title: `Quotation expires ${q.valid_until === td ? 'today' : q.valid_until}`, detail: `${q.number} · ${cname.get(q.customer_id || '') || ''}`, href: `/quotations/${q.id}` });
    }
    const month = new Date(Date.now() - 30 * 864e5).toISOString();
    for (const c of comments) {
      if (c.by === me.id || !(c.mentions || []).includes(me.id) || c.created_at < month) continue;
      out.push({ id: 'm' + c.id, at: c.created_at.slice(0, 10), tone: 'info', title: `${c.by_name.split(/[\s(]/)[0]} mentioned you`, detail: c.body, href: c.entity === 'customer' ? `/customers/${c.entity_id}` : c.entity === 'quotation' ? `/quotations/${c.entity_id}` : `/orders?highlight=${c.entity_id}` });
    }
    for (const q of quotations as any[]) {
      if (q.accepted_at && q.accepted_at >= month && q.status === 'accepted' && (me.role === 'admin' || q.sales_person === me.id || q.created_by === me.id))
        out.push({ id: 'acc' + q.id, at: q.accepted_at.slice(0, 10), tone: 'warn', title: 'Accepted online · convert to order', detail: `${q.number} · ${q.accepted_by || cname.get(q.customer_id || '') || ''}`, href: `/quotations/${q.id}` });
    }
    if (+td.slice(8, 10) <= 3 && can('dashboard')) {
      const lm = new Date(Date.UTC(+td.slice(0, 4), +td.slice(5, 7) - 2, 1)).toISOString().slice(0, 7);
      out.push({ id: `review:${lm}`, at: td.slice(0, 7) + '-01', tone: 'info', title: 'Last month’s review is ready', detail: 'Highlights, what to improve, goals and slides', href: '/reports/monthly' });
    }
    if (+td.slice(8, 10) <= 3) for (const r of (me.prefs?.reports || []) as any[]) {
      if (r.monthly) out.push({ id: `rep:${r.id}:${td.slice(0, 7)}`, at: td.slice(0, 7) + '-01', tone: 'info', title: 'Monthly report ready to share', detail: r.name, href: `/reports?r=${r.id}` });
    }
    if (can('samples')) for (const sm of (cache.get('samples') || []) as any[]) {
      if (sm.status === 'out' && sm.return_by && sm.return_by < td && (me.role === 'admin' || sm.given_by === me.id))
        out.push({ id: 'smp' + sm.id, at: sm.return_by, tone: 'warn', title: `${sm.kind === 'book' ? 'Sample book' : 'Hanger'} not returned yet`, detail: `${cname.get(sm.customer_id) || ''} · due ${sm.return_by}`, href: '/samples?filter=overdue' });
    }
    const rank = { bad: 0, warn: 1, info: 2 };
    return out.sort((a, b) => rank[a.tone] - rank[b.tone] || (a.at < b.at ? 1 : -1));
  }, [me, orders, quotations, customers, tasks, comments, sv, settings.due_soon_days, can]);
}

export function NotificationBell({ align = 'left' }: { align?: 'left' | 'right' }) {
  const { me, savePrefs } = useApp();
  const notes = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });
  const seen: string[] = me?.prefs?.notif_seen || [];
  const unread = notes.filter((n) => !seen.includes(n.id)).length;
  useEffect(() => {
    const h = (e: MouseEvent) => { const n = e.target as Node; if (!ref.current?.contains(n) && !pop.current?.contains(n)) setOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);
  const dot = { bad: 'bg-bad', warn: 'bg-warn', info: 'bg-fg' };
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => {
        const r = ref.current!.getBoundingClientRect();
        setPos(align === 'right' ? { top: r.bottom + 8, right: Math.max(12, window.innerWidth - r.right) } : { top: r.bottom + 8, left: Math.min(r.left, window.innerWidth - 372) });
        setOpen(!open);
      }} className="btn-fx relative h-8 w-8 grid place-items-center rounded-lg hover:bg-panel" aria-label={`Notifications${unread ? `, ${unread} new` : ''}`} title="Notifications">
        <Icon name="notifications" filled={open} size={20} />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-bad text-white text-[10px] font-semibold grid place-items-center">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && createPortal(
        <div ref={pop} style={{ position: 'fixed', ...pos }} className="modal-in z-[65] w-[min(360px,calc(100vw-24px))] rounded-2xl border border-line bg-bg shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-line">
            <span className="font-medium text-sm">Notifications</span>
            {notes.length > 0 && <button className="text-xs underline text-muted hover:text-fg" onClick={() => savePrefs({ notif_seen: notes.map((n) => n.id) })}>Mark all as read</button>}
          </div>
          <ul className="max-h-[60vh] overflow-y-auto divide-y divide-line">
            {notes.map((n) => (
              <li key={n.id}>
                <Link href={n.href} onClick={() => { setOpen(false); if (!seen.includes(n.id)) savePrefs({ notif_seen: [...seen, n.id].slice(-500) }); }}
                  className={cls('flex gap-3 px-4 py-2.5 hover:bg-panel', !seen.includes(n.id) && 'bg-panel/50')}>
                  <span className={cls('mt-1.5 h-2 w-2 shrink-0 rounded-full', dot[n.tone])} aria-hidden="true" />
                  <span className="min-w-0 text-sm">
                    <span className={cls('block', !seen.includes(n.id) && 'font-medium')}>{n.title}</span>
                    <span className="block text-xs text-muted truncate">{n.detail}</span>
                  </span>
                </Link>
              </li>
            ))}
            {!notes.length && <li className="px-4 py-10 text-center text-sm text-muted">You’re all caught up.</li>}
          </ul>
        </div>, document.body,
      )}
    </div>
  );
}
