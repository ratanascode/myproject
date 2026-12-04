'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Arrow, Crumbs, Growth, Btn, Denied, MultiSelect, PageHeader, Select, Tabs, TableSkeleton } from '@/components/ui';
import { MONTHS, MONTHS_KM, cls, download, fmtPct, pct, toCSV, today } from '@/lib/utils';

export default function Compare() {
  const { t, can, money, me, lang, audit } = useApp();
  const { sales, customers, profiles, loading } = useData(['sales', 'customers', 'profiles']);
  const cy = +today().slice(0, 4);
  const [ya, setYa] = useState(cy - 1);
  const [yb, setYb] = useState(cy);
  const [m1, setM1] = useState(1);
  const [m2, setM2] = useState(12);
  const [brands, setBrands] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [view, setView] = useState('customer');
  const [sort, setSort] = useState('growth_desc');

  const years = Array.from(new Set(sales.map((s) => +s.date.slice(0, 4)))).sort();
  const cmap = new Map(customers.map((c) => [c.id, c]));
  const filtered = useMemo(() => sales.filter((s) => {
    const m = +s.date.slice(5, 7); const c = cmap.get(s.customer_id);
    return m >= m1 && m <= m2 && (!brands.length || brands.includes(s.brand)) && (!groups.length || groups.includes(c?.group_name || '')) && (!people.length || people.includes(s.sales_person || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [sales, m1, m2, brands, groups, people, customers]);

  const rows = useMemo(() => {
    const keyOf = (s: any) => view === 'customer' ? s.customer_id : view === 'brand' ? s.brand : s.date.slice(5, 7);
    const m = new Map<string, { a: number; b: number }>();
    filtered.forEach((s) => {
      const y = +s.date.slice(0, 4); if (y !== ya && y !== yb) return;
      const k = keyOf(s); const x = m.get(k) || { a: 0, b: 0 };
      if (y === ya) x.a += s.amount; if (y === yb) x.b += s.amount; m.set(k, x);
    });
    if (view === 'month') for (let i = m1; i <= m2; i++) { const k = String(i).padStart(2, '0'); if (!m.has(k)) m.set(k, { a: 0, b: 0 }); }
    const out = Array.from(m).map(([k, v]) => ({
      k, label: view === 'customer' ? cmap.get(k)?.name || k : view === 'month' ? (lang === 'km' ? MONTHS_KM : MONTHS)[+k - 1] : k,
      ...v, diff: v.b - v.a, g: pct(v.b, v.a),
    }));
    if (view === 'month') return out.sort((x, y) => x.k.localeCompare(y.k));
    const s = { growth_desc: (x: any, y: any) => y.diff - x.diff, growth_asc: (x: any, y: any) => x.diff - y.diff, pct_desc: (x: any, y: any) => (y.g ?? 1e9) - (x.g ?? 1e9), pct_asc: (x: any, y: any) => (x.g ?? 1e9) - (y.g ?? 1e9), amount: (x: any, y: any) => y.b - x.b, name: (x: any, y: any) => x.label.localeCompare(y.label) } as any;
    return out.sort(s[sort]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, ya, yb, view, sort, lang, m1, m2]);

  if (!can('customers')) return <Denied />;
  const totA = rows.reduce((x, r) => x + r.a, 0), totB = rows.reduce((x, r) => x + r.b, 0);
  const monthOpts = MONTHS.map((m, i) => <option key={i} value={i + 1}>{lang === 'km' ? MONTHS_KM[i] : m}</option>);

  return (
    <div>
      <Crumbs items={[{ label: t('customers'), href: '/customers' }, { label: t('compare') }]} />
      <PageHeader title={t('compare')} subtitle={`${ya} vs ${yb}`}
        actions={can('customers', 'export') && <Btn onClick={async () => {
          download(`yoy-${view}-${ya}-${yb}.csv`, toCSV(rows.map((r) => ({ [view]: r.label, [ya]: r.a.toFixed(2), [yb]: r.b.toFixed(2), difference: r.diff.toFixed(2), growth_pct: r.g === null ? '' : r.g.toFixed(1) }))), 'text/csv');
          await audit('export', 'yoy_comparison', undefined, `${view} ${ya} vs ${yb}`);
        }}>{t('export')} CSV</Btn>} />
      <div className="flex flex-wrap gap-2 items-center mb-4">
        <Select value={ya} onChange={(e) => setYa(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</Select>
        <span className="text-sm text-muted">vs</span>
        <Select value={yb} onChange={(e) => setYb(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</Select>
        <Select value={m1} onChange={(e) => setM1(+e.target.value)}>{monthOpts}</Select>
        <span className="text-sm text-muted">→</span>
        <Select value={m2} onChange={(e) => setM2(+e.target.value)}>{monthOpts}</Select>
        <MultiSelect label={t('brand')} value={brands} onChange={setBrands} options={Array.from(new Set(sales.map((s) => s.brand))).sort().map((b) => ({ value: b, label: b }))} />
        <MultiSelect label={t('group')} value={groups} onChange={setGroups} options={Array.from(new Set(customers.map((c) => c.group_name || '').filter(Boolean))).map((g) => ({ value: g, label: g }))} />
        {me?.role === 'admin' && <MultiSelect label={t('sales_person')} value={people} onChange={setPeople} options={profiles.map((p) => ({ value: p.id, label: p.name }))} />}
        {view !== 'month' && <Select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="growth_desc">Biggest growth ($)</option><option value="growth_asc">Biggest decline ($)</option>
          <option value="pct_desc">Biggest growth (%)</option><option value="pct_asc">Biggest decline (%)</option>
          <option value="amount">Highest {yb} sales</option><option value="name">Name A–Z</option>
        </Select>}
      </div>
      <Tabs value={view} onChange={setView} tabs={[{ id: 'customer', label: 'By customer' }, { id: 'month', label: 'By month' }, { id: 'brand', label: 'By brand' }]} />
      <div className="overflow-x-auto surface">
        <table className="tbl">
          <thead><tr><th>{view === 'customer' ? t('customer') : view === 'brand' ? t('brand') : t('month')}</th><th className="num">{ya}</th><th className="num">{yb}</th><th className="num">{t('difference')}</th><th className="num">%</th><th className="w-40 hidden sm:table-cell" /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const max = Math.max(1, ...rows.map((x) => Math.max(x.a, x.b)));
              return (
                <tr key={r.k}>
                  <td>{view === 'customer' ? <Link className="hover:underline" href={`/customers/${r.k}`}>{r.label}</Link> : r.label}</td>
                  <td className="num text-muted">{money(r.a)}</td>
                  <td className="num">{money(r.b)}</td>
                  <td className={cls('num', r.diff > 0 && 'text-ok', r.diff < 0 && 'text-bad')}>{r.diff > 0 ? '+' : ''}{money(r.diff)}</td>
                  <td className="num"><Growth cur={r.b} prev={r.a} /></td>
                  <td className="hidden sm:table-cell" title={`${ya}: ${money(r.a)} · ${yb}: ${money(r.b)}`}>
                    <div className="h-1 rounded-full bg-muted/40" style={{ width: `${(r.a / max) * 100}%` }} />
                    <div className="h-1.5 mt-0.5 rounded-full bg-fg" style={{ width: `${(r.b / max) * 100}%` }} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr className="font-semibold"><td className="p-2">{t('total')}</td><td className="num p-2">{money(totA)}</td><td className="num p-2">{money(totB)}</td><td className="num p-2">{money(totB - totA)}</td><td className="num p-2"><Growth cur={totB} prev={totA} /></td><td className="hidden sm:table-cell" /></tr></tfoot>
        </table>
        {loading && <TableSkeleton rows={8} />}
      </div>
      <p className="text-xs text-muted mt-2">Bars: thin gray = {ya}, thick = {yb}.</p>
    </div>
  );
}
