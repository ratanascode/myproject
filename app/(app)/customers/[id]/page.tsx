'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Arrow, Growth, Badge, Btn, Card, Denied, Empty, Input, PageHeader, Select, Textarea, PageSkeleton } from '@/components/ui';
import { CustomerForm } from '@/components/CustomerForm';
import { CountUp } from '@/components/motion';
import { cls, daysBetween, fmtPct, groupSum, pct, today } from '@/lib/utils';
import type { Activity, Task } from '@/lib/types';

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { t, can, money, me, settings, audit } = useApp();
  const { customers, sales, quotations, orders, profiles, reload, loading } = useData(['customers', 'sales', 'quotations', 'orders', 'profiles']);
  const [acts, setActs] = useState<Activity[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [edit, setEdit] = useState(false);
  const [note, setNote] = useState({ type: 'note' as Activity['type'], text: '', amount: '' });
  const [task, setTask] = useState({ title: '', due: today() });

  const loadExtras = () => {
    db.list<Activity>('activities', { customer_id: id }).then(setActs);
    db.list<Task>('tasks', { customer_id: id }).then(setTasks);
  };
  useEffect(loadExtras, [id]);

  const c = customers.find((x) => x.id === id);
  const cs = useMemo(() => sales.filter((s) => s.customer_id === id), [sales, id]);
  const y = +today().slice(0, 4);
  const sumY = (yr: number) => cs.filter((s) => s.date.startsWith(String(yr))).reduce((a, s) => a + s.amount, 0);
  const thisY = sumY(y), lastY = sumY(y - 1);
  const byBrand = Array.from(groupSum(cs.filter((s) => s.date >= `${y - 1}`), (s) => s.brand, () => 0).keys()).map((b) => {
    const a = cs.filter((s) => s.brand === b && s.date.startsWith(String(y))).reduce((x, s) => x + s.amount, 0);
    const p = cs.filter((s) => s.brand === b && s.date.startsWith(String(y - 1))).reduce((x, s) => x + s.amount, 0);
    return { b, a, p, g: pct(a, p) };
  }).sort((m, n) => n.a - m.a);
  const last = cs.reduce((m, s) => (s.date > m ? s.date : m), '');
  const inactive = !last || daysBetween(last, today()) > (settings.inactive_days || 60);

  const timeline = useMemo(() => {
    const ev: { date: string; kind: string; text: React.ReactNode; amount?: number }[] = [];
    const inv = new Map<string, { date: string; amount: number; brands: Set<string> }>();
    cs.forEach((s) => { const x = inv.get(s.invoice_no) || { date: s.date, amount: 0, brands: new Set() }; x.amount += s.amount; x.brands.add(s.brand); inv.set(s.invoice_no, x); });
    inv.forEach((v, k) => ev.push({ date: v.date, kind: 'Invoice', text: `${k} · ${Array.from(v.brands).join(', ')}`, amount: v.amount }));
    quotations.filter((q) => q.customer_id === id).forEach((q) => ev.push({ date: q.date, kind: 'Quotation', text: <Link className="underline" href={`/quotations/${q.id}`}>{q.number} · {q.status}</Link>, amount: q.total }));
    orders.filter((o) => o.customer_id === id).forEach((o) => ev.push({ date: o.date, kind: 'Order', text: `${o.number} · ${o.delivery_status.replace('_', ' ')}`, amount: o.total }));
    acts.forEach((a) => ev.push({ date: a.date, kind: a.type[0].toUpperCase() + a.type.slice(1), text: `${a.text}${a.by_name ? ' — ' + a.by_name : ''}`, amount: a.amount }));
    return ev.sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [cs, quotations, orders, acts, id]);
  const [tlLimit, setTlLimit] = useState(25);

  if (!can('customers')) return <Denied />;
  if (loading) return <PageSkeleton kpis rows={8} />;
  if (!c) return <Empty>Customer not found or not visible to you.</Empty>;

  async function addAct() {
    if (!note.text.trim()) return;
    await db.insert('activities', { customer_id: id, type: note.type, text: note.text, amount: note.amount ? +note.amount : undefined, date: today(), by: me!.id, by_name: me!.name });
    await audit('create', 'activity', id, `${note.type}: ${note.text}`);
    setNote({ type: 'note', text: '', amount: '' }); loadExtras();
  }
  async function addTask() {
    if (!task.title.trim()) return;
    await db.insert('tasks', { customer_id: id, title: task.title, due: task.due, done: false, assigned_to: me!.id });
    setTask({ title: '', due: today() }); loadExtras();
  }

  const Info = ({ k, v }: { k: string; v?: React.ReactNode }) => v ? <div className="flex gap-3 text-sm py-1"><span className="w-32 shrink-0 text-muted">{t(k)}</span><span className="min-w-0 break-words">{v}</span></div> : null;
  const tg = c.telegram ? (c.telegram.startsWith('@') ? `https://t.me/${c.telegram.slice(1)}` : `https://t.me/+${c.telegram.replace(/\D/g, '')}`) : '';

  return (
    <div>
      <PageHeader title={<span className="flex items-center gap-2">{c.logo && <img src={c.logo} alt="" className="w-9 h-9 rounded-lg object-contain bg-white border border-line" />}{c.name} {inactive && <Badge tone="warn">{t('inactive')} {last ? daysBetween(last, today()) + 'd' : ''}</Badge>}</span>}
        subtitle={[c.company, c.group_name].filter(Boolean).join(' · ')}
        actions={<>
          {can('postcards') && <Link href={`/postcards?c=${c.id}`}><Btn>Postcard</Btn></Link>}
          {can('quotations', 'create') && <Link href={`/quotations/new?customer=${c.id}`}><Btn>+ {t('quotation')}</Btn></Link>}
          {can('customers', 'edit') && <Btn variant="primary" onClick={() => setEdit(true)}>{t('edit')}</Btn>}
        </>} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-4 lg:col-span-1">
          <Card title="Profile">
            <Info k="contact_person" v={c.contact_person} />
            <Info k="phone" v={c.phone && <a className="underline" href={`tel:${c.phone}`}>{c.phone}</a>} />
            <Info k="telegram" v={c.telegram && <a className="underline" target="_blank" href={tg}>{c.telegram}</a>} />
            <Info k="email" v={c.email && <a className="underline" href={`mailto:${c.email}`}>{c.email}</a>} />
            <Info k="address" v={c.address} />
            <Info k="sales_person" v={profiles.find((p) => p.id === c.assigned_to)?.name} />
            <Info k="payment_terms" v={c.payment_terms} />
            <Info k="credit_limit" v={c.credit_limit ? money(c.credit_limit) : undefined} />
            <Info k="tags" v={c.tags?.length ? <span className="flex gap-1 flex-wrap">{c.tags.map((x) => <Badge key={x}>{x}</Badge>)}</span> : undefined} />
            <Info k="notes" v={c.notes} />
            {c.lat && c.lng ? (
              <div className="mt-3">
                <iframe title="map" className="w-full h-48 rounded-md border border-line grayscale" loading="lazy"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${c.lng - 0.01},${c.lat - 0.007},${c.lng + 0.01},${c.lat + 0.007}&layer=mapnik&marker=${c.lat},${c.lng}`} />
                <a className="text-xs underline text-muted" target="_blank" href={`https://www.google.com/maps?q=${c.lat},${c.lng}`}>Open in Google Maps</a>
              </div>
            ) : null}
          </Card>

          <Card title={t('tasks')}>
            <ul className="space-y-1.5 mb-3">
              {tasks.sort((a, b) => Number(a.done) - Number(b.done) || (a.due < b.due ? -1 : 1)).map((x) => (
                <li key={x.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={x.done} onChange={async (e) => { await db.update('tasks', x.id, { done: e.target.checked }); loadExtras(); }} />
                  <span className={cls('flex-1', x.done && 'line-through text-muted')}>{x.title}</span>
                  {!x.done && <Badge tone={x.due < today() ? 'bad' : daysBetween(today(), x.due) <= 2 ? 'warn' : 'gray'}>{x.due}</Badge>}
                </li>
              ))}
              {!tasks.length && <li className="text-sm text-muted">No reminders.</li>}
            </ul>
            <div className="flex gap-2">
              <Input placeholder="Follow-up…" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} />
              <Input type="date" className="w-36" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} />
              <Btn onClick={addTask}>{t('add')}</Btn>
            </div>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <div className="grid grid-cols-3 gap-3">
            <div className="surface lift p-4"><div className="text-xs text-muted">{y}</div><div className="font-semibold text-lg"><CountUp value={thisY} format={(n) => money(n)} /></div></div>
            <div className="surface lift p-4"><div className="text-xs text-muted">{y - 1}</div><div className="font-semibold text-lg"><CountUp value={lastY} format={(n) => money(n)} /></div></div>
            <div className="surface lift p-4"><div className="text-xs text-muted">{t('growth')}</div><div className="font-semibold"><Growth cur={thisY} prev={lastY} /></div></div>
          </div>
          <Card title={`${t('sales_by_brand')} · ${y} vs ${y - 1}`} bodyClass="p-0">
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{t('brand')}</th><th className="num">{y}</th><th className="num">{y - 1}</th><th className="num">{t('growth')}</th></tr></thead>
              <tbody>{byBrand.map((r) => <tr key={r.b}><td>{r.b}</td><td className="num">{money(r.a)}</td><td className="num">{money(r.p)}</td><td className="num"><Growth cur={r.a} prev={r.p} /></td></tr>)}</tbody>
            </table></div>
          </Card>
          <Card title={t('timeline')}>
            <div className="flex flex-wrap gap-2 mb-4">
              <Select value={note.type} onChange={(e) => setNote({ ...note, type: e.target.value as any })}>
                <option value="note">Note</option><option value="call">Call</option><option value="meeting">Meeting</option><option value="payment">Payment</option>
              </Select>
              <Textarea rows={1} className="flex-1 min-w-[200px]" placeholder="What happened?" value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} />
              {note.type === 'payment' && <Input type="number" className="w-28" placeholder="USD" value={note.amount} onChange={(e) => setNote({ ...note, amount: e.target.value })} />}
              <Btn onClick={addAct}>{t('add')}</Btn>
            </div>
            <ol className="relative border-l border-line ml-1.5 space-y-3 stagger">
              {timeline.slice(0, tlLimit).map((e, i) => (
                <li key={i} className="ml-4 text-sm">
                  <span className="absolute -left-[4.5px] mt-1.5 w-2 h-2 rounded-full bg-fg" />
                  <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-xs text-muted w-20">{e.date}</span><Badge>{e.kind}</Badge><span className="flex-1 min-w-0">{e.text}</span>{e.amount ? <span className="num text-xs">{money(e.amount)}</span> : null}</div>
                </li>
              ))}
            </ol>
            {timeline.length > tlLimit && <button className="text-xs underline mt-3" onClick={() => setTlLimit(tlLimit + 50)}>Show more</button>}
          </Card>
        </div>
      </div>
      {edit && <CustomerForm open initial={c} onClose={() => setEdit(false)} profiles={profiles} groups={Array.from(new Set(customers.map((x) => x.group_name || '').filter(Boolean)))} onSaved={() => reload()} />}
    </div>
  );
}
