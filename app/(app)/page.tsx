'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { CountUp, useFlip, useReducedMotion } from '@/components/motion';
import { BackupReminder } from '@/components/SettingsExtra';
import { SetupChecklist, WelcomeTour } from '@/components/Onboarding';
import { SupportersBanner } from '@/components/SupportersBanner';
import { ForecastCard, GoalCard, LeaderboardCard, RecapCard, TeamFeed } from '@/components/Widgets';
import { Spark } from '@/components/Spark';
import { AiAsk, useAiEnabled } from '@/components/AiHelper';
import { monthlySeries } from '@/lib/insights';
import { toast } from '@/components/Toast';
import { cache } from '@/lib/db';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Badge, Btn, Card, Denied, Input, MultiSelect, PageHeader, Select, PageSkeleton } from '@/components/ui';
import { MONTHS, MONTHS_KM, addDays, cls, daysBetween, fmtPct, groupSum, pct, today } from '@/lib/utils';
import { db } from '@/lib/db';
import type { Activity, Comment, Doc, Target, Task } from '@/lib/types';
import { useEffect } from 'react';

const WIDGETS = ['supporters', 'kpis', 'goals', 'leaderboard', 'ask', 'today', 'feed', 'recap', 'forecast', 'trend', 'brand', 'topBrands', 'topCustomers', 'deliveries', 'invoices', 'targets'] as const;
type W = typeof WIDGETS[number];
const WIDGET_LABEL: Record<W, string> = {
  supporters: 'top_supporters', kpis: 'KPI cards', goals: 'My goal', ask: 'AI helper', leaderboard: 'Leaderboard', feed: 'Team activity', recap: 'Weekly recap', forecast: 'Pipeline forecast', today: 'today', brand: 'sales_by_brand', trend: 'monthly_trend', topCustomers: 'top_customers', topBrands: 'top_brands',
  deliveries: 'overdue_deliveries', invoices: 'unpaid_invoices', targets: 'target_vs_actual',
};

export default function Dashboard() {
  const { me, t, can, money, lang, currentRate, settings, savePrefs, theme } = useApp();
  const router = useRouter();
  const { loading, sales, customers, quotations, orders, profiles } = useData(['sales', 'customers', 'quotations', 'orders', 'profiles']);
  const [targets, setTargets] = useState<Target[]>([]);
  useEffect(() => { db.list<Target>('targets').then(setTargets); }, []);
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    db.all<Task>('tasks', 15_000).then(setTasks).catch(() => {});
    return cache.subscribe((tb) => { if (tb === 'tasks') setTasks(cache.get('tasks') || []); });
  }, []);
  // extra tables for the activity feed, goal streak and weekly recap (kept live by the shared cache)
  const [extra, setExtra] = useState<{ activities: Activity[]; documents: Doc[]; comments: Comment[] }>({ activities: [], documents: [], comments: [] });
  useEffect(() => {
    const T = ['activities', 'documents', 'comments'] as const;
    const pull = () => setExtra({ activities: cache.get('activities') || [], documents: cache.get('documents') || [], comments: cache.get('comments') || [] });
    T.forEach((t) => db.all(t, 30_000).then(pull).catch(() => {}));
    return cache.subscribe((tb) => { if ((T as readonly string[]).includes(tb)) { if (cache.get(tb) === null) db.all(tb).then(pull).catch(() => {}); else pull(); } });
  }, []);

  const y = new Date().getFullYear();
  const [from, setFrom] = useState(`${y}-01-01`);
  const [to, setTo] = useState(today());
  const [brands, setBrands] = useState<string[]>([]);
  const [custs, setCusts] = useState<string[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [customizing, setCustomizing] = useState(false);
  const [drag, setDrag] = useState<W | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const layout = me?.prefs?.dashboard || { order: [...WIDGETS], hidden: [] as string[] };
  // widgets added after someone arranged their dashboard go in at their normal position
  const order: W[] = WIDGETS.reduce((o: W[], w, i) => (o.includes(w) ? o : [...o.slice(0, i), w, ...o.slice(i)]), layout.order.filter((w: W) => WIDGETS.includes(w)));
  const aiOn = useAiEnabled();
  // the AI card only exists when the paid AI helper is switched on
  const hidden: string[] = [...(layout.hidden || []), ...(aiOn ? [] : ['ask'])];
  useFlip(gridRef, [order.join(','), hidden.join(','), customizing]);
  const setLayout = (o: W[], h: string[]) => savePrefs({ dashboard: { order: o, hidden: h } });

  const mine = me?.role !== 'admin' && !me?.visibility?.show_company_totals;
  const base = useMemo(() => sales.filter((s) =>
    (!brands.length || brands.includes(s.brand)) && (!custs.length || custs.includes(s.customer_id)) &&
    (!people.length || people.includes(s.sales_person || '')) && (!mine || s.sales_person === me?.id)), [sales, brands, custs, people, mine, me]);
  const inRange = useMemo(() => base.filter((s) => s.date >= from && s.date <= to), [base, from, to]);

  const preset = (p: string) => {
    const d = new Date(); const yy = d.getFullYear(); const mm = d.getMonth();
    const iso = (x: Date) => x.toISOString().slice(0, 10);
    if (p === 'tm') { setFrom(iso(new Date(Date.UTC(yy, mm, 1)))); setTo(today()); }
    if (p === 'lm') { setFrom(iso(new Date(Date.UTC(yy, mm - 1, 1)))); setTo(iso(new Date(Date.UTC(yy, mm, 0)))); }
    if (p === 'ty') { setFrom(`${yy}-01-01`); setTo(today()); }
    if (p === 'ly') { setFrom(`${yy - 1}-01-01`); setTo(`${yy - 1}-12-31`); }
  };

  if (!can('dashboard')) return <Denied />;

  const totalUSD = inRange.reduce((a, s) => a + s.amount, 0);
  const totalKHR = inRange.reduce((a, s) => a + s.amount * (s.rate || currentRate), 0);
  const newCust = customers.filter((c) => (c.created_at || '').slice(0, 10) >= from && (c.created_at || '').slice(0, 10) <= to).length;
  const ordersIn = orders.filter((o) => o.date >= from && o.date <= to && (!custs.length || custs.includes(o.customer_id)));
  const quotesIn = quotations.filter((q) => q.date >= from && q.date <= to && (!custs.length || custs.includes(q.customer_id || '')));
  const openQ = quotations.filter((q) => ['draft', 'sent', 'accepted'].includes(q.status)).length;
  const conv = quotesIn.length ? (quotesIn.filter((q) => q.status === 'converted').length / quotesIn.length) * 100 : 0;
  const td = today(); const ym = td.slice(0, 7); const lyStart = `${+td.slice(0, 4) - 1}-${td.slice(5, 7)}-01`; const lyEnd = `${+td.slice(0, 4) - 1}${td.slice(4)}`;
  const thisMonth = base.filter((s) => s.date.startsWith(ym) && s.date <= td).reduce((a, s) => a + s.amount, 0);
  const lastYearMonth = base.filter((s) => s.date >= lyStart && s.date <= lyEnd).reduce((a, s) => a + s.amount, 0);
  const mChange = pct(thisMonth, lastYearMonth);

  const byBrand = Array.from(groupSum(inRange, (s) => s.brand, (s) => s.amount)).map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v);
  const cy = +to.slice(0, 4);
  const trend = MONTHS.map((m, i) => {
    const k = String(i + 1).padStart(2, '0');
    return {
      m: lang === 'km' ? MONTHS_KM[i] : m,
      cur: base.filter((s) => s.date.startsWith(`${cy}-${k}`)).reduce((a, s) => a + s.amount, 0) || null,
      prev: base.filter((s) => s.date.startsWith(`${cy - 1}-${k}`)).reduce((a, s) => a + s.amount, 0),
    };
  });
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  const topC = Array.from(groupSum(inRange, (s) => s.customer_id, (s) => s.amount)).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, v]) => ({ id, name: cname.get(id) || id, v }));
  const topB = byBrand.slice(0, 10).map((b) => ({ id: b.name, name: b.name, v: b.v }));

  const dueSoon = settings.due_soon_days ?? 3;
  const tone = (d?: string | null) => !d ? 'gray' : d < td ? 'bad' : daysBetween(td, d) <= dueSoon ? 'warn' : 'ok';
  const lateDeliv = orders.filter((o) => !['delivered', 'cancelled'].includes(o.delivery_status) && o.delivery_due && o.delivery_due <= addDays(td, dueSoon)).sort((a, b) => (a.delivery_due! < b.delivery_due! ? -1 : 1));
  const unpaid = orders.filter((o) => o.total - (o.paid_amount || 0) > 0.009 && o.delivery_status !== 'cancelled').sort((a, b) => ((a.payment_due || '') < (b.payment_due || '') ? -1 : 1));

  const tMonth = +td.slice(5, 7), tYear = +td.slice(0, 4);
  const staff = profiles.filter((p) => me?.role === 'admin' || p.id === me?.id);
  const targetRows = staff.map((p) => {
    const target = targets.find((x) => x.user_id === p.id && x.year === tYear && x.month === tMonth)?.amount || 0;
    const actual = sales.filter((s) => s.sales_person === p.id && s.date.startsWith(ym)).reduce((a, s) => a + s.amount, 0);
    return { p, target, actual };
  }).filter((r) => r.target || r.actual);

  const chartInk = theme === 'dark' ? '#ededed' : '#111111';
  const chartMuted = theme === 'dark' ? '#8a8a8a' : '#8c8c8c';
  const gridC = theme === 'dark' ? '#2d2d2d' : '#e5e5e5';
  const tip = { contentStyle: { background: theme === 'dark' ? '#181818' : '#fff', border: `1px solid ${gridC}`, borderRadius: 6, fontSize: 12 }, formatter: (v: any) => money(+v) };
  const short = (v: number) => (v >= 1000 ? '$' + (v / 1000).toFixed(0) + 'k' : '$' + v);

  const BarList = ({ rows, href }: { rows: { id: string; name: string; v: number }[]; href?: (id: string) => string }) => {
    const max = Math.max(1, ...rows.map((r) => r.v));
    return rows.length ? (
      <ol className="space-y-1.5 stagger">
        {rows.map((r, i) => (
          <li key={r.id} className="grid grid-cols-[1.2rem_minmax(0,1fr)_auto] items-center gap-2 text-sm group" title={`${r.name}: ${money(r.v)}`}>
            <span className="text-muted text-xs">{i + 1}</span>
            <div className="min-w-0">
              <div className="truncate">{href ? <Link className="hover:underline" href={href(r.id)}>{r.name}</Link> : r.name}</div>
              <div className="h-1.5 mt-0.5 rounded-full bg-panel"><div className="bar-grow h-full rounded-full bg-fg group-hover:opacity-70" style={{ width: `${(r.v / max) * 100}%` }} /></div>
            </div>
            <span className="num text-xs">{money(r.v)}</span>
          </li>
        ))}
      </ol>
    ) : <p className="text-sm text-muted">No data</p>;
  };

  const cnameT = new Map(customers.map((c) => [c.id, c.name]));
  const myTasks = tasks.filter((x) => !x.done && (!x.assigned_to || x.assigned_to === me?.id) && x.due <= addDays(td, 1) && cnameT.has(x.customer_id)).sort((a, b) => (a.due < b.due ? -1 : 1));
  const sparkSales = monthlySeries(base, (x) => x.date, (x) => x.amount);
  const sparkCust = monthlySeries(customers, (c) => c.created_at);
  const sparkOrders = monthlySeries(orders.filter((o) => !custs.length || custs.includes(o.customer_id)), (o) => o.date);
  const lyBase = base.filter((x) => x.date.startsWith(String(y - 1)));
  const sparkYoy = MONTHS.map((_, i) => base.filter((x) => x.date.startsWith(`${y}-${String(i + 1).padStart(2, '0')}`)).reduce((a, x) => a + x.amount, 0) - lyBase.filter((x) => x.date.slice(5, 7) === String(i + 1).padStart(2, '0')).reduce((a, x) => a + x.amount, 0)).slice(0, +td.slice(5, 7));
  const widget: Record<W, JSX.Element> = {
    ask: <AiAsk sales={base} customers={customers} profiles={profiles} orders={orders} />,
    goals: <GoalCard sales={sales} targets={targets} quotations={quotations} orders={orders} activities={extra.activities} profiles={profiles} />,
    leaderboard: <LeaderboardCard profiles={profiles} sales={sales} targets={targets} />,
    feed: <TeamFeed orders={orders} quotations={quotations} activities={extra.activities} docs={extra.documents} customers={customers} profiles={profiles} comments={extra.comments} />,
    recap: <RecapCard sales={base} customers={customers} orders={orders} quotations={quotations} activities={extra.activities} />,
    forecast: <ForecastCard quotations={quotations} sales={sales} targets={targets} />,
    supporters: <SupportersBanner customers={customers} sales={sales} />,
    today: (
      <Card title={<span className="flex items-center gap-2">{t('today')}{myTasks.length > 0 && <Badge tone={myTasks.some((x) => x.due < td) ? 'bad' : 'warn'}>{myTasks.length}</Badge>}</span>}>
        {myTasks.length ? <ul className="divide-y divide-line">{myTasks.slice(0, 8).map((x) => (
          <li key={x.id} className="py-1.5 flex items-center gap-2 text-sm">
            <input type="checkbox" aria-label={`Done: ${x.title}`} onChange={async () => { await db.update('tasks', x.id, { done: true }); toast('Task done', 'ok', { action: { label: 'Undo', onClick: () => db.update('tasks', x.id, { done: false }) } }); }} />
            <span className="flex-1 min-w-0 truncate">{x.title} · <Link className="text-muted hover:underline" href={`/customers/${x.customer_id}`}>{cnameT.get(x.customer_id)}</Link></span>
            <Badge tone={x.due < td ? 'bad' : x.due === td ? 'warn' : 'gray'}>{x.due < td ? `${t('overdue')} ${daysBetween(x.due, td)}d` : x.due === td ? t('today') : 'tomorrow'}</Badge>
          </li>))}</ul> : <p className="text-sm text-muted">✓ No follow-ups due. Add reminders on a customer’s page.</p>}
      </Card>
    ),
    kpis: (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi href={`/sales?from=${from}&to=${to}`} label={mine ? 'My Sales' : t('total_sales')} value={<CountUp value={totalUSD} format={(n) => money(n, undefined, 'USD')} />} sub={<CountUp value={totalKHR} format={(n) => '៛' + Math.round(n).toLocaleString()} />} spark={sparkSales} />
        <Kpi label={t('total_customers')} value={<CountUp value={customers.length} format={(n) => Math.round(n).toLocaleString()} />} sub={`+${newCust} ${t('new_customers')}`} spark={sparkCust} />
        <Kpi label={`${t('total_orders')} · ${t('open_quotations')}`} value={`${ordersIn.length} · ${openQ}`} sub={`${t('conversion')}: ${conv.toFixed(0)}%`} spark={sparkOrders} />
        <Kpi label={t('vs_last_year')} value={<CountUp value={thisMonth} format={(n) => money(n, undefined, 'USD')} />}
          sub={<span className={cls(mChange !== null && mChange > 0 && 'text-ok', mChange !== null && mChange < 0 && 'text-bad')}>{mChange !== null && mChange > 0 ? '▲' : mChange !== null && mChange < 0 ? '▼' : ''} {fmtPct(mChange)} vs {money(lastYearMonth, undefined, 'USD')}</span>} spark={sparkYoy} sparkTone={mChange !== null && mChange < 0 ? 'bad' : 'ok'} />
      </div>
    ),
    brand: (
      <Card title={t('sales_by_brand')} actions={<span className="text-[11px] text-muted">Click a bar for details</span>}>
        <div style={{ height: Math.max(180, byBrand.length * 34) }}>
          <ResponsiveContainer>
            <BarChart data={byBrand} layout="vertical" margin={{ left: 8, right: 16 }} style={{ cursor: 'pointer' }}
              onClick={(e: any) => { const n = e?.activePayload?.[0]?.payload?.name; if (n) router.push(`/sales?brand=${encodeURIComponent(n)}&from=${from}&to=${to}`); }}>
              <CartesianGrid horizontal={false} stroke={gridC} />
              <XAxis type="number" tickFormatter={short} stroke={chartMuted} fontSize={11} />
              <YAxis type="category" dataKey="name" width={120} stroke={chartMuted} fontSize={11} />
              <Tooltip {...tip} cursor={{ fill: gridC, opacity: 0.4 }} />
              <Bar dataKey="v" name={t('amount')} fill={chartInk} radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={!reduce} animationDuration={800} animationEasing="ease-out" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    ),
    trend: (
      <Card title={`${t('monthly_trend')} · ${cy} vs ${cy - 1}`} actions={<span className="text-[11px] text-muted">Click a month for details</span>}>
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={trend} margin={{ left: 0, right: 12, top: 8 }} style={{ cursor: 'pointer' }}
              onClick={(e: any) => { const i = e?.activeTooltipIndex; if (i !== undefined && i !== null) router.push(`/sales?month=${cy}-${String(+i + 1).padStart(2, '0')}`); }}>
              <CartesianGrid vertical={false} stroke={gridC} />
              <XAxis dataKey="m" stroke={chartMuted} fontSize={11} />
              <YAxis tickFormatter={short} stroke={chartMuted} fontSize={11} width={48} />
              <Tooltip {...tip} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="prev" name={String(cy - 1)} stroke={chartMuted} strokeDasharray="5 4" strokeWidth={2} dot={false} isAnimationActive={!reduce} animationDuration={900} />
              <Line type="monotone" dataKey="cur" name={String(cy)} stroke={chartInk} strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={!reduce} animationDuration={1200} animationEasing="ease-out" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
    ),
    topCustomers: <Card title={t('top_customers')}><BarList rows={topC} href={(id) => `/customers/${id}`} /></Card>,
    topBrands: <Card title={t('top_brands')}><BarList rows={topB} href={(b) => `/sales?brand=${encodeURIComponent(b)}&from=${from}&to=${to}`} /></Card>,
    deliveries: (
      <Card title={<span className="flex items-center gap-2">{t('overdue_deliveries')} {lateDeliv.some((o) => o.delivery_due! < td) && <Badge tone="bad">{lateDeliv.filter((o) => o.delivery_due! < td).length}</Badge>}</span>} actions={<Link className="text-xs underline" href="/orders">All</Link>}>
        {lateDeliv.length ? <ul className="divide-y divide-line">{lateDeliv.slice(0, 8).map((o) => (
          <li key={o.id} className="py-1.5 flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 truncate"><Link href="/orders" className="hover:underline">{o.number}</Link> · {cname.get(o.customer_id)}</span>
            <Badge tone={tone(o.delivery_due) as any} pulse={o.delivery_due! < td}>{o.delivery_due! < td ? `${t('overdue')} ${daysBetween(o.delivery_due!, td)}d` : `${t('due_soon')} ${o.delivery_due}`}</Badge>
          </li>))}</ul> : <p className="text-sm text-muted">✓ All deliveries on time</p>}
      </Card>
    ),
    invoices: (
      <Card title={t('unpaid_invoices')} actions={<Link className="text-xs underline" href="/orders">All</Link>}>
        {unpaid.length ? <ul className="divide-y divide-line">{unpaid.slice(0, 8).map((o) => (
          <li key={o.id} className="py-1.5 flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">{o.number} · {cname.get(o.customer_id)}</span>
            <span className="flex items-center gap-2 shrink-0"><span className="num text-xs">{money(o.total - o.paid_amount, o.rate)}</span>
              <Badge tone={tone(o.payment_due) as any} pulse={!!o.payment_due && o.payment_due < td}>{o.payment_due && o.payment_due < td ? t('overdue') : o.payment_due || '—'}</Badge></span>
          </li>))}</ul> : <p className="text-sm text-muted">✓ Nothing outstanding</p>}
      </Card>
    ),
    targets: (
      <Card title={`${t('target_vs_actual')} · ${lang === 'km' ? MONTHS_KM[tMonth - 1] : MONTHS[tMonth - 1]} ${tYear}`}>
        {targetRows.length ? <div className="space-y-3">{targetRows.map(({ p, target, actual }) => {
          const r = target ? actual / target : 0;
          return (
            <div key={p.id} className="text-sm">
              <div className="flex justify-between gap-2"><span>{p.name}</span><span className="num text-xs text-muted">{money(actual, undefined, 'USD')} / {money(target, undefined, 'USD')} · {(r * 100).toFixed(0)}%</span></div>
              <div className="h-2 mt-1 rounded-full bg-panel overflow-hidden"><div className={cls('h-full rounded-full', r >= 1 ? 'bg-ok' : 'bg-fg')} style={{ width: `${Math.min(100, r * 100)}%` }} /></div>
            </div>);
        })}</div> : <p className="text-sm text-muted">No targets set. Add them in Settings → Sales targets.</p>}
      </Card>
    ),
  };
  const wide: W[] = ['supporters', 'kpis', 'trend'];

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{new Date().toLocaleDateString(lang === 'km' ? 'km-KH' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{greeting(lang)}, {(me?.name || '').split(/[\s(]/)[0]}</h1>
          {mine && <p className="text-xs text-muted mt-0.5">Showing your own sales</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {can('quotations', 'create') && <><Link href="/quotations/new" className="hidden md:inline-flex"><Btn variant="primary">+ {t('quotation')}</Btn></Link><Link href="/quotations/quick" className="md:hidden"><Btn variant="primary">⚡ Quick quote</Btn></Link></>}
          {can('orders', 'edit') && <Link href="/orders?filter=unpaid"><Btn>Record payment</Btn></Link>}
          {can('customers', 'create') && <Link href="/customers?new=1"><Btn>+ {t('customer')}</Btn></Link>}
          <Btn variant="ghost" onClick={() => setCustomizing(!customizing)}>{customizing ? t('done') : t('customize')}</Btn>
        </div>
      </header>

      <WelcomeTour />
      <SetupChecklist />
      <BackupReminder />
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <Select onChange={(e) => preset(e.target.value)} defaultValue="ty">
          <option value="tm">This month</option><option value="lm">Last month</option><option value="ty">This year</option><option value="ly">Last year</option>
        </Select>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="!w-[150px]" />
        <span className="text-muted text-sm">→</span>
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="!w-[150px]" />
        <MultiSelect label={t('brand')} value={brands} onChange={setBrands} options={Array.from(new Set(sales.map((s) => s.brand))).sort().map((b) => ({ value: b, label: b }))} />
        <MultiSelect label={t('customer')} value={custs} onChange={setCusts} options={customers.map((c) => ({ value: c.id, label: c.name }))} />
        {me?.role === 'admin' && <MultiSelect label={t('sales_person')} value={people} onChange={setPeople} options={profiles.map((p) => ({ value: p.id, label: p.name }))} />}
      </div>

      {customizing && (
        <div className="mb-4 rounded-lg border border-dashed border-line p-3 text-sm flex flex-wrap gap-3 items-center">
          <span className="text-muted">Show / hide widgets (drag cards to reorder):</span>
          {WIDGETS.filter((w) => aiOn || w !== 'ask').map((w) => (
            <label key={w} className="flex items-center gap-1.5">
              <input type="checkbox" checked={!hidden.includes(w)} onChange={(e) => setLayout(order, (e.target.checked ? hidden.filter((x) => x !== w) : [...hidden, w]).filter((x) => aiOn || x !== 'ask'))} />
              {['kpis', 'goals', 'leaderboard', 'ask', 'feed', 'recap', 'forecast'].includes(w) ? WIDGET_LABEL[w] : t(WIDGET_LABEL[w])}
            </label>
          ))}
          <button className="underline text-muted" onClick={() => setLayout([...WIDGETS], [])}>Reset</button>
        </div>
      )}

      {loading ? <PageSkeleton kpis rows={8} /> : (
        <div ref={gridRef} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {order.filter((w) => !hidden.includes(w)).map((w) => (
            <div key={w} data-flip={w} className={cls(wide.includes(w) && 'lg:col-span-2', customizing && 'cursor-move ring-2 ring-line ring-offset-2 ring-offset-canvas rounded-2xl', drag === w && 'opacity-40')}
              draggable={customizing}
              onDragStart={() => setDrag(w)} onDragEnd={() => setDrag(null)}
              onDragOver={(e) => { if (!customizing) return; e.preventDefault(); if (drag && drag !== w) { const o = order.filter((x) => x !== drag); o.splice(o.indexOf(w) + (order.indexOf(drag) < order.indexOf(w) ? 1 : 0), 0, drag); if (o.join() !== order.join()) setLayout(o, hidden); } }}
              onDrop={(e) => e.preventDefault()}>
              {widget[w]}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, href, spark, sparkTone = 'fg' }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string; spark?: number[]; sparkTone?: 'fg' | 'ok' | 'bad' }) {
  const body = (
    <>
      <div className="text-xs text-muted">{label}</div>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0"><div className="text-xl font-semibold mt-1 tabular-nums">{value}</div>
        {sub && <div className="text-xs text-muted mt-1">{sub}</div>}</div>
        {spark && spark.some((v) => v) && <Spark data={spark} className="w-16 sm:w-20 h-9 shrink-0 mb-0.5 hidden min-[380px]:block" tone={sparkTone} label={`${label}, last 12 months`} />}
      </div>
    </>
  );
  return href ? <Link href={href} className="surface lift p-4 block" title="See the sales lines">{body}</Link> : <div className="surface lift p-4">{body}</div>;
}

function greeting(lang: string) {
  const h = new Date().getHours();
  if (lang === 'km') return h < 12 ? 'អរុណសួស្តី' : h < 17 ? 'ទិវាសួស្តី' : 'សាយ័ណ្ហសួស្តី';
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
