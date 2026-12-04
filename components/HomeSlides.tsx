'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { homeSlides, HomeSlide, smallOf } from '@/lib/slides';
import { streak } from '@/lib/insights';
import { addDays, daysBetween, MONTHS, today } from '@/lib/utils';
import { DEFAULT_SUPPORTERS } from './SupportersBanner';
import { CustomerLogo } from './CustomerLogo';
import { Slider } from './Slider';
import { Ring } from './Spark';
import type { Activity, Customer, Order, Quotation, Sale, Target } from '@/lib/types';

/** The slider at the top of Home: my goal, news and promotions, collections, top supporters. */
export function HomeSlides({ sales, targets, customers, quotations, orders, activities, listOverride }: { sales: Sale[]; targets: Target[]; customers: Customer[]; quotations: Quotation[]; orders: Order[]; activities: Activity[]; listOverride?: HomeSlide[] }) {
  const { settings, me } = useApp();
  const list = homeSlides(listOverride ? { slides: { home: listOverride } } : settings);
  const nodes = list.map((s) => <SlideBody key={s.id} s={s} data={{ sales, targets, customers, quotations, orders, activities }} />);
  if (!nodes.length) return null;
  return (
    <div className="relative">
      <Slider slides={nodes} label="Highlights" className="surface overflow-hidden h-[236px] sm:h-[220px]" interval={7000} />
      {me?.role === 'admin' && !listOverride && <Link href="/settings?tab=slides" className="hide-in-edit absolute right-3 top-3 z-[3] text-[11px] rounded-full bg-bg/90 border border-line px-2.5 h-6 grid place-items-center hover:bg-bg">✎ Edit slides</Link>}
    </div>
  );
}

type Data = { sales: Sale[]; targets: Target[]; customers: Customer[]; quotations: Quotation[]; orders: Order[]; activities: Activity[] };

function SlideBody({ s, data }: { s: HomeSlide; data: Data }) {
  if (s.kind === 'goal') return <GoalSlide data={data} />;
  if (s.kind === 'supporters') return <SupportersSlide data={data} />;
  const external = s.link && /^https?:/i.test(s.link);
  const small = s.image ? smallOf(s.image) : null;
  return (
    <div className="h-full grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="p-5 sm:p-7 flex flex-col justify-center min-w-0 bg-gradient-to-br from-soft to-bg">
        <span className="text-[11px] font-medium text-brand">{s.kind === 'collection' ? 'New collection' : 'News'}</span>
        <h3 className="text-lg sm:text-2xl font-semibold tracking-tight leading-tight mt-1 line-clamp-2">{s.title}</h3>
        {s.text && <p className="text-sm text-muted mt-1.5 line-clamp-2 sm:line-clamp-3">{s.text}</p>}
        {s.link && (external
          ? <a href={s.link} target="_blank" rel="noreferrer" className="btn-fx mt-3 w-fit h-8 px-3.5 rounded-full bg-brand text-brandfg text-sm grid place-items-center">{s.linkLabel || 'Open'} ↗</a>
          : <Link href={s.link} className="btn-fx mt-3 w-fit h-8 px-3.5 rounded-full bg-brand text-brandfg text-sm grid place-items-center">{s.linkLabel || 'Open'} →</Link>)}
      </div>
      <div className="relative min-w-0 bg-panel">
        {s.image && <picture>{small && <source media="(max-width: 900px)" srcSet={small} />}<img src={s.image} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" /></picture>}
      </div>
    </div>
  );
}

function GoalSlide({ data }: { data: Data }) {
  const { me, money } = useApp();
  const td = today(); const ym = td.slice(0, 7); const y = +td.slice(0, 4), m = +td.slice(5, 7);
  const mine = data.targets.find((x) => x.user_id === me?.id && x.year === y && x.month === m)?.amount || 0;
  const team = me?.role === 'admin' && !mine;
  const target = team ? data.targets.filter((x) => x.year === y && x.month === m).reduce((a, x) => a + (+x.amount || 0), 0) : mine;
  const actual = data.sales.filter((s) => s.date.startsWith(ym) && s.date <= td && (team || s.sales_person === me?.id)).reduce((a, s) => a + s.amount, 0);
  const r = target ? actual / target : 0;
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const left = daysBetween(td, end) + 1;
  const st = useMemo(() => (me ? streak(me.id, data) : null), [me, data]);
  const [shown, setShown] = useState(0);
  useEffect(() => { const t = setTimeout(() => setShown(r), 200); return () => clearTimeout(t); }, [r]);
  return (
    <div className="h-full flex items-center gap-5 sm:gap-8 px-5 sm:px-8 bg-gradient-to-br from-soft to-bg">
      <Ring value={shown} size={132} stroke={13}><div><div className="text-[11px] text-muted">{target ? 'of goal' : 'this month'}</div><div className="text-2xl font-semibold display tabular-nums">{target ? Math.round(r * 100) + '%' : money(actual, undefined, 'USD')}</div></div></Ring>
      <div className="min-w-0">
        <span className="text-[11px] font-medium text-brand">{team ? 'Team goal' : 'My goal'} · {MONTHS[m - 1]}</span>
        <div className="text-2xl sm:text-3xl font-semibold display tabular-nums mt-0.5">{money(actual, undefined, 'USD')}</div>
        <p className="text-sm text-muted">{target ? <>of {money(target, undefined, 'USD')} · {left} day{left === 1 ? '' : 's'} left{actual < target ? <> · about <b className="text-fg">{money((target - actual) / left, undefined, 'USD')}</b> a day</> : ' · 🎉 reached!'}</> : 'No target set for this month yet.'}</p>
        {st && st.days >= 2 && <p className="text-sm mt-2">🔥 <b>{st.days}-day streak</b></p>}
      </div>
    </div>
  );
}

function SupportersSlide({ data }: { data: Data }) {
  const { settings } = useApp();
  const cfg = { ...DEFAULT_SUPPORTERS, ...((settings as any).supporters || {}) };
  const top = useMemo(() => {
    const td = today();
    const from = cfg.period === 'ytd' ? `${td.slice(0, 4)}-01-01` : cfg.period === '12m' ? addDays(td, -365) : '';
    const sum = new Map<string, number>();
    data.sales.forEach((s) => { if (s.date >= from) sum.set(s.customer_id, (sum.get(s.customer_id) || 0) + s.amount); });
    const byId = new Map(data.customers.map((c) => [c.id, c]));
    return Array.from(sum).filter(([id]) => byId.has(id) && !cfg.exclude.includes(id)).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id]) => byId.get(id)!);
  }, [data.sales, data.customers]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="h-full flex flex-col justify-center px-5 sm:px-8 bg-gradient-to-br from-soft to-bg">
      <span className="text-[11px] font-medium text-brand">Thank you</span>
      <h3 className="text-lg sm:text-2xl font-semibold tracking-tight">{cfg.title || 'Our top supporters'}</h3>
      <div className="flex gap-3 sm:gap-4 mt-3 overflow-hidden">
        {top.map((c) => <Link key={c.id} href={`/customers/${c.id}`} title={c.name} className="shrink-0 flex flex-col items-center gap-1 w-[64px] sm:w-[76px]"><CustomerLogo c={c} size={52} className="!rounded-2xl bg-white" /><span className="text-[10.5px] text-center leading-tight line-clamp-2 text-muted">{c.name}</span></Link>)}
        {!top.length && <p className="text-sm text-muted">Your best customers appear here once sales are recorded.</p>}
      </div>
    </div>
  );
}
