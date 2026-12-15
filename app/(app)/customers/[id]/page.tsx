'use client';
import Link from 'next/link';
import { GooglePlace } from '@/components/GooglePlace';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { CustomerSamples } from '@/components/Samples';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Growth, Badge, Btn, Card, Crumbs, Denied, Empty, Input, Select, Tabs, Textarea, NotFound, PageSkeleton, StatusPill } from '@/components/ui';
import { DELIVERY_TONE, QUOTE_TONE } from '@/lib/status';
import { DataList } from '@/components/DataList';
import { Person } from '@/components/Avatar';
import { confirmDialog } from '@/components/Confirm';
import { toast } from '@/components/Toast';
import { DOC_INFO } from '@/lib/documents';
import { CustomerForm } from '@/components/CustomerForm';
import { CountUp } from '@/components/motion';
import { cls, daysBetween, fmtPct, groupSum, pct, today } from '@/lib/utils';
import type { Activity, Doc, Task } from '@/lib/types';
import { Comments } from '@/components/Comments';
import { Viewers } from '@/components/Viewers';
import { AiCustomer, useAiEnabled } from '@/components/AiHelper';
import { Blocks } from '@/components/Rearrange';
import { Spark } from '@/components/Spark';
import { statsFor } from '@/components/Peek';
import { HEALTH_INFO } from '@/lib/insights';

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { t, can, money, me, settings, audit } = useApp();
  const { customers, sales, quotations, orders, profiles, reload, loading } = useData(['customers', 'sales', 'quotations', 'orders', 'profiles']);
  const [acts, setActs] = useState<Activity[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [edit, setEdit] = useState(false);
  const [note, setNote] = useState({ type: 'note' as Activity['type'], text: '', amount: '' });
  const [task, setTask] = useState({ title: '', due: today() });
  const [tab, setTab] = useState('overview');
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const router = useRouter();
  useEffect(() => { db.list<Doc>('documents', { customer_id: id }).then(setDocs).catch(() => setDocs([])); }, [id]);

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
  const health = useMemo(() => statsFor(sales, settings.inactive_days || 60).get(id), [sales, settings.inactive_days, id]);
  const aiOn = useAiEnabled();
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
  if (!c) return <NotFound title="Customer not found" href="/customers" back="All customers">It may have been deleted or merged, or it belongs to another sales person.</NotFound>;

  async function addAct() {
    if (!note.text.trim()) return;
    await db.insert('activities', { customer_id: id, type: note.type, text: note.text, amount: note.amount ? +note.amount : undefined, date: today(), by: me!.id, by_name: me!.name });
    await audit('create', 'activity', id, `${note.type}: ${note.text}`);
    setNote({ type: 'note', text: '', amount: '' }); loadExtras(); toast('Added to timeline');
  }
  async function addTask() {
    if (!task.title.trim()) return;
    await db.insert('tasks', { customer_id: id, title: task.title, due: task.due, done: false, assigned_to: me!.id });
    setTask({ title: '', due: today() }); loadExtras(); toast('Reminder added');
  }

  const Info = ({ k, v }: { k: string; v?: React.ReactNode }) => v ? <div className="flex gap-3 text-sm py-1"><span className="w-32 shrink-0 text-muted">{t(k)}</span><span className="min-w-0 break-words">{v}</span></div> : null;
  const tg = c.telegram ? (c.telegram.startsWith('@') ? `https://t.me/${c.telegram.slice(1)}` : `https://t.me/+${c.telegram.replace(/\D/g, '')}`) : '';

  const open = orders.filter((o) => o.customer_id === id);
  const owed = open.reduce((a, o) => a + Math.max(0, o.total - (o.paid_amount || 0)), 0);
  const cq = quotations.filter((q) => q.customer_id === id);
  const initials = c.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const openTasks = tasks.filter((x) => !x.done).length;

  async function remove() {
    const n = cs.length;
    if (!(await confirmDialog({ title: `Delete ${c!.name}?`, danger: true, confirmLabel: 'Delete customer',
      message: n ? <>This also deletes their <b>{n} sales lines</b>, orders, notes and tasks. Reports will no longer include them. To combine two customers instead, use Merge on the Customers page.</> : 'This customer has no sales yet.',
      typeToConfirm: n ? 'DELETE' : undefined }))) return;
    await db.remove('customers', c!.id); await audit('delete', 'customer', c!.id, c!.name);
    toast(`${c!.name} deleted`); router.push('/customers');
  }

  const Stat = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="min-w-0"><div className="text-xs text-muted">{label}</div><div className="font-semibold text-lg tabular-nums truncate">{children}</div></div>
  );

  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: t('customers'), href: '/customers' }, { label: c.name }]} />
      {/* header card */}
      <section className="surface p-5 vt-hero">
        <div className="flex flex-wrap items-start gap-4">
          <div className="w-14 h-14 rounded-xl border border-line bg-white grid place-items-center overflow-hidden shrink-0 text-lg font-semibold text-neutral-700">
            {c.logo ? <img src={c.logo} alt="" className="max-w-[85%] max-h-[85%] object-contain" /> : initials}
          </div>
          <div className="min-w-0 flex-1">
            <Viewers className="float-right ml-3" />
            <h1 className="text-xl font-semibold tracking-tight flex flex-wrap items-center gap-2">{c.name}
              {health && <span title={HEALTH_INFO[health.health].hint}><Badge tone={HEALTH_INFO[health.health].tone}>{HEALTH_INFO[health.health].label}</Badge></span>}
              {inactive && <Badge tone="warn">{t('inactive')} {last ? daysBetween(last, today()) + 'd' : ''}</Badge>}
              {(c.tags || []).map((x) => <Badge key={x}>{x}</Badge>)}</h1>
            <p className="text-sm text-muted flex flex-wrap items-center gap-x-2">{[c.company !== c.name && c.company, c.contact_person && `Attn: ${c.contact_person}`, c.group_name].filter(Boolean).join(' · ')}{profiles.find((p) => p.id === c.assigned_to) && <span className="inline-flex items-center gap-1">· <Person p={profiles.find((p) => p.id === c.assigned_to)} /></span>}</p>
            <div className="flex flex-wrap gap-2 mt-3">
              {c.phone && <a href={`tel:${c.phone.replace(/\s/g, '')}`}><Btn>☎ Call</Btn></a>}
              {tg && <a href={tg} target="_blank" rel="noreferrer"><Btn>✈ Telegram</Btn></a>}
              {can('quotations', 'create') && <Link href={`/quotations/new?customer=${c.id}`}><Btn variant="primary">+ {t('quotation')}</Btn></Link>}
              {can('quotations', 'create') && <Link href={`/quotations/quick?customer=${c.id}`}><Btn>⚡ Quick quote</Btn></Link>}
              {can('postcards') && <Link href={`/postcards?c=${c.id}`}><Btn>Postcard</Btn></Link>}
              {can('customers', 'edit') && <Btn onClick={() => setEdit(true)}>{t('edit')}</Btn>}
              {can('customers', 'delete') && <Btn variant="ghost" className="text-muted hover:text-bad" onClick={remove}>{t('delete')}</Btn>}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mt-5 pt-4 border-t border-line/70">
          <Stat label={`${t('total_sales')} ${y}`}><CountUp value={thisY} format={(n) => money(n)} /></Stat>
          <Stat label={String(y - 1)}><CountUp value={lastY} format={(n) => money(n)} /></Stat>
          <Stat label={t('growth')}><Growth cur={thisY} prev={lastY} /></Stat>
          <Stat label={t('balance')}><span className={owed > 0.009 ? 'text-bad' : ''}>{owed > 0.009 ? money(owed) : '—'}</span></Stat>
          <Stat label="Last order">{last || '—'}</Stat>
        </div>
        {health && health.months.some((v) => v) && <div className="mt-4 flex items-center gap-3 text-xs text-muted"><span className="shrink-0">Last 12 months</span><Spark data={health.months} className="flex-1 h-10" tone={health.health === 'growing' ? 'ok' : health.health === 'at_risk' ? 'warn' : health.health === 'lost' ? 'bad' : 'fg'} /></div>}
      </section>

      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'timeline', label: `${t('timeline')} (${timeline.length})` },
        { id: 'quotations', label: `${t('quotations')} (${cq.length})` },
        { id: 'orders', label: `Orders (${open.length})` },
        { id: 'documents', label: `${t('documents')}${docs ? ` (${docs.length})` : ''}` },
      ]} />

      {tab === 'overview' && <Blocks page="customer" label="the customer page" blocks={[
        { id: 'details', label: 'Details', node: (
<Card title="Details">
              <Info k="contact_person" v={c.contact_person} />
              <Info k="phone" v={c.phone && <a className="underline" href={`tel:${c.phone}`}>{c.phone}</a>} />
              <Info k="telegram" v={c.telegram && <a className="underline" target="_blank" href={tg}>{c.telegram}</a>} />
              <Info k="email" v={c.email && <a className="underline" href={`mailto:${c.email}`}>{c.email}</a>} />
              <Info k="address" v={c.address} />
              <Info k="payment_terms" v={c.payment_terms} />
              <Info k="credit_limit" v={c.credit_limit ? money(c.credit_limit) : undefined} />
              <Info k="notes" v={c.notes} />
              {!c.phone && !c.address && can('customers', 'edit') && <button className="text-xs underline text-muted mt-1" onClick={() => setEdit(true)}>Add phone, address and contact person</button>}
              {c.lat && c.lng ? <GooglePlace lat={c.lat} lng={c.lng} name={c.name} className="mt-3" />
                : can('customers', 'edit') ? <button className="mt-2 block text-xs underline text-muted" onClick={() => setEdit(true)}>📍 Add the shop’s location (paste its Google Maps link)</button> : null}
            </Card>
        ) },
        { id: 'tasks', label: t('tasks'), node: (
<Card title={<span className="flex items-center gap-2">{t('tasks')}{openTasks > 0 && <Badge>{openTasks}</Badge>}</span>}>
              <ul className="space-y-1.5 mb-3">
                {tasks.sort((a, b) => Number(a.done) - Number(b.done) || (a.due < b.due ? -1 : 1)).map((x) => (
                  <li key={x.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={x.done} aria-label={`Done: ${x.title}`} onChange={async (e) => { await db.update('tasks', x.id, { done: e.target.checked }); loadExtras(); if (e.target.checked) toast('Task done'); }} />
                    <span className={cls('flex-1', x.done && 'line-through text-muted')}>{x.title}</span>
                    {!x.done && <Badge tone={x.due < today() ? 'bad' : daysBetween(today(), x.due) <= 2 ? 'warn' : 'gray'}>{x.due}</Badge>}
                  </li>
                ))}
                {!tasks.length && <li className="text-sm text-muted">No reminders.</li>}
              </ul>
              <div className="flex gap-2">
                <Input placeholder="Follow-up…" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addTask()} />
                <Input type="date" className="!w-36" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} />
                <Btn onClick={addTask}>{t('add')}</Btn>
              </div>
            </Card>
        ) },
        { id: 'brands', label: t('sales_by_brand'), size: 'full', node: (
<Card title={`${t('sales_by_brand')} · ${y} vs ${y - 1}`} bodyClass="p-0">
              {byBrand.length ? <div className="overflow-x-auto"><table className="tbl">
                <thead><tr><th>{t('brand')}</th><th className="num">{y}</th><th className="num">{y - 1}</th><th className="num">{t('growth')}</th></tr></thead>
                <tbody>{byBrand.map((r) => <tr key={r.b}><td>{r.b}</td><td className="num">{money(r.a)}</td><td className="num">{money(r.p)}</td><td className="num"><Growth cur={r.a} prev={r.p} /></td></tr>)}</tbody>
              </table></div> : <Empty>No sales in {y - 1} or {y} yet.</Empty>}
            </Card>
        ) },
        { id: 'activity', label: 'Latest activity', node: (
<Card title="Latest activity" actions={<button className="text-xs underline" onClick={() => setTab('timeline')}>See all</button>}>
              <TimelineList items={timeline.slice(0, 6)} money={money} />
            </Card>
        ) },
        ...(can('samples') ? [{ id: 'samples', label: 'Samples', node: <CustomerSamples customer={c} /> }] : []),
        { id: 'comments', label: 'Team comments', node: <Comments entity="customer" id={c.id} profiles={profiles} /> },
        ...(aiOn ? [{ id: 'ai', label: 'AI helper', size: 'full' as const, node: <AiCustomer c={c} sales={cs} orders={open} quotations={cq} acts={acts} tasks={tasks} /> }] : []),
      ]} />}

      {tab === 'timeline' && (
        <Card>
          <div className="flex flex-wrap gap-2 mb-4">
            <Select value={note.type} onChange={(e) => setNote({ ...note, type: e.target.value as any })} aria-label="Type">
              <option value="note">Note</option><option value="call">Call</option><option value="meeting">Meeting</option><option value="payment">Payment</option>
            </Select>
            <Textarea rows={1} className="flex-1 min-w-[200px]" placeholder="What happened?" value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} />
            {note.type === 'payment' && <Input type="number" className="!w-28" placeholder="USD" value={note.amount} onChange={(e) => setNote({ ...note, amount: e.target.value })} />}
            <Btn variant="primary" onClick={addAct}>{t('add')}</Btn>
          </div>
          <TimelineList items={timeline.slice(0, tlLimit)} money={money} />
          {timeline.length > tlLimit && <button className="text-xs underline mt-3" onClick={() => setTlLimit(tlLimit + 50)}>Show more</button>}
        </Card>
      )}

      {tab === 'quotations' && <DataList rows={cq} rowKey={(x) => x.id} href={(x) => `/quotations/${x.id}`} initialSort={{ key: 'date', dir: -1 }}
        columns={[
          { key: 'number', label: 'No.', sort: (x) => x.number, render: (x) => <span className="font-medium">{x.number}</span> },
          { key: 'date', label: t('date'), sort: (x) => x.date, render: (x) => x.date },
          { key: 'status', label: t('status'), sort: (x) => x.status, render: (x) => <StatusPill status={x.status} tone={QUOTE_TONE[x.status]} /> },
          { key: 'total', label: t('total'), num: true, sort: (x) => x.total, render: (x) => money(x.total, x.rate) },
        ]}
        empty={<Empty action={can('quotations', 'create') ? <Link href={`/quotations/new?customer=${c.id}`}><Btn variant="primary">+ {t('quotation')}</Btn></Link> : null}>No quotations for {c.name} yet.</Empty>} />}

      {tab === 'orders' && <DataList rows={open} rowKey={(o) => o.id} href={(o) => `/orders?highlight=${o.id}`} initialSort={{ key: 'date', dir: -1 }}
        columns={[
          { key: 'number', label: 'No.', sort: (o) => o.number, render: (o) => <span className="font-medium">{o.number}</span> },
          { key: 'date', label: t('date'), sort: (o) => o.date, render: (o) => o.date },
          { key: 'delivery', label: 'Delivery', sort: (o) => o.delivery_status, render: (o) => <StatusPill status={o.delivery_status} tone={o.delivery_status !== 'delivered' && o.delivery_status !== 'cancelled' && o.delivery_due && o.delivery_due < today() ? 'bad' : DELIVERY_TONE[o.delivery_status]} /> },
          { key: 'total', label: t('total'), num: true, sort: (o) => o.total, render: (o) => money(o.total, o.rate) },
          { key: 'balance', label: t('balance'), num: true, sort: (o) => o.total - o.paid_amount, render: (o) => (o.total - o.paid_amount > 0.009 ? money(o.total - o.paid_amount, o.rate) : '—') },
        ]}
        empty={<Empty icon="box" title="No orders yet" action={can('quotations', 'create') ? <Link href={`/quotations/new?customer=${c.id}`}><Btn variant="primary">+ New quotation</Btn></Link> : null}>Orders for {c.name} appear here when a quotation is converted.</Empty>} />}

      {tab === 'documents' && <DataList rows={docs || []} loading={docs === null} rowKey={(d) => d.id} href={(d) => `/documents/${d.id}`} initialSort={{ key: 'date', dir: -1 }}
        columns={[
          { key: 'number', label: 'No.', sort: (d) => d.number, render: (d) => <span className="font-medium">{d.number}</span> },
          { key: 'kind', label: 'Type', sort: (d) => d.kind, render: (d) => <Badge tone={DOC_INFO[d.kind].tone}>{DOC_INFO[d.kind].label}</Badge> },
          { key: 'date', label: t('date'), sort: (d) => d.date, render: (d) => d.date },
          { key: 'amount', label: t('amount'), num: true, sort: (d) => d.total, render: (d) => (d.kind === 'delivery_note' ? '—' : money(d.total, d.rate)) },
        ]}
        empty={<Empty icon="box">No invoices, receipts or delivery notes yet.</Empty>} />}

      {edit && <CustomerForm open initial={c} onClose={() => setEdit(false)} profiles={profiles} groups={Array.from(new Set(customers.map((x) => x.group_name || '').filter(Boolean)))} onSaved={() => reload()} />}
    </div>
  );
}

function TimelineList({ items, money }: { items: { date: string; kind: string; text: React.ReactNode; amount?: number }[]; money: (n: number) => string }) {
  if (!items.length) return <p className="text-sm text-muted">Nothing yet.</p>;
  return (
    <ol className="relative border-l border-line ml-1.5 space-y-3 stagger">
      {items.map((e, i) => (
        <li key={i} className="ml-4 text-sm">
          <span className="absolute -left-[4.5px] mt-1.5 w-2 h-2 rounded-full bg-fg" />
          <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-xs text-muted w-20">{e.date}</span><Badge>{e.kind}</Badge><span className="flex-1 min-w-0">{e.text}</span>{e.amount ? <span className="num text-xs">{money(e.amount)}</span> : null}</div>
        </li>
      ))}
    </ol>
  );
}
