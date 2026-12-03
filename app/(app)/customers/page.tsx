'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Denied, Input, MultiSelect, PageHeader, Empty, TableSkeleton } from '@/components/ui';
import { CustomerForm } from '@/components/CustomerForm';
import { daysBetween, download, toCSV, today } from '@/lib/utils';

const COLS = ['name', 'company', 'phone', 'telegram', 'group', 'sales_person', 'payment_terms', 'credit_limit', 'tags', 'ytd', 'last_order'] as const;
type Col = typeof COLS[number];
const DEFAULT_COLS: Col[] = ['name', 'phone', 'group', 'sales_person', 'ytd', 'last_order'];

export default function Customers() {
  const { t, can, me, money, settings, savePrefs, audit } = useApp();
  const { customers, sales, profiles, reload, loading } = useData(['customers', 'sales', 'profiles']);
  const [q, setQ] = useState('');
  const [groups, setGroups] = useState<string[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [onlyInactive, setOnlyInactive] = useState(false);
  const [form, setForm] = useState(false);
  const [sort, setSort] = useState<{ k: string; d: 1 | -1 }>({ k: 'name', d: 1 });
  const cols: Col[] = me?.prefs?.customerCols || DEFAULT_COLS;

  const stats = useMemo(() => {
    const m = new Map<string, { ytd: number; last: string }>();
    const y = today().slice(0, 4);
    sales.forEach((s) => {
      const x = m.get(s.customer_id) || { ytd: 0, last: '' };
      if (s.date.startsWith(y)) x.ytd += s.amount;
      if (s.date > x.last) x.last = s.date;
      m.set(s.customer_id, x);
    });
    return m;
  }, [sales]);

  const pname = new Map(profiles.map((p) => [p.id, p.name]));
  const allGroups = Array.from(new Set(customers.map((c) => c.group_name).filter(Boolean))) as string[];
  const inactiveDays = settings.inactive_days || 60;
  const isInactive = (id: string) => { const l = stats.get(id)?.last; return !l || daysBetween(l, today()) > inactiveDays; };

  const rows = customers
    .filter((c) => (!q || [c.name, c.company, c.phone, c.telegram, c.email, ...(c.tags || [])].join(' ').toLowerCase().includes(q.toLowerCase()))
      && (!groups.length || groups.includes(c.group_name || '')) && (!people.length || people.includes(c.assigned_to || ''))
      && (!onlyInactive || isInactive(c.id)))
    .map((c) => ({ c, ytd: stats.get(c.id)?.ytd || 0, last: stats.get(c.id)?.last || '' }))
    .sort((a, b) => {
      const v = (r: typeof a) => sort.k === 'ytd' ? r.ytd : sort.k === 'last_order' ? r.last : String((r.c as any)[sort.k === 'group' ? 'group_name' : sort.k] || '').toLowerCase();
      return v(a) > v(b) ? sort.d : v(a) < v(b) ? -sort.d : 0;
    });

  if (!can('customers')) return <Denied />;

  const cell = (col: Col, r: typeof rows[number]) => {
    const c = r.c;
    switch (col) {
      case 'name': return <Link href={`/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>;
      case 'group': return c.group_name;
      case 'sales_person': return pname.get(c.assigned_to || '') || '—';
      case 'credit_limit': return <span className="num">{c.credit_limit ? money(c.credit_limit) : ''}</span>;
      case 'tags': return (c.tags || []).map((x) => <Badge key={x}>{x}</Badge>);
      case 'ytd': return <span className="num">{money(r.ytd)}</span>;
      case 'last_order': return <span className="flex items-center gap-2 whitespace-nowrap">{r.last || '—'} {isInactive(c.id) && <Badge tone="warn">{t('inactive')}</Badge>}</span>;
      default: return (c as any)[col] || '';
    }
  };
  const label = (col: Col) => col === 'ytd' ? `${t('total_sales')} YTD` : col === 'last_order' ? 'Last order' : t(col);

  async function exportCsv() {
    download('customers.csv', toCSV(rows.map((r) => ({ name: r.c.name, company: r.c.company, phone: r.c.phone, telegram: r.c.telegram, email: r.c.email, address: r.c.address, group: r.c.group_name, sales_person: pname.get(r.c.assigned_to || ''), payment_terms: r.c.payment_terms, credit_limit: r.c.credit_limit, ytd_sales: r.ytd.toFixed(2), last_order: r.last }))), 'text/csv');
    await audit('export', 'customers', undefined, `${rows.length} rows`);
  }

  return (
    <div>
      <PageHeader title={t('customers')} subtitle={`${rows.length} / ${customers.length}`}
        actions={<>
          {can('customers', 'export') && <Btn onClick={exportCsv}>{t('export')} CSV</Btn>}
          {can('customers', 'create') && <Btn variant="primary" onClick={() => setForm(true)}>+ {t('new')}</Btn>}
        </>} />
      <div className="flex flex-wrap gap-2 mb-4 items-center">
        <Input placeholder={t('search') + '…'} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <MultiSelect label={t('group')} options={allGroups.map((g) => ({ value: g, label: g }))} value={groups} onChange={setGroups} />
        {me?.role === 'admin' && <MultiSelect label={t('sales_person')} options={profiles.map((p) => ({ value: p.id, label: p.name }))} value={people} onChange={setPeople} />}
        <label className="text-sm flex items-center gap-1.5"><input type="checkbox" checked={onlyInactive} onChange={(e) => setOnlyInactive(e.target.checked)} /> {t('inactive')} &gt; {inactiveDays}d</label>
        <div className="ml-auto"><MultiSelect label="Columns" options={COLS.map((c) => ({ value: c, label: label(c) }))} value={cols} onChange={(v) => savePrefs({ customerCols: v.length ? COLS.filter((c) => v.includes(c)) : DEFAULT_COLS })} /></div>
      </div>
      <div className="overflow-x-auto surface">
        <table className="tbl">
          <thead><tr>{cols.map((c) => (
            <th key={c} className="cursor-pointer select-none" onClick={() => setSort({ k: c, d: sort.k === c ? (-sort.d as 1 | -1) : 1 })}>
              {label(c)} {sort.k === c ? (sort.d === 1 ? '↑' : '↓') : ''}
            </th>))}{can('customers', 'delete') && <th />}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.c.id}>
                {cols.map((c) => <td key={c}>{cell(c, r)}</td>)}
                {can('customers', 'delete') && <td className="text-right"><button className="text-xs text-muted hover:text-bad" onClick={async () => {
                  if (!confirm(`Delete ${r.c.name}?`)) return;
                  await db.remove('customers', r.c.id); await audit('delete', 'customer', r.c.id, r.c.name); reload();
                }}>{t('delete')}</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <TableSkeleton />}
        {!loading && !rows.length && <Empty icon={customers.length ? 'search' : 'list'} action={customers.length ? <Btn onClick={() => { setQ(''); setGroups([]); setPeople([]); setOnlyInactive(false); }}>Clear filters</Btn> : can('customers', 'create') ? <div className="flex gap-2"><Btn variant="primary" onClick={() => setForm(true)}>+ Add a customer</Btn><Link href="/import"><Btn>Import from Excel</Btn></Link></div> : null}>
          {customers.length ? 'No customers match your search or filters.' : 'No customers yet. Add your first one, or import a list from Excel.'}
        </Empty>}
      </div>
      {form && <CustomerForm open onClose={() => setForm(false)} profiles={profiles} groups={allGroups} onSaved={() => reload()} />}
    </div>
  );
}
