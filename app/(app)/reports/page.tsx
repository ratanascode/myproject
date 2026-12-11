'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Badge, Btn, Card, Check, Denied, Empty, Field, Input, PageHeader, PageSkeleton, Select } from '@/components/ui';
import { useReducedMotion } from '@/components/motion';
import { ChartTip } from '@/components/ChartTip';
import { useChartColors } from '@/lib/useChartColors';
import { Blocks } from '@/components/Rearrange';
import { designFinder, useOf } from '@/lib/catalog';
import { toast } from '@/components/Toast';
import { addDays, cls, download, MONTHS, toCSV, today } from '@/lib/utils';
import type { Sale } from '@/lib/types';

type Measure = 'amount' | 'qty' | 'margin' | 'invoices' | 'customers';
type Group = 'brand' | 'collection' | 'design' | 'use' | 'customer' | 'group' | 'sales_person' | 'product' | 'month' | 'quarter' | 'year';
type Compare = 'none' | 'last_year' | 'previous';
interface Report { id: string; name: string; measure: Measure; group: Group; compare: Compare; period: string; from?: string; to?: string; chart: 'bar' | 'line' | 'table'; top: number; monthly?: boolean }

const MEASURE: Record<Measure, string> = { amount: 'Sales ($)', qty: 'Quantity', margin: 'Margin ($)', invoices: 'Number of invoices', customers: 'Number of customers' };
const GROUP: Record<Group, string> = { brand: 'Brand', collection: 'Collection', design: 'Design', use: 'Use (upholstery, drapery…)', customer: 'Customer', group: 'Customer group', sales_person: 'Sales person', product: 'Product', month: 'Month', quarter: 'Quarter', year: 'Year' };
const PERIOD: Record<string, string> = { this_month: 'This month', last_month: 'Last month', this_quarter: 'This quarter', this_year: 'This year', last_year: 'Last year', last_12: 'Last 12 months', custom: 'Custom dates' };
const TIME: Group[] = ['month', 'quarter', 'year'];
const BLANK: Report = { id: '', name: '', measure: 'amount', group: 'brand', compare: 'last_year', period: 'this_year', chart: 'bar', top: 15 };
const PRESETS: (Omit<Report, 'id'>)[] = [
  { ...BLANK, name: 'Brands this year vs last year' },
  { ...BLANK, name: 'Monthly sales vs last year', group: 'month', chart: 'line', period: 'this_year' },
  { ...BLANK, name: 'Top customers, last 12 months', group: 'customer', compare: 'previous', period: 'last_12', top: 20 },
  { ...BLANK, name: 'Sales people this quarter', group: 'sales_person', period: 'this_quarter' },
  { ...BLANK, name: 'Collections this year vs last year', group: 'collection' },
];

function range(r: Report, td = today()): [string, string] {
  const y = +td.slice(0, 4), m = +td.slice(5, 7);
  const iso = (yy: number, mm: number, d: number) => new Date(Date.UTC(yy, mm - 1, d)).toISOString().slice(0, 10);
  switch (r.period) {
    case 'this_month': return [iso(y, m, 1), td];
    case 'last_month': return [iso(y, m - 1, 1), iso(y, m, 0)];
    case 'this_quarter': return [iso(y, Math.floor((m - 1) / 3) * 3 + 1, 1), td];
    case 'last_year': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    case 'last_12': return [addDays(td, -364), td];
    case 'custom': return [r.from || `${y}-01-01`, r.to || td];
    default: return [`${y}-01-01`, td];
  }
}
const shiftYear = (d: string, n: number) => `${+d.slice(0, 4) + n}${d.slice(4)}`;

export default function Reports() {
  const { can, me, money, savePrefs, theme, settings } = useApp();
  const { sales, customers, profiles, products, collections, loading } = useData(['sales', 'customers', 'profiles', 'products', 'collections']);
  const saved: Report[] = me?.prefs?.reports || [];
  const [r, setR] = useState<Report>(saved[0] || { ...PRESETS[0], id: '' });
  useEffect(() => { const id = new URLSearchParams(location.search).get('r'); const x = saved.find((s) => s.id === id); if (x) setR(x); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const reduce = useReducedMotion();
  const cc = useChartColors();
  const showCost = me?.role === 'admin' || me?.visibility?.show_cost;
  const mine = me?.role !== 'admin' && !me?.visibility?.show_company_totals;

  const data = useMemo(() => {
    const [from, to] = range(r);
    const base = mine ? sales.filter((s) => s.sales_person === me?.id) : sales;
    const cmp: [string, string] | null = r.compare === 'last_year' ? [shiftYear(from, -1), shiftYear(to, -1)]
      : r.compare === 'previous' ? (() => { const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1; return [addDays(from, -days), addDays(from, -1)] as [string, string]; })() : null;
    const cname = new Map(customers.map((c) => [c.id, c]));
    const pname = new Map(profiles.map((p) => [p.id, p.name]));
    const find = designFinder(products);
    const colById = new Map(collections.map((c) => [c.id, c]));
    // for time groups, the comparison period lines up month-by-month
    const key = (s: Sale, shift = 0): string => {
      const d = shift ? shiftYear(s.date, shift) : s.date;
      switch (r.group) {
        case 'brand': return s.brand;
        case 'collection': { const d = find(s); const c = colById.get(d?.collection_id || ''); return c ? `${c.name}` : 'Not in a collection'; }
        case 'design': { const d = find(s); return d ? d.name : s.product || s.sku || '—'; }
        case 'use': { const d = find(s); return (d && useOf(d, colById.get(d.collection_id || ''))) || 'Use not set'; }
        case 'customer': return cname.get(s.customer_id)?.name || s.customer_name || '—';
        case 'group': return cname.get(s.customer_id)?.group_name || 'No group';
        case 'sales_person': return pname.get(s.sales_person || '') || 'Not assigned';
        case 'product': return s.product || s.sku || '—';
        case 'month': return r.compare === 'none' ? d.slice(0, 7) : MONTHS[+d.slice(5, 7) - 1];
        case 'quarter': return `${r.compare === 'none' ? d.slice(0, 4) + ' ' : ''}Q${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}`;
        case 'year': return d.slice(0, 4);
      }
    };
    const agg = (rows: Sale[], shift = 0) => {
      const m = new Map<string, { v: number; set?: Set<string> }>();
      rows.forEach((s) => {
        const k = key(s, shift); const x = m.get(k) || { v: 0, set: new Set() };
        if (r.measure === 'amount') x.v += s.amount;
        else if (r.measure === 'qty') x.v += s.qty || 0;
        else if (r.measure === 'margin') x.v += s.amount - (s.cost || 0) * (s.qty || 1);
        else x.set!.add(r.measure === 'invoices' ? s.invoice_no : s.customer_id);
        m.set(k, x);
      });
      return new Map(Array.from(m).map(([k, x]) => [k, r.measure === 'invoices' || r.measure === 'customers' ? x.set!.size : x.v]));
    };
    const cur = agg(base.filter((s) => s.date >= from && s.date <= to));
    // a "year" group compares to itself, so skip the comparison there
    const prevShift = r.compare === 'last_year' && TIME.includes(r.group) && r.group !== 'year' ? 1 : 0;
    const prev = cmp && r.group !== 'year' ? agg(base.filter((s) => s.date >= cmp[0] && s.date <= cmp[1]), prevShift) : new Map<string, number>();
    let keys = Array.from(new Set([...Array.from(cur.keys()), ...Array.from(prev.keys())]));
    if (TIME.includes(r.group)) {
      const order = (k: string) => (r.group === 'month' && r.compare !== 'none' ? MONTHS.indexOf(k) : k);
      keys.sort((a, b) => (order(a) > order(b) ? 1 : -1));
    } else keys = keys.sort((a, b) => (cur.get(b) || 0) - (cur.get(a) || 0)).slice(0, r.top);
    const rows = keys.map((k) => ({ name: k, cur: cur.get(k) || 0, prev: prev.get(k) || 0 }));
    return { rows, from, to, cmp: cmp && r.group !== 'year' ? cmp : null, total: Array.from(cur.values()).reduce((a, b) => a + b, 0), prevTotal: Array.from(prev.values()).reduce((a, b) => a + b, 0) };
  }, [r, sales, customers, profiles, products, collections, mine, me]);

  if (!can('dashboard')) return <Denied />;
  if (loading) return <PageSkeleton rows={8} />;

  const isMoney = r.measure === 'amount' || r.measure === 'margin';
  const fmt = (v: number) => (isMoney ? money(v, undefined, 'USD') : Math.round(v).toLocaleString());
  const curLabel = `${data.from} → ${data.to}`;
  const prevLabel = data.cmp ? `${data.cmp[0]} → ${data.cmp[1]}` : '';
  const ink = cc.ink, muted = cc.soft, grid = cc.grid;
  const up = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null);
  const change = up(data.total, data.prevTotal);

  const save = (name?: string) => {
    const nm = (name ?? r.name).trim() || `${MEASURE[r.measure]} by ${GROUP[r.group].toLowerCase()}`;
    const x = { ...r, name: nm, id: r.id || Math.random().toString(36).slice(2, 10) };
    savePrefs({ reports: [...saved.filter((s) => s.id !== x.id), x] }); setR(x); toast(`Report “${nm}” saved`);
  };
  const shareText = [`📊 ${r.name || MEASURE[r.measure]} · ${settings.company?.name || ''}`, `${curLabel}: ${fmt(data.total)}${change !== null && data.cmp ? ` (${change >= 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(0)}%)` : ''}`,
    ...data.rows.slice(0, 10).map((x, i) => `${i + 1}. ${x.name}: ${fmt(x.cur)}${data.cmp ? ` (before ${fmt(x.prev)})` : ''}`)].join('\n');

  return (
    <div>
      <PageHeader title="Reports" subtitle="Build your own chart, save it and share it"
        actions={<>
          <Link href="/reports/management"><Btn>Monthly reports (Excel)</Btn></Link><Link href="/reports/monthly"><Btn variant="primary">✦ Monthly review & slides</Btn></Link>
          <Btn onClick={() => download(`${(r.name || 'report').replace(/\W+/g, '-')}.csv`, toCSV(data.rows.map((x) => ({ [GROUP[r.group]]: x.name, [curLabel]: x.cur.toFixed(2), ...(data.cmp ? { [prevLabel]: x.prev.toFixed(2), change_pct: up(x.cur, x.prev)?.toFixed(1) ?? '' } : {}) }))), 'text/csv')}>Export CSV</Btn>
          <Btn onClick={() => window.print()}>Print / PDF</Btn>
          <a href={`https://t.me/share/url?url=${encodeURIComponent(location.origin + '/reports')}&text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer"><Btn>✈ Telegram</Btn></a>
        </>} />
      <Blocks page="reports" label="Reports" blocks={[
        { id: 'builder', label: 'Report builder', size: 'full', node: (
      <section className="no-print surface" aria-label="Report builder">
        <header className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-line/70">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Report builder</h2>
            <p className="text-xs text-muted">Start from a saved or suggested report, adjust it, then save it.</p>
          </div>
          {r.id ? <Badge tone="brand" dot>Saved report</Badge> : <Badge>Not saved yet</Badge>}
        </header>
        <div className="px-5 py-4 space-y-4">
          <div>
            <div className="text-xs text-muted mb-2">Saved and suggested reports</div>
            <div className="flex flex-wrap gap-1.5">
              {saved.map((s) => <span key={s.id} className={cls('inline-flex items-center rounded-full border text-xs h-8 overflow-hidden transition-colors', r.id === s.id ? 'border-brand/40 bg-brand/15 text-fg font-medium' : 'border-line bg-bg text-fg hover:bg-panel')}>
                <button className="pl-3 pr-2 h-full" aria-pressed={r.id === s.id} onClick={() => setR(s)}>★ {s.name}{s.monthly ? ' · monthly' : ''}</button>
                <button className="pr-2.5 pl-1 h-full text-muted hover:text-bad" aria-label={`Delete ${s.name}`} onClick={() => { savePrefs({ reports: saved.filter((x) => x.id !== s.id) }); if (r.id === s.id) setR({ ...r, id: '' }); }}>×</button></span>)}
              {PRESETS.filter((p) => !saved.some((s) => s.name === p.name)).map((p) => <button key={p.name} aria-pressed={!r.id && r.name === p.name} className={cls('text-xs h-8 px-3 rounded-full border border-dashed transition-colors', !r.id && r.name === p.name ? 'border-brand/50 text-fg bg-brand/10' : 'border-line text-muted hover:text-fg hover:border-muted')} onClick={() => setR({ ...p, id: '' })}>{p.name}</button>)}
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
            <Field label="Show"><Select className="w-full" value={r.measure} onChange={(e) => setR({ ...r, measure: e.target.value as Measure })}>{(Object.keys(MEASURE) as Measure[]).filter((m) => m !== 'margin' || showCost).map((m) => <option key={m} value={m}>{MEASURE[m]}</option>)}</Select></Field>
            <Field label="By"><Select className="w-full" value={r.group} onChange={(e) => setR({ ...r, group: e.target.value as Group })}>{(Object.keys(GROUP) as Group[]).map((g) => <option key={g} value={g}>{GROUP[g]}</option>)}</Select></Field>
            <Field label="Period"><Select className="w-full" value={r.period} onChange={(e) => setR({ ...r, period: e.target.value })}>{Object.entries(PERIOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            {r.period === 'custom' && <><Field label="From"><Input type="date" value={r.from || data.from} onChange={(e) => setR({ ...r, from: e.target.value })} /></Field><Field label="To"><Input type="date" value={r.to || data.to} onChange={(e) => setR({ ...r, to: e.target.value })} /></Field></>}
            <Field label="Compare with"><Select className="w-full" value={r.compare} onChange={(e) => setR({ ...r, compare: e.target.value as Compare })}><option value="none">Nothing</option><option value="last_year">Same period last year</option><option value="previous">The period before</option></Select></Field>
            <Field label="Chart"><Select className="w-full" value={r.chart} onChange={(e) => setR({ ...r, chart: e.target.value as Report['chart'] })}><option value="bar">Bars</option><option value="line">Line</option><option value="table">Table only</option></Select></Field>
            {!TIME.includes(r.group) && <Field label="Show top"><Select className="w-full" value={r.top} onChange={(e) => setR({ ...r, top: +e.target.value })}>{[5, 10, 15, 20, 30, 50].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>}
          </div>
        </div>
        <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 border-t border-line/70 bg-panel/50 rounded-b-[var(--radius)]">
          <Field label="Report name" className="w-full sm:w-72"><Input placeholder="Name this report…" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></Field>
          <Check className="self-end" checked={!!r.monthly} title="On the 1st of each month you get a notification with a link to this report, ready to share"
            onChange={(v) => { const x = { ...r, monthly: v }; setR(x); if (x.id) savePrefs({ reports: saved.map((s) => (s.id === x.id ? x : s)) }); }}>Remind me monthly</Check>
          <div className="flex gap-2 ml-auto self-end">
            {r.id && <Btn onClick={() => { setR({ ...r, id: '' }); }}>Save as new…</Btn>}
            <Btn variant="primary" onClick={() => save()}>{r.id ? 'Save changes' : 'Save report'}</Btn>
          </div>
        </footer>
      </section>
        ) },
        { id: 'chart', label: 'Chart and table', size: 'full', node: (
      <Card title={<span className="flex flex-wrap items-baseline gap-x-3">{r.name || `${MEASURE[r.measure]} by ${GROUP[r.group].toLowerCase()}`}<span className="text-xs text-muted font-normal">{curLabel}{prevLabel ? ` vs ${prevLabel}` : ''}{mine ? ' · your own sales' : ''}</span></span>}
        actions={<span className="text-sm tabular-nums">{fmt(data.total)}{change !== null && data.cmp && <span className={cls('ml-2 text-xs', change >= 0 ? 'text-ok' : 'text-bad')}>{change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(0)}%</span>}</span>}>
        {!data.rows.length ? <Empty icon="search" action={can('import', 'create') ? <Link href="/import"><Btn variant="primary">Import sales</Btn></Link> : null}>No sales in this period. Pick a longer period above, or import your latest sales file.</Empty> : <>
          {r.chart !== 'table' && <div style={{ height: r.chart === 'bar' && !TIME.includes(r.group) ? Math.max(220, data.rows.length * (data.cmp ? 38 : 28)) : 300 }}>
            <ResponsiveContainer>
              {r.chart === 'line' || (TIME.includes(r.group) && r.chart !== 'bar') ? (
                <LineChart data={data.rows} margin={{ left: 4, right: 16, top: 8 }}>
                  <CartesianGrid vertical={false} stroke={grid} /><XAxis dataKey="name" stroke={muted} fontSize={11} /><YAxis stroke={muted} fontSize={11} width={60} tickFormatter={(v) => (isMoney ? '$' + (v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v) : v)} />
                  <Tooltip content={<ChartTip fmt={fmt} />} cursor={{ stroke: muted, strokeOpacity: 0.35, strokeDasharray: '3 3' }} isAnimationActive={false} /><Legend wrapperStyle={{ fontSize: 12 }} />
                  {data.cmp && <Line dataKey="prev" name="Before" stroke={muted} strokeDasharray="5 4" strokeWidth={2} dot={false} isAnimationActive={!reduce} />}
                  <Line dataKey="cur" name="This period" stroke={ink} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={!reduce} animationDuration={1100} />
                </LineChart>
              ) : TIME.includes(r.group) ? (
                <BarChart data={data.rows} margin={{ left: 4, right: 16, top: 8 }}>
                  <CartesianGrid vertical={false} stroke={grid} /><XAxis dataKey="name" stroke={muted} fontSize={11} /><YAxis stroke={muted} fontSize={11} width={60} />
                  <Tooltip content={<ChartTip fmt={fmt} total={data.cmp ? undefined : data.total} />} cursor={{ fill: grid, opacity: 0.4 }} isAnimationActive={false} /><Legend wrapperStyle={{ fontSize: 12 }} />
                  {data.cmp && <Bar dataKey="prev" name="Before" fill={muted} radius={[3, 3, 0, 0]} isAnimationActive={!reduce} />}
                  <Bar dataKey="cur" name="This period" fill={ink} radius={[3, 3, 0, 0]} isAnimationActive={!reduce} animationDuration={800} />
                </BarChart>
              ) : (
                <BarChart data={data.rows} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke={grid} /><XAxis type="number" stroke={muted} fontSize={11} tickFormatter={(v) => (isMoney ? '$' + (v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v) : v)} /><YAxis type="category" dataKey="name" width={140} stroke={muted} fontSize={11} />
                  <Tooltip content={<ChartTip fmt={fmt} total={data.cmp ? undefined : data.total} />} cursor={{ fill: grid, opacity: 0.4 }} isAnimationActive={false} /><Legend wrapperStyle={{ fontSize: 12 }} />
                  {data.cmp && <Bar dataKey="prev" name="Before" fill={muted} radius={[0, 3, 3, 0]} barSize={10} isAnimationActive={!reduce} />}
                  <Bar dataKey="cur" name="This period" fill={ink} radius={[0, 3, 3, 0]} barSize={data.cmp ? 10 : 14} isAnimationActive={!reduce} animationDuration={800} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>}
          <div className="overflow-x-auto mt-4"><table className="tbl">
            <thead><tr><th>{GROUP[r.group]}</th><th className="num">This period</th>{data.cmp && <><th className="num">Before</th><th className="num">Change</th></>}<th className="num">Share</th></tr></thead>
            <tbody>{data.rows.map((x) => { const c = up(x.cur, x.prev); return (
              <tr key={x.name}><td>{x.name}</td><td className="num">{fmt(x.cur)}</td>
                {data.cmp && <><td className="num text-muted">{fmt(x.prev)}</td><td className="num">{c === null ? (x.cur ? <Badge tone="info">New</Badge> : '—') : <span className={c >= 0 ? 'text-ok' : 'text-bad'}>{c >= 0 ? '▲' : '▼'} {Math.abs(c).toFixed(0)}%</span>}</td></>}
                <td className="num text-muted">{data.total ? ((x.cur / data.total) * 100).toFixed(1) + '%' : '—'}</td></tr>); })}</tbody>
          </table></div>
        </>}
      </Card>
        ) },
      ]} />
    </div>
  );
}
