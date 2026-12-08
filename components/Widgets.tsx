'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/db';
import { forecast, leaderboard, streak, weeklyRecap } from '@/lib/insights';
import { useOnline } from '@/lib/live';
import { MONTHS, cls, daysBetween, today } from '@/lib/utils';
import { Badge, Btn, Card } from './ui';
import { Avatar } from './Avatar';
import { Ring } from './Spark';
import { CountUp, useFlip } from './motion';
import { celebrateOnce } from './Celebrate';
import type { Activity, Customer, Doc, Order, Profile, Quotation, Sale, Target } from '@/lib/types';

const monthEnd = (td: string) => { const d = new Date(Date.UTC(+td.slice(0, 4), +td.slice(5, 7), 0)); return d.toISOString().slice(0, 10); };

// ---------- my goal ring + streak ----------
export function GoalCard({ sales, targets, quotations, orders, activities, profiles }: { sales: Sale[]; targets: Target[]; quotations: Quotation[]; orders: Order[]; activities: Activity[]; profiles: Profile[] }) {
  const { me, money } = useApp();
  const td = today(); const ym = td.slice(0, 7); const y = +td.slice(0, 4), m = +td.slice(5, 7);
  const mineT = targets.find((x) => x.user_id === me?.id && x.year === y && x.month === m)?.amount || 0;
  const team = me?.role === 'admin' && !mineT;
  const target = team ? targets.filter((x) => x.year === y && x.month === m).reduce((a, x) => a + (+x.amount || 0), 0) : mineT;
  const actual = sales.filter((s) => s.date.startsWith(ym) && s.date <= td && (team || s.sales_person === me?.id)).reduce((a, s) => a + s.amount, 0);
  const r = target ? actual / target : 0;
  const left = daysBetween(td, monthEnd(td)) + 1;
  const perDay = target > actual ? (target - actual) / left : 0;
  const st = useMemo(() => (me ? streak(me.id, { sales, quotations, orders, activities }) : null), [me, sales, quotations, orders, activities]);
  const [shown, setShown] = useState(0);
  useEffect(() => { const t = setTimeout(() => setShown(r), 120); return () => clearTimeout(t); }, [r]);
  useEffect(() => { if (target && r >= 1 && me) celebrateOnce(`target:${ym}:${team ? 'team' : me.id}`, { title: '🎯 Target reached!', sub: `${money(actual, undefined, 'USD')} of ${money(target, undefined, 'USD')} in ${MONTHS[m - 1]}`, big: true }); }, [target, r >= 1]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card title={team ? `Team goal · ${MONTHS[m - 1]}` : `My goal · ${MONTHS[m - 1]}`} bodyClass="px-5 py-4">
      <GoalSummary actual={actual} target={target} left={left} shown={shown} streakDays={st?.days || 0}
        noTarget={me?.role === 'admin' ? <Link className="underline" href="/settings?tab=targets">Set monthly targets</Link> : 'No target set for this month'} />
    </Card>
  );
}

/**
 * Goal at a glance: the progress ring and this month's figure on the left,
 * Remaining / Daily target / Streak as small stat pills on the right (they wrap underneath on narrow cards).
 */
export function GoalSummary({ actual, target, left, shown, streakDays, title, noTarget }: { actual: number; target: number; left: number; shown: number; streakDays: number; title?: React.ReactNode; noTarget?: React.ReactNode }) {
  const { money } = useApp();
  const r = target ? actual / target : 0;
  const perDay = target > actual ? (target - actual) / Math.max(1, left) : 0;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex items-center gap-4 min-w-0 flex-1 basis-[260px]">
        <Ring value={shown} size={84} stroke={8}>
          <div className="text-base font-semibold tabular-nums">{target ? <CountUp value={r * 100} format={(n) => Math.round(n) + '%'} /> : '—'}</div>
        </Ring>
        <div className="min-w-0">
          {title && <div className="text-[11px] font-medium text-brand">{title}</div>}
          <div className="text-[26px] leading-8 font-semibold tracking-tight tabular-nums truncate">{money(actual, undefined, 'USD')}</div>
          <div className="text-xs text-muted tabular-nums truncate">{target ? `of ${money(target, undefined, 'USD')} · ${left} day${left === 1 ? '' : 's'} left` : noTarget || 'No target set for this month'}</div>
        </div>
      </div>
      <ul className="grid grid-cols-3 gap-2 w-full sm:flex sm:flex-wrap sm:w-auto" aria-label="Goal details">
        {target > 0 && r < 1 && <StatPill label="Remaining" value={money(target - actual, undefined, 'USD')} />}
        {target > 0 && r < 1 && <StatPill label="Daily target" value={money(perDay, undefined, 'USD')} unit="/ day" />}
        {target > 0 && r >= 1 && <StatPill label="Above goal" value={`🎉 ${money(actual - target, undefined, 'USD')}`} tone="ok" />}
        <StatPill label="Streak" value={streakDays >= 1 ? `🔥 ${streakDays} day${streakDays === 1 ? '' : 's'}` : '—'} />
      </ul>
    </div>
  );
}

function StatPill({ label, value, unit, tone }: { label: string; value: React.ReactNode; unit?: string; tone?: 'ok' }) {
  return (
    <li className={cls('rounded-lg border px-2.5 sm:px-3 py-1.5 min-w-0 sm:min-w-[104px]', tone === 'ok' ? 'border-ok/30 bg-ok/10' : 'border-line bg-panel/70')}>
      <div className="text-[10px] sm:text-[10.5px] font-medium uppercase tracking-[0.06em] text-muted truncate">{label}</div>
      <div className="text-[13px] sm:text-sm font-semibold tabular-nums whitespace-nowrap truncate">{value}{unit && <span className="hidden sm:inline text-xs font-normal text-muted"> {unit}</span>}</div>
    </li>
  );
}

// ---------- leaderboard ----------
export function LeaderboardCard({ profiles, sales, targets }: { profiles: Profile[]; sales: Sale[]; targets: Target[] }) {
  const { me, money } = useApp();
  const [byPct, setByPct] = useState(false);
  const [server, setServer] = useState<{ user_id: string; amount: number }[] | null>(null);
  const td = today(); const ym = td.slice(0, 7);
  const seesAll = me?.role === 'admin' || me?.visibility?.show_company_totals;
  // staff only see their own customers' sales, so ask the database for the team totals (numbers only)
  useEffect(() => {
    if (seesAll || !supabase) return;
    supabase.rpc('crm_leaderboard', { p_from: `${ym}-01`, p_to: td }).then(({ data, error }) => { if (!error && data) setServer(data as any); });
  }, [seesAll, ym, td]);
  const rows = useMemo(() => {
    const src: Sale[] = server ? server.map((x) => ({ sales_person: x.user_id, amount: +x.amount, date: td } as any)) : sales;
    const list = leaderboard(profiles, src, targets);
    return list.sort((a, b) => (byPct ? (b.pct ?? -1) - (a.pct ?? -1) : b.amount - a.amount));
  }, [profiles, sales, targets, server, byPct, td]);
  const box = useRef<HTMLOListElement>(null);
  useFlip(box, [rows.map((r) => r.p.id).join(',')]);
  const max = Math.max(1, ...rows.map((r) => (byPct ? r.pct || 0 : r.amount)));
  const medal = ['🥇', '🥈', '🥉'];
  const hasTargets = rows.some((r) => r.target);
  return (
    <Card title={`Leaderboard · ${MONTHS[+td.slice(5, 7) - 1]}`} actions={hasTargets ? <div className="inline-flex rounded-md border border-line overflow-hidden text-xs">{[false, true].map((v) => <button key={String(v)} onClick={() => setByPct(v)} className={cls('h-6 px-2', byPct === v ? 'bg-brand text-brandfg' : 'hover:bg-panel')}>{v ? '% of target' : '$'}</button>)}</div> : undefined}>
      {!seesAll && !server && supabase ? <p className="text-sm text-muted">Ask an admin to run update 008 to show the team ranking.</p> :
      rows.length ? <ol ref={box} className="space-y-2.5">
        {rows.map((r, i) => {
          const v = byPct ? r.pct || 0 : r.amount;
          return (
            <li key={r.p.id} data-flip={r.p.id} className={cls('grid grid-cols-[1.6rem_auto_minmax(0,1fr)_auto] items-center gap-x-2.5 text-sm', r.p.id === me?.id && 'font-medium')}>
              <span className="text-center">{medal[i] || <span className="text-xs text-muted">{i + 1}</span>}</span>
              <Avatar p={r.p} size={26} />
              <span className="truncate">{r.p.name}{r.p.id === me?.id && <span className="text-muted font-normal"> · you</span>}</span>
              <span className="tabular-nums text-xs">{byPct ? (r.pct === null ? '—' : Math.round(r.pct * 100) + '%') : money(r.amount, undefined, 'USD')}</span>
              <span className="col-start-3 col-span-2 h-1.5 rounded-full bg-panel overflow-hidden -mt-1"><span className={cls('block h-full rounded-full bar-grow', (r.pct || 0) >= 1 ? 'bg-ok' : 'bg-chart')} style={{ width: `${Math.max(2, (v / max) * 100)}%`, transition: 'width .8s var(--ease)' }} /></span>
            </li>
          );
        })}
      </ol> : <p className="text-sm text-muted">No sales recorded this month yet. The first sale takes the lead!</p>}
    </Card>
  );
}

// ---------- weekly recap ----------
export function RecapCard({ sales, customers, orders, quotations, activities }: { sales: Sale[]; customers: Customer[]; orders: Order[]; quotations: Quotation[]; activities: Activity[] }) {
  const { money, settings } = useApp();
  const r = useMemo(() => weeklyRecap({ sales, customers, orders, quotations, activities }), [sales, customers, orders, quotations, activities]);
  const fmt = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const up = r.growth !== null && r.growth >= 0;
  const text = [
    `📊 ${settings.company?.name || 'Sales'} · week ${fmt(r.from)}–${fmt(r.to)}`,
    `Sales: ${money(r.total, undefined, 'USD')}${r.growth !== null ? ` (${up ? '▲' : '▼'} ${Math.abs(r.growth * 100).toFixed(0)}% vs week before)` : ''}`,
    r.bestCustomer && `🏆 Best customer: ${r.bestCustomer.name} (${money(r.bestCustomer.amount, undefined, 'USD')})`,
    r.risingBrand && `🚀 Rising brand: ${r.risingBrand.name} (+${money(r.risingBrand.up, undefined, 'USD')})`,
    `📦 ${r.orders} orders · 📝 ${r.quotes} quotations · 👋 ${r.newCustomers} new customers`,
  ].filter(Boolean).join('\n');
  const share = `https://t.me/share/url?url=${encodeURIComponent(typeof location !== 'undefined' ? location.origin : '')}&text=${encodeURIComponent(text)}`;
  return (
    <section className="surface overflow-hidden h-full flex flex-col">
      <div className="p-5 bg-fg text-bg relative overflow-hidden">
        <div className="recap-glow" aria-hidden="true" />
        <div className="relative">
          <div className="text-xs opacity-70">Last week · {fmt(r.from)} – {fmt(r.to)}</div>
          <div className="text-3xl font-semibold tracking-tight tabular-nums mt-1"><CountUp value={r.total} format={(n) => money(n, undefined, 'USD')} /></div>
          <div className="text-sm mt-0.5 opacity-90">{r.growth === null ? (r.total ? 'No sales the week before' : 'A quiet week') : <>{up ? '▲' : '▼'} {Math.abs(r.growth * 100).toFixed(0)}% vs the week before {up && r.growth > 0.1 ? '· well done! 👏' : ''}</>}</div>
        </div>
      </div>
      <ul className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm stagger flex-1 content-start">
        <li className="flex gap-2.5"><span className="text-lg" aria-hidden="true">🏆</span><span className="min-w-0"><span className="block text-xs text-muted">Best customer</span>{r.bestCustomer ? <Link className="hover:underline font-medium" href={`/customers/${r.bestCustomer.id}`}>{r.bestCustomer.name}</Link> : '—'}</span></li>
        <li className="flex gap-2.5"><span className="text-lg" aria-hidden="true">🚀</span><span className="min-w-0"><span className="block text-xs text-muted">Rising brand</span>{r.risingBrand ? <span className="font-medium">{r.risingBrand.name} <span className="text-ok text-xs">+{money(r.risingBrand.up, undefined, 'USD')}</span></span> : '—'}</span></li>
        <li className="flex gap-2.5"><span className="text-lg" aria-hidden="true">📦</span><span><span className="block text-xs text-muted">Orders · quotations</span><span className="font-medium">{r.orders} · {r.quotes}</span></span></li>
        <li className="flex gap-2.5"><span className="text-lg" aria-hidden="true">👋</span><span><span className="block text-xs text-muted">New customers · calls & visits</span><span className="font-medium">{r.newCustomers} · {r.calls}</span></span></li>
      </ul>
      <div className="px-5 pb-4 flex justify-end"><a href={share} target="_blank" rel="noreferrer"><Btn className="text-xs">✈ Share on Telegram</Btn></a></div>
    </section>
  );
}

// ---------- pipeline forecast ----------
export function ForecastCard({ quotations, sales, targets }: { quotations: Quotation[]; sales: Sale[]; targets: Target[] }) {
  const { money, me } = useApp();
  const f = useMemo(() => forecast(quotations), [quotations]);
  const td = today(); const ym = td.slice(0, 7);
  const mine = me?.role !== 'admin' && !me?.visibility?.show_company_totals;
  const sold = sales.filter((s) => s.date.startsWith(ym) && (!mine || s.sales_person === me?.id)).reduce((a, s) => a + s.amount, 0);
  const target = targets.filter((x) => x.year === +td.slice(0, 4) && x.month === +td.slice(5, 7) && (!mine || x.user_id === me?.id)).reduce((a, x) => a + (+x.amount || 0), 0);
  const total = sold + f.likely;
  const shade = { draft: 'bg-chart2', sent: 'bg-chart', accepted: 'bg-chart3' };
  const label = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted' };
  return (
    <Card title="Pipeline forecast" actions={<Link className="text-xs underline" href="/quotations">Quotations</Link>}>
      {f.open > 0 ? <>
        <div className="flex h-9 rounded-lg overflow-hidden gap-0.5" role="img" aria-label={f.stages.map((s) => `${label[s.stage]} ${money(s.value, undefined, 'USD')}`).join(', ')}>
          {f.stages.filter((s) => s.value > 0).map((s) => (
            <Link key={s.stage} href={`/quotations?status=${s.stage}`} className={cls('grid place-items-center text-[11px] min-w-[44px] transition-[flex-grow] duration-700', shade[s.stage], s.stage === 'draft' ? 'text-fg' : 'text-bg')} style={{ flexGrow: s.value }} title={`${s.count} ${label[s.stage].toLowerCase()} · ${money(s.value, undefined, 'USD')} · ${Math.round(s.p * 100)}% likely`}>
              <span className="truncate px-1">{label[s.stage]} {s.count}</span>
            </Link>))}
        </div>
        <dl className="grid grid-cols-3 gap-3 mt-4 text-sm">
          <div><dt className="text-xs text-muted">Sold this month</dt><dd className="font-semibold tabular-nums display">{money(sold, undefined, 'USD')}</dd></div>
          <div><dt className="text-xs text-muted">Likely from quotes</dt><dd className="font-semibold tabular-nums display">+{money(f.likely, undefined, 'USD')}</dd></div>
          <div><dt className="text-xs text-muted">Forecast</dt><dd className="font-semibold tabular-nums display">{money(total, undefined, 'USD')}{target > 0 && <span className={cls('block text-xs font-normal', total >= target ? 'text-ok' : 'text-muted')}>{total >= target ? '✓ on track for target' : `${Math.round((total / target) * 100)}% of target`}</span>}</dd></div>
        </dl>
        <p className="text-[11px] text-muted mt-3">Open quotes are worth {money(f.open, undefined, 'USD')}. Based on your last {f.decided || 'few'} decided quotes, about {Math.round(f.rate * 100)}% are won.</p>
      </> : <p className="text-sm text-muted">No open quotations. Quotes in draft, sent or accepted show up here with how much they are likely to bring in.</p>}
    </Card>
  );
}

// ---------- live team feed ----------
type Ev = { id: string; at: string; who?: string | null; icon: string; text: React.ReactNode; href?: string };
export function TeamFeed({ orders, quotations, activities, docs, customers, profiles, comments }: { orders: Order[]; quotations: Quotation[]; activities: Activity[]; docs: Doc[]; customers: Customer[]; profiles: Profile[]; comments: any[] }) {
  const { money, me } = useApp();
  const online = useOnline();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  const pname = new Map(profiles.map((p) => [p.id, p.name.split(/[\s(]/)[0]]));
  const ev: Ev[] = [];
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  orders.forEach((o) => o.created_at && o.created_at > since && ev.push({ id: 'o' + o.id, at: o.created_at, who: o.sales_person, icon: '📦', text: <>created order <b>{o.number}</b> for {cname.get(o.customer_id)} · {money(o.total, o.rate)}</>, href: `/orders?highlight=${o.id}` }));
  quotations.forEach((q) => {
    if (q.created_at && q.created_at > since) ev.push({ id: 'q' + q.id, at: q.created_at, who: q.created_by, icon: '📝', text: <>made quotation <b>{q.number}</b>{q.customer_id ? <> for {cname.get(q.customer_id)}</> : null}</>, href: `/quotations/${q.id}` });
    if ((q as any).accepted_at && (q as any).accepted_at > since) ev.push({ id: 'qa' + q.id, at: (q as any).accepted_at, icon: '✅', text: <><b>{(q as any).accepted_by || cname.get(q.customer_id || '')}</b> accepted <b>{q.number}</b> online</>, href: `/quotations/${q.id}` });
    else if (q.status === 'converted' && q.updated_at && q.updated_at > since) ev.push({ id: 'qw' + q.id, at: q.updated_at, who: q.sales_person, icon: '🎉', text: <>won <b>{q.number}</b> · {money(q.total, q.rate)}</>, href: `/quotations/${q.id}` });
  });
  activities.forEach((a) => ((a as any).created_at || a.date) > since && ev.push({ id: 'a' + a.id, at: (a as any).created_at || a.date, who: a.by, icon: a.type === 'payment' ? '💵' : a.type === 'call' ? '☎' : a.type === 'meeting' ? '🤝' : '🗒', text: <>{a.type === 'payment' ? <>recorded <b>{money(a.amount || 0)}</b> from</> : a.type === 'call' ? 'called' : a.type === 'meeting' ? 'met' : 'added a note on'} {cname.get(a.customer_id)}</>, href: `/customers/${a.customer_id}` }));
  docs.forEach((d) => d.kind === 'receipt' && d.created_at && d.created_at > since && ev.push({ id: 'd' + d.id, at: d.created_at, who: d.created_by, icon: '💵', text: <>received payment · receipt <b>{d.number}</b> · {money(d.amount ?? d.total, d.rate)}</>, href: `/documents/${d.id}` }));
  comments.forEach((c) => c.created_at > since && ev.push({ id: 'c' + c.id, at: c.created_at, who: c.by, icon: '💬', text: <>commented: “{String(c.body).slice(0, 60)}{String(c.body).length > 60 ? '…' : ''}”</>, href: c.entity === 'customer' ? `/customers/${c.entity_id}` : c.entity === 'quotation' ? `/quotations/${c.entity_id}` : undefined }));
  const list = ev.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 12);
  const others = online.filter((o) => o.id !== me?.id);
  return (
    <Card title={<span className="flex items-center gap-2">Team activity <span className="inline-flex items-center gap-1 text-[11px] text-ok font-normal"><span className="pulse-dot" />live</span></span>}
      actions={others.length ? <span className="flex items-center" title={`Online now: ${others.map((o) => pname.get(o.id) || 'Someone').join(', ')}`}>{others.slice(0, 5).map((o) => <Avatar key={o.id} p={profiles.find((p) => p.id === o.id)} size={24} className="-ml-1.5 ring-2 ring-bg" />)}<span className="text-[11px] text-muted ml-1.5">online</span></span> : undefined}>
      {list.length ? <ul className="space-y-2.5">{list.map((e) => (
        <li key={e.id} className="feed-in flex items-start gap-2.5 text-sm">
          {e.who ? <Avatar p={profiles.find((p) => p.id === e.who)} size={26} /> : <span className="w-[26px] h-[26px] grid place-items-center rounded-full bg-panel text-xs">{e.icon}</span>}
          <span className="min-w-0 flex-1">{e.who && <b className="font-medium">{pname.get(e.who) || 'Someone'} </b>}{e.href ? <Link href={e.href} className="hover:underline">{e.text}</Link> : e.text}
            <span className="block text-[11px] text-muted">{e.icon} {ago(e.at)}</span></span>
        </li>))}</ul> : <p className="text-sm text-muted">Nothing in the last two weeks. New orders, quotes, payments and comments appear here as they happen.</p>}
    </Card>
  );
}

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return iso.slice(0, 10);
}
