'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { CountUp, useReducedMotion, useSlidingIndicator } from '@/components/motion';
import { Blocks, useLayout } from '@/components/Rearrange';
import { Icon } from '@/components/Icon';
import { HomeSlides } from '@/components/HomeSlides';
import { BackupReminder } from '@/components/SettingsExtra';
import { SetupChecklist, WelcomeTour } from '@/components/Onboarding';
import { SupportersBanner } from '@/components/SupportersBanner';
import { ForecastCard, GoalCard, LeaderboardCard, RecapCard, TeamFeed } from '@/components/Widgets';
import { Spark } from '@/components/Spark';
import { isExcelSale } from '@/components/SalesSources';
import { AiAsk, useAiEnabled } from '@/components/AiHelper';
import { monthlySeries } from '@/lib/insights';
import { useChartColors } from '@/lib/useChartColors';
import { toast } from '@/components/Toast';
import { cache } from '@/lib/db';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartTip } from '@/components/ChartTip';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Badge, Btn, Card, Denied, MultiSelect, PageSkeleton, Skeleton } from '@/components/ui';
import { MONTHS, MONTHS_KM, addDays, cls, daysBetween, fmtPct, groupSum, pct, today } from '@/lib/utils';
import { db } from '@/lib/db';
import type { Activity, Comment, Doc, Target, Task } from '@/lib/types';
import { useEffect } from 'react';

const WIDGET_LABEL: Record<string, string> = {
  supporters: 'top_supporters', today: 'today', brand: 'sales_by_brand', trend: 'monthly_trend', topCustomers: 'top_customers', topBrands: 'top_brands',
  deliveries: 'overdue_deliveries', invoices: 'unpaid_invoices', targets: 'target_vs_actual',
};

export default function Dashboard() {
  const { me, t, can, money, lang, currentRate, settings, savePrefs, theme, currency } = useApp();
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
  // What the filter bar shows (updates at once) …
  const [fromL, setFrom] = useState(`${y}-01-01`);
  const [toL, setTo] = useState(today());
  const [brandsL, setBrands] = useState<string[]>([]);
  const [custsL, setCusts] = useState<string[]>([]);
  const [peopleL, setPeople] = useState<string[]>([]);
  // … and what the cards and charts are drawn with: React works it out in the background, so typing,
  // clicking and switching currency never wait for the sums. While it catches up, `stale` is true.
  const live = useMemo(() => ({ from: fromL, to: toL, brands: brandsL, custs: custsL, people: peopleL, money, currency }), [fromL, toL, brandsL, custsL, peopleL, money, currency]);
  const deferred = useDeferredValue(live);
  const { from, to, brands, custs, people } = deferred;
  const dMoney = deferred.money;
  const khrFirst = deferred.currency === 'KHR';   // the cards lead with riel when KHR is chosen
  const stale = deferred !== live;
  const L = useLayout();
  const reduce = useReducedMotion();
  const cc = useChartColors();

  const aiOn = useAiEnabled();


  const mine = me?.role !== 'admin' && !me?.visibility?.show_company_totals;
  const base = useMemo(() => sales.filter((s) =>
    (!brands.length || brands.includes(s.brand)) && (!custs.length || custs.includes(s.customer_id)) &&
    (!people.length || people.includes(s.sales_person || '')) && (!mine || s.sales_person === me?.id)), [sales, brands, custs, people, mine, me]);
  const inRange = useMemo(() => base.filter((s) => s.date >= from && s.date <= to), [base, from, to]);

  const presetRange = (p: string): [string, string] | null => {
    const d = new Date(); const yy = d.getFullYear(); const mm = d.getMonth();
    const iso = (x: Date) => x.toISOString().slice(0, 10);
    if (p === 'tm') return [iso(new Date(Date.UTC(yy, mm, 1))), today()];
    if (p === 'lm') return [iso(new Date(Date.UTC(yy, mm - 1, 1))), iso(new Date(Date.UTC(yy, mm, 0)))];
    if (p === 'ty') return [`${yy}-01-01`, today()];
    if (p === 'ly') return [`${yy - 1}-01-01`, `${yy - 1}-12-31`];
    return null;
  };
  const preset = (p: string) => { const r = presetRange(p); if (r) { setFrom(r[0]); setTo(r[1]); } };
  const shownPreset = ['tm', 'lm', 'ty', 'ly'].find((p) => { const r = presetRange(p); return r && r[0] === fromL && r[1] === toL; }) || 'custom';

  const calc = useMemo(() => {
    const totalUSD = inRange.reduce((a, s) => a + s.amount, 0);
    // when sales come from the Excel link, say how much of the total comes from elsewhere (orders, uploads, by hand)
    const hasExcel = base.some(isExcelSale);
    const notExcel = hasExcel ? inRange.filter((s) => !isExcelSale(s)) : [];
    const notExcelTotal = notExcel.reduce((a, s) => a + s.amount, 0);
    const notExcelOrders = new Set(notExcel.filter((s) => s.order_id).map((s) => s.order_id)).size;
    const notExcelOther = notExcel.filter((s) => !s.order_id).length;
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
    const lateDeliv = orders.filter((o) => !['delivered', 'cancelled'].includes(o.delivery_status) && o.delivery_due && o.delivery_due <= addDays(td, dueSoon)).sort((a, b) => (a.delivery_due! < b.delivery_due! ? -1 : 1));
    const unpaid = orders.filter((o) => o.total - (o.paid_amount || 0) > 0.009 && o.delivery_status !== 'cancelled').sort((a, b) => ((a.payment_due || '') < (b.payment_due || '') ? -1 : 1));

    const tMonth = +td.slice(5, 7), tYear = +td.slice(0, 4);
    const staff = profiles.filter((p) => me?.role === 'admin' || p.id === me?.id);
    const targetRows = staff.map((p) => {
      const target = targets.find((x) => x.user_id === p.id && x.year === tYear && x.month === tMonth)?.amount || 0;
      const actual = sales.filter((s) => s.sales_person === p.id && s.date.startsWith(ym)).reduce((a, s) => a + s.amount, 0);
      return { p, target, actual };
    }).filter((r) => r.target || r.actual);
    const sparkSales = monthlySeries(base, (x) => x.date, (x) => x.amount);
    const sparkCust = monthlySeries(customers, (c) => c.created_at);
    const sparkOrders = monthlySeries(orders.filter((o) => !custs.length || custs.includes(o.customer_id)), (o) => o.date);
    const lyBase = base.filter((x) => x.date.startsWith(String(y - 1)));
    const sparkYoy = MONTHS.map((_, i) => base.filter((x) => x.date.startsWith(`${y}-${String(i + 1).padStart(2, '0')}`)).reduce((a, x) => a + x.amount, 0) - lyBase.filter((x) => x.date.slice(5, 7) === String(i + 1).padStart(2, '0')).reduce((a, x) => a + x.amount, 0)).slice(0, +td.slice(5, 7));
    return { hasExcel, notExcelTotal, notExcelOrders, notExcelOther, totalUSD, totalKHR, newCust, ordersIn, openQ, conv, td, thisMonth, lastYearMonth, mChange, byBrand, cy, trend, cname, topC, topB, dueSoon, lateDeliv, unpaid, tMonth, tYear, targetRows, sparkSales, sparkCust, sparkOrders, sparkYoy };
  }, [base, inRange, from, to, custs, sales, customers, orders, quotations, profiles, targets, lang, currentRate, settings.due_soon_days, me, y]); // eslint-disable-line react-hooks/exhaustive-deps
  const { hasExcel, notExcelTotal, notExcelOrders, notExcelOther, totalUSD, totalKHR, newCust, ordersIn, openQ, conv, td, thisMonth, lastYearMonth, mChange, byBrand, cy, trend, cname, topC, topB, dueSoon, lateDeliv, unpaid, tMonth, tYear, targetRows, sparkSales, sparkCust, sparkOrders, sparkYoy } = calc;

  const custHref = useCallback((id: string) => `/customers/${id}`, []);
  const brandHref = useCallback((b: string) => `/sales?brand=${encodeURIComponent(b)}&from=${from}&to=${to}`, [from, to]);
  const pickMonth = useCallback((i: number) => router.push(`/sales?month=${cy}-${String(i + 1).padStart(2, '0')}`), [router, cy]);
  const pickBrand = useCallback((n: string) => router.push(`/sales?brand=${encodeURIComponent(n)}&from=${from}&to=${to}`), [router, from, to]);

  if (!can('dashboard')) return <Denied />;
  const tone = (d?: string | null) => !d ? 'gray' : d < td ? 'bad' : daysBetween(td, d) <= dueSoon ? 'warn' : 'ok';

  const chartInk = cc.ink;

  const cnameT = new Map(customers.map((c) => [c.id, c.name]));
  const myTasks = tasks.filter((x) => !x.done && (!x.assigned_to || x.assigned_to === me?.id) && x.due <= addDays(td, 1) && cnameT.has(x.customer_id)).sort((a, b) => (a.due < b.due ? -1 : 1));
  const widget: Record<string, JSX.Element> = {
    slides: <HomeSlides sales={base} targets={targets} customers={customers} quotations={quotations} orders={orders} activities={extra.activities} />,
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
      <div>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Kpi href={`/sales?from=${from}&to=${to}`} label={mine ? 'My Sales' : t('total_sales')}
          value={khrFirst ? <CountUp value={totalKHR} format={(n) => '៛' + Math.round(n).toLocaleString()} /> : <CountUp value={totalUSD} format={(n) => money(n, undefined, 'USD')} />}
          sub={khrFirst ? money(totalUSD, undefined, 'USD') : <CountUp value={totalKHR} format={(n) => '៛' + Math.round(n).toLocaleString()} />} spark={sparkSales} stale={stale} />
        <Kpi label={t('total_customers')} value={<CountUp value={customers.length} format={(n) => Math.round(n).toLocaleString()} />} sub={`+${newCust} ${t('new_customers')}`} spark={sparkCust} stale={stale} />
        <Kpi label={`${t('total_orders')} · ${t('open_quotations')}`} value={`${ordersIn.length} · ${openQ}`} sub={`${t('conversion')}: ${conv.toFixed(0)}%`} spark={sparkOrders} stale={stale} />
        <Kpi label={t('vs_last_year')} value={<CountUp value={thisMonth} format={(n) => money(n, undefined, khrFirst ? 'KHR' : 'USD')} />}
          sub={<span className={cls(mChange !== null && mChange > 0 && 'text-ok', mChange !== null && mChange < 0 && 'text-bad')}>{mChange !== null && mChange > 0 ? '▲' : mChange !== null && mChange < 0 ? '▼' : ''} {fmtPct(mChange)} vs {money(lastYearMonth, undefined, khrFirst ? 'KHR' : 'USD')}</span>} spark={sparkYoy} sparkTone={mChange !== null && mChange < 0 ? 'bad' : 'ok'} stale={stale} />
      </div>
      {hasExcel && Math.abs(notExcelTotal) >= 0.005 && <p className="mt-2 text-xs text-muted flex flex-wrap items-center gap-x-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-warn shrink-0" aria-hidden="true" />
        Total Sales includes <b className="text-fg tabular-nums">{money(notExcelTotal, undefined, 'USD')}</b> that isn’t from your Excel file
        ({[notExcelOrders ? `${notExcelOrders} order${notExcelOrders === 1 ? '' : 's'} made in the CRM` : '', notExcelOther ? `${notExcelOther} other line${notExcelOther === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')}).
        <Link className="underline hover:text-fg" href={`/sales?from=${from}&to=${to}&sources=1`}>See where it comes from →</Link>
      </p>}
      </div>
    ),
    brand: (
      <Card title={t('sales_by_brand')} actions={<span className="text-[11px] text-muted">Click a bar for details</span>}>
        <div className={cls('stale-wrap', stale && 'is-stale')} aria-busy={stale}>
          <div className="stale-content"><BrandChart data={byBrand} cc={cc} reduce={reduce} money={dMoney} label={t('amount')} onPick={pickBrand} /></div>
          <div className="stale-skel"><ChartSkeleton kind="bars" /></div>
        </div>
      </Card>
    ),
    trend: (
      <Card title={t('monthly_trend')} bodyClass="px-3 pt-4 pb-2 sm:px-4"
        actions={<span className="flex items-center gap-3 text-[11px] text-muted" aria-label={`${cy} compared with ${cy - 1}`}>
          <span className="flex items-center gap-1.5"><span className="h-[2px] w-4 rounded-full" style={{ background: chartInk }} />{cy}</span>
          <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed" style={{ borderColor: cc.soft }} />{cy - 1}</span>
          <span className="hidden sm:inline">· click a month for its sales</span>
        </span>}>
        <div className={cls('stale-wrap h-[232px]', stale && 'is-stale')} aria-busy={stale}>
          <div className="stale-content h-full"><TrendChart data={trend} cy={cy} cc={cc} reduce={reduce} money={dMoney} onPick={pickMonth} /></div>
          <div className="stale-skel"><ChartSkeleton kind="line" /></div>
        </div>
      </Card>
    ),
    topCustomers: <Card title={t('top_customers')}><BarList rows={topC} money={dMoney} href={custHref} /></Card>,
    topBrands: <Card title={t('top_brands')}><BarList rows={topB} money={dMoney} href={brandHref} /></Card>,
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
            <span className="flex items-center gap-2 shrink-0"><span className="num text-xs">{dMoney(o.total - o.paid_amount, o.rate)}</span>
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
              <div className="h-2 mt-1 rounded-full bg-panel overflow-hidden"><div className={cls('h-full rounded-full', r >= 1 ? 'bg-ok' : 'bg-chart')} style={{ width: `${Math.min(100, r * 100)}%` }} /></div>
            </div>);
        })}</div> : <p className="text-sm text-muted">No targets set. Add them in Settings → Sales targets.</p>}
      </Card>
    ),
  };
  const B = (id: string, label: string, size: 'half' | 'full' = 'half', hidden = false) => ({ id, label, size, hidden, node: widget[id] });
  const blocks = [
    B('kpis', 'Key numbers', 'full'), B('slides', 'Slides', 'full'), B('trend', t('monthly_trend'), 'full'), B('today', t('today')), B('feed', 'Team activity'),
    B('goals', 'My goal', 'full', true), B('leaderboard', 'Leaderboard'), ...(aiOn ? [B('ask', 'AI helper')] : []), B('recap', 'Weekly recap'), B('forecast', 'Pipeline forecast'),
    B('brand', t('sales_by_brand')), B('topBrands', t('top_brands')), B('topCustomers', t('top_customers')),
    B('deliveries', t('overdue_deliveries')), B('invoices', t('unpaid_invoices')), B('targets', t('target_vs_actual')), B('supporters', t('top_supporters'), 'full', true),
  ];

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3 max-md:mb-6 max-md:gap-y-5 max-md:pt-1">
        <div>
          <p className="text-sm text-muted">{new Date().toLocaleDateString(lang === 'km' ? 'km-KH' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{greeting(lang)}, {(me?.name || '').split(/[\s(]/)[0]}</h1>
          {mine && <p className="text-xs text-muted mt-0.5">Showing your own sales</p>}
        </div>
        <div className="quick-actions flex flex-wrap gap-2">
          {can('quotations', 'create') && <><Link href="/quotations/new" className="hidden md:inline-flex"><Btn variant="primary">+ {t('quotation')}</Btn></Link><Link href="/quotations/quick" className="md:hidden"><Btn variant="primary">⚡ Quick quote</Btn></Link></>}
          {can('orders', 'edit') && <Link href="/orders?filter=unpaid"><Btn>Record payment</Btn></Link>}
          {can('customers', 'create') && <Link href="/customers?new=1"><Btn>+ {t('customer')}</Btn></Link>}
          {!L.editing && <Btn variant="ghost" onClick={L.start} title="Rearrange Home and the menu"><Icon name="edit" size={17} />{t('customize')}</Btn>}
        </div>
      </header>

      <WelcomeTour />
      <SetupChecklist />
      <BackupReminder />
      <div className="filter-bar mb-5" role="toolbar" aria-label="Dashboard filters">
        <select className="fb-item font-medium" aria-label="Period" value={shownPreset} onChange={(e) => preset(e.target.value)}>
          <option value="tm">This month</option><option value="lm">Last month</option><option value="ty">This year</option><option value="ly">Last year</option>
          {shownPreset === 'custom' && <option value="custom">Custom dates</option>}
        </select>
        <div className="fb-item px-3">
          <Icon name="calendar_month" size={15} className="text-muted shrink-0" />
          <input type="date" className="fb-date" aria-label="From" value={fromL} max={toL} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          <span className="text-muted text-xs" aria-hidden="true">→</span>
          <input type="date" className="fb-date" aria-label="To" value={toL} min={fromL} onChange={(e) => e.target.value && setTo(e.target.value)} />
        </div>
        <MultiSelect bare className="fb-item" label={t('brand')} value={brandsL} onChange={setBrands} options={Array.from(new Set(sales.map((s) => s.brand))).sort().map((b) => ({ value: b, label: b }))} />
        <MultiSelect bare className="fb-item" label={t('customer')} value={custsL} onChange={setCusts} options={customers.map((c) => ({ value: c.id, label: c.name }))} />
        {me?.role === 'admin' && <MultiSelect bare className="fb-item" label={t('sales_person')} value={peopleL} onChange={setPeople} options={profiles.map((p) => ({ value: p.id, label: p.name }))} />}
        <CurrencySwitch />
      </div>

      {loading ? <PageSkeleton kpis rows={8} /> : <Blocks page="home" label="Home" blocks={blocks} />}
    </div>
  );
}

function Kpi({ label, value, sub, href, spark, sparkTone = 'fg', stale }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string; spark?: number[]; sparkTone?: 'fg' | 'ok' | 'bad'; stale?: boolean }) {
  // left: label, figure, secondary line (each clipped to its own column); right: the sparkline in its own column.
  // While filters are being applied the old figures fade to a skeleton (only if it takes a moment).
  const body = (
    <div className="flex items-stretch justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted truncate" title={label}>{label}</div>
        <div className={cls('stale-wrap', stale && 'is-stale')} aria-busy={stale}>
          <div className="stale-content">
            <div className="mt-1.5 -ml-1 pl-1 text-[22px] leading-7 font-semibold tracking-tight tabular-nums truncate">{value}</div>
            {sub && <div className="mt-1 -ml-1 pl-1 text-xs text-muted tabular-nums truncate">{sub}</div>}
          </div>
          <div className="stale-skel pt-2.5 space-y-2.5"><Skeleton className="h-5 w-3/4" /><Skeleton className="h-2.5 w-1/2" /></div>
        </div>
      </div>
      {spark && spark.some((v) => v) && <div className={cls('shrink-0 self-end hidden sm:block transition-opacity duration-150', stale && 'opacity-40')}><Spark data={spark} className="w-16 sm:w-[84px] h-10" tone={sparkTone} label={`${label}, last 12 months`} /></div>}
    </div>
  );
  return href ? <Link href={href} className="surface lift p-4 block" title="See the sales lines">{body}</Link> : <div className="surface lift p-4">{body}</div>;
}

type ChartColors = ReturnType<typeof useChartColors>;

/** USD / KHR / both, inside the filter bar, with a sliding highlight. */
function CurrencySwitch() {
  const { currency, setCurrency } = useApp();
  const box = useRef<HTMLDivElement>(null), ind = useRef<HTMLSpanElement>(null);
  useSlidingIndicator(box, ind, currency);
  return (
    <div ref={box} role="radiogroup" aria-label="Currency" className="fb-item relative !gap-0 px-[3px] hover:!bg-transparent">
      <span ref={ind} aria-hidden="true" className="seg-indicator rounded-md bg-panel ring-1 ring-inset ring-line" />
      {(['USD', 'KHR', 'BOTH'] as const).map((c) => (
        <button key={c} type="button" role="radio" aria-checked={currency === c} onClick={() => setCurrency(c)}
          className={cls('btn-fx relative z-[1] h-[26px] px-2.5 rounded-md text-xs font-medium tabular-nums', currency === c ? 'text-fg' : 'text-muted hover:text-fg')}>{c === 'USD' ? '$ USD' : c === 'KHR' ? '៛ KHR' : 'Both'}</button>
      ))}
    </div>
  );
}
const shortMoney = (v: number) => (v >= 1000 ? '$' + (v / 1000).toFixed(0) + 'k' : '$' + v);

/** Monthly trend, this year vs last. Memoized: its hover state stays inside, and parent re-renders don't redraw it. */
const TrendChart = memo(function TrendChart({ data, cy, cc, reduce, money, onPick }: { data: { m: string; cur: number | null; prev: number }[]; cy: number; cc: ChartColors; reduce: boolean; money: (n: number, r?: number, m?: any) => string; onPick: (i: number) => void }) {
  return (
    <ResponsiveContainer>
      <LineChart data={data} margin={{ left: 4, right: 12, top: 6, bottom: 0 }} style={{ cursor: 'pointer' }}
        onClick={(e: any) => { const i = e?.activeTooltipIndex; if (i !== undefined && i !== null) onPick(+i); }}>
        <CartesianGrid vertical={false} stroke={cc.grid} strokeDasharray="3 4" strokeOpacity={0.7} />
        <XAxis dataKey="m" stroke={cc.muted} fontSize={11} tickLine={false} axisLine={false} dy={6} />
        <YAxis tickFormatter={shortMoney} stroke={cc.muted} fontSize={11} width={44} tickLine={false} axisLine={false} />
        <Tooltip content={<TrendTip money={money} cy={cy} />} cursor={{ stroke: cc.muted, strokeOpacity: 0.35, strokeDasharray: '3 3' }} isAnimationActive={false} />
        <Line type="monotone" dataKey="prev" name={String(cy - 1)} stroke={cc.soft} strokeDasharray="5 4" strokeWidth={1.75} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: cc.bg }} isAnimationActive={!reduce} animationDuration={500} />
        <Line type="monotone" dataKey="cur" name={String(cy)} stroke={cc.ink} strokeWidth={2.25} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: cc.bg }} connectNulls={false} isAnimationActive={!reduce} animationDuration={600} animationEasing="ease-out" />
      </LineChart>
    </ResponsiveContainer>
  );
});

/** Sales by brand (horizontal bars). The bar under the mouse stays bright, the others fade, and a bubble shows its share. Memoized like the trend chart. */
const BrandChart = memo(function BrandChart({ data, cc, reduce, money, label, onPick }: { data: { name: string; v: number }[]; cc: ChartColors; reduce: boolean; money: (n: number) => string; label: string; onPick: (name: string) => void }) {
  const [hi, setHi] = useState<number | null>(null);
  const total = data.reduce((a, d) => a + d.v, 0);
  return (
    <div style={{ height: Math.max(180, data.length * 34) }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }} style={{ cursor: 'pointer' }}
          onMouseMove={(st: any) => setHi(st?.isTooltipActive && st.activeTooltipIndex != null ? +st.activeTooltipIndex : null)} onMouseLeave={() => setHi(null)}
          onClick={(e: any) => { const n = e?.activePayload?.[0]?.payload?.name; if (n) onPick(n); }}>
          <CartesianGrid horizontal={false} stroke={cc.grid} strokeDasharray="3 4" strokeOpacity={0.7} />
          <XAxis type="number" tickFormatter={shortMoney} stroke={cc.muted} fontSize={11} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="name" width={120} stroke={cc.muted} fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip content={<ChartTip fmt={money} total={total} />} cursor={false} isAnimationActive={false} />
          <Bar dataKey="v" name={label} fill={cc.ink} radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={!reduce} animationDuration={500} animationEasing="ease-out">
            {data.map((d, i) => <Cell key={d.name} fill={cc.ink} fillOpacity={hi === null || hi === i ? 1 : 0.28} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});

/** Placeholder drawn inside a chart card while new numbers are worked out. */
function ChartSkeleton({ kind }: { kind: 'line' | 'bars' }) {
  return kind === 'bars'
    ? <div className="h-full flex flex-col justify-center gap-3 pl-[128px] pr-4">{[82, 64, 52, 40, 30, 22].map((w, i) => <Skeleton key={i} className="h-3.5" style={{ width: `${w}%` }} />)}</div>
    : <div className="relative h-full overflow-hidden flex flex-col justify-between py-3 pl-12 pr-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-px bg-line" />)}<Skeleton className="absolute left-12 right-3 top-1/2 h-10 -translate-y-1/2 !rounded-full opacity-70" /></div>;
}

/** Ranked list with bars (top customers, top brands). Memoized. */
const BarList = memo(function BarList({ rows, href, money }: { rows: { id: string; name: string; v: number }[]; href?: (id: string) => string; money: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return rows.length ? (
    <ol className="space-y-1.5 stagger">
      {rows.map((r, i) => (
        <li key={r.id} className="grid grid-cols-[1.2rem_minmax(0,1fr)_auto] items-center gap-2 text-sm group" title={`${r.name}: ${money(r.v)}`}>
          <span className="text-muted text-xs">{i + 1}</span>
          <div className="min-w-0">
            <div className="truncate">{href ? <Link className="hover:underline" href={href(r.id)}>{r.name}</Link> : r.name}</div>
            <div className="h-1.5 mt-0.5 rounded-full bg-panel overflow-hidden"><div className="bar-grow h-full rounded-full bg-chart group-hover:opacity-70" style={{ width: `${(r.v / max) * 100}%` }} /></div>
          </div>
          <span className="num text-xs">{money(r.v)}</span>
        </li>
      ))}
    </ol>
  ) : <p className="text-sm text-muted">No data</p>;
});

/** Hover card for the monthly trend: both years and the change. */
function TrendTip({ active, payload, label, money, cy }: any) {
  if (!active || !payload?.length) return null;
  const cur = payload.find((p: any) => p.dataKey === 'cur')?.value, prev = payload.find((p: any) => p.dataKey === 'prev')?.value;
  const ch = cur != null && prev ? ((cur - prev) / Math.abs(prev)) * 100 : null;
  return (
    <div className="chart-tip min-w-[180px]">
      <div className="font-medium mb-1.5">{label}</div>
      {[...payload].sort((a: any) => (a.dataKey === 'cur' ? -1 : 1)).map((p: any) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 opacity-75"><span className="chart-tip-dot" style={{ background: p.color }} />{p.dataKey === 'cur' ? cy : cy - 1}</span>
          <span className="tabular-nums font-medium">{p.value == null ? '—' : money(+p.value, undefined, 'USD')}</span>
        </div>
      ))}
      {ch !== null && <div className="mt-1.5 pt-1.5 border-t border-bg/20 tabular-nums font-medium">{ch >= 0 ? '▲' : '▼'} {Math.abs(ch).toFixed(1)}% vs {cy - 1}</div>}
    </div>
  );
}

function greeting(lang: string) {
  const h = new Date().getHours();
  if (lang === 'km') return h < 12 ? 'អរុណសួស្តី' : h < 17 ? 'ទិវាសួស្តី' : 'សាយ័ណ្ហសួស្តី';
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
