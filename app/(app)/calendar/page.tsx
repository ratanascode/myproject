'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { cache, db } from '@/lib/db';
import { Btn, Denied, PageHeader } from '@/components/ui';
import { MONTHS, MONTHS_KM, cls, today } from '@/lib/utils';
import type { Task } from '@/lib/types';

type Kind = 'delivery' | 'payment' | 'task' | 'quote';
interface Ev { date: string; kind: Kind; title: string; sub: string; href: string; late: boolean; done?: boolean }
const KIND: Record<Kind, { label: string; dot: string }> = {
  delivery: { label: 'Delivery due', dot: 'bg-fg' },
  payment: { label: 'Payment due', dot: 'bg-warn' },
  task: { label: 'Follow-up', dot: 'bg-ok' },
  quote: { label: 'Quotation expires', dot: 'bg-muted' },
};
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WD_KM = ['ច័ន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហ', 'សុក្រ', 'សៅរ៍', 'អាទិត្យ'];

export default function Calendar() {
  const { t, can, me, lang } = useApp();
  const { orders, quotations, customers } = useData(['orders', 'quotations', 'customers']);
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    db.all<Task>('tasks', 15_000).then(setTasks).catch(() => {});
    return cache.subscribe((tb) => { if (tb === 'tasks') setTasks(cache.get('tasks') || []); });
  }, []);
  const td = today();
  const [ym, setYm] = useState(td.slice(0, 7));
  const [show, setShow] = useState<Record<Kind, boolean>>({ delivery: true, payment: true, task: true, quote: true });
  const [sel, setSel] = useState(td);

  const events = useMemo(() => {
    const cname = new Map(customers.map((c) => [c.id, c.name]));
    const mine = (sp?: string | null) => me?.role === 'admin' || !me?.visibility?.only_assigned || sp === me?.id;
    const out: Ev[] = [];
    for (const o of orders) {
      if (!mine(o.sales_person) || o.delivery_status === 'cancelled') continue;
      if (o.delivery_due) out.push({ date: o.delivery_due, kind: 'delivery', title: o.number, sub: cname.get(o.customer_id) || '', href: `/orders?highlight=${o.id}`, late: o.delivery_status !== 'delivered' && o.delivery_due < td, done: o.delivery_status === 'delivered' });
      if (o.payment_due && o.total - (o.paid_amount || 0) > 0.009) out.push({ date: o.payment_due, kind: 'payment', title: o.number, sub: cname.get(o.customer_id) || '', href: `/orders?highlight=${o.id}`, late: o.payment_due < td });
    }
    for (const x of tasks) if (cname.has(x.customer_id) && (!x.assigned_to || x.assigned_to === me?.id || me?.role === 'admin'))
      out.push({ date: x.due, kind: 'task', title: x.title, sub: cname.get(x.customer_id) || '', href: `/customers/${x.customer_id}`, late: !x.done && x.due < td, done: x.done });
    for (const q of quotations) if (q.valid_until && ['draft', 'sent'].includes(q.status) && mine(q.sales_person))
      out.push({ date: q.valid_until, kind: 'quote', title: q.number, sub: cname.get(q.customer_id || '') || '', href: `/quotations/${q.id}`, late: q.valid_until < td });
    return out.filter((e) => show[e.kind]);
  }, [orders, quotations, customers, tasks, show, me, td]);

  if (!can('dashboard')) return <Denied />;
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  const byDay = new Map<string, Ev[]>();
  events.forEach((e) => byDay.set(e.date, [...(byDay.get(e.date) || []), e]));
  const shift = (d: number) => { const x = new Date(Date.UTC(y, m - 1 + d, 1)); setYm(x.toISOString().slice(0, 7)); };
  const monthName = `${(lang === 'km' ? MONTHS_KM : MONTHS)[m - 1]} ${y}`;
  const agenda = events.filter((e) => e.date.startsWith(ym)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const Chip = ({ e }: { e: Ev }) => (
    <Link href={e.href} title={`${KIND[e.kind].label}: ${e.title} · ${e.sub}`}
      className={cls('flex items-center gap-1 rounded px-1 py-0.5 text-[11px] leading-tight truncate hover:bg-panel', e.late && 'text-bad font-medium', e.done && 'line-through text-muted')}>
      <span className={cls('h-1.5 w-1.5 rounded-full shrink-0', e.late ? 'bg-bad' : KIND[e.kind].dot)} aria-hidden="true" /><span className="truncate">{e.title}</span>
    </Link>
  );

  return (
    <div>
      <PageHeader title={t('calendar')} subtitle="Deliveries, payments, follow-ups and quotation expiry dates"
        actions={<>
          <Btn onClick={() => shift(-1)} aria-label="Previous month">‹</Btn>
          <span className="min-w-[9rem] text-center font-medium">{monthName}</span>
          <Btn onClick={() => shift(1)} aria-label="Next month">›</Btn>
          <Btn onClick={() => { setYm(td.slice(0, 7)); setSel(td); }}>{t('today')}</Btn>
        </>} />
      <div className="flex flex-wrap gap-3 mb-3 text-sm">
        {(Object.keys(KIND) as Kind[]).map((k) => (
          <label key={k} className="flex items-center gap-1.5 surface !rounded-full px-3 h-8 cursor-pointer">
            <input type="checkbox" checked={show[k]} onChange={(e) => setShow({ ...show, [k]: e.target.checked })} />
            <span className={cls('h-2 w-2 rounded-full', KIND[k].dot)} aria-hidden="true" />{KIND[k].label}
          </label>
        ))}
        <span className="flex items-center gap-1.5 text-xs text-muted"><span className="h-2 w-2 rounded-full bg-bad" />overdue</span>
      </div>
      {/* month grid: tablets and computers */}
      <div className="hidden md:block surface overflow-hidden">
        <div className="grid grid-cols-7 border-b border-line text-xs text-muted">{(lang === 'km' ? WD_KM : WD).map((d) => <div key={d} className="px-2 py-2">{d}</div>)}</div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => {
            const ev = d ? byDay.get(d) || [] : [];
            return (
              <div key={i} className={cls('min-h-[112px] border-b border-r border-line/70 p-1.5', !d && 'bg-panel/40', (i + 1) % 7 === 0 && 'border-r-0')}>
                {d && <>
                  <div className={cls('text-xs mb-1 w-6 h-6 grid place-items-center rounded-full', d === td && 'bg-brand text-brandfg font-semibold')}>{+d.slice(8)}</div>
                  <div className="space-y-0.5">{ev.slice(0, 4).map((e, j) => <Chip key={j} e={e} />)}
                    {ev.length > 4 && <button className="text-[11px] text-muted underline px-1" onClick={() => setSel(d)}>+{ev.length - 4} more</button>}</div>
                </>}
              </div>
            );
          })}
        </div>
      </div>
      {/* agenda list: phones (and the chosen day on computers) */}
      <div className="md:hidden space-y-2">
        {agenda.length ? agenda.map((e, i) => (
          <Link key={i} href={e.href} className="surface p-3 flex items-center gap-3">
            <div className={cls('w-11 text-center shrink-0 rounded-lg py-1', e.date === td ? 'bg-brand text-brandfg' : 'bg-panel')}><div className="text-[10px] uppercase">{(lang === 'km' ? MONTHS_KM : MONTHS)[+e.date.slice(5, 7) - 1].slice(0, 3)}</div><div className="font-semibold">{+e.date.slice(8)}</div></div>
            <div className="min-w-0 flex-1"><div className={cls('text-sm font-medium truncate', e.late && 'text-bad')}>{e.title}</div><div className="text-xs text-muted truncate">{KIND[e.kind].label} · {e.sub}</div></div>
            <span className="text-muted" aria-hidden="true">›</span>
          </Link>
        )) : <div className="surface p-8 text-center text-sm text-muted">Nothing scheduled in {monthName}.</div>}
      </div>
      {byDay.get(sel)?.length ? (
        <div className="hidden md:block surface p-4 mt-4">
          <div className="text-sm font-medium mb-2">{sel}</div>
          <ul className="divide-y divide-line">{byDay.get(sel)!.map((e, i) => <li key={i} className="py-1.5 text-sm flex gap-2"><span className="text-muted w-36 shrink-0">{KIND[e.kind].label}</span><Link className={cls('hover:underline', e.late && 'text-bad')} href={e.href}>{e.title}</Link><span className="text-muted truncate">· {e.sub}</span></li>)}</ul>
        </div>
      ) : null}
    </div>
  );
}
