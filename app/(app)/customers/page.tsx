'use client';
import { toast } from '@/components/Toast';
import { confirmDialog } from '@/components/Confirm';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Denied, Input, MultiSelect, PageHeader, Empty, Select, Skeleton } from '@/components/ui';
import { DataList, FilterChips, SavedViews } from '@/components/DataList';
import { CustomerForm } from '@/components/CustomerForm';
import { Person } from '@/components/Avatar';
import { assignCustomers, salesPeople } from '@/components/AssignSales';
import { MergeCustomersModal, findDuplicateGroups } from '@/components/CustomerMerge';
import { cls, daysBetween, download, toCSV, today } from '@/lib/utils';
import { ViewToggle, useViewMode } from '@/components/Board';
import { CustomerDrawer } from '@/components/CustomerDrawer';
import { CustomerLogo } from '@/components/CustomerLogo';
import { Spark } from '@/components/Spark';
import { statsFor } from '@/components/Peek';
import { HEALTH_INFO, Health } from '@/lib/insights';
import { goWithTransition, plainClick } from '@/lib/viewTransition';
import { useRouter } from 'next/navigation';
import { useDebounced } from '@/lib/useDebounced';

const COLS = ['name', 'health', 'trend', 'company', 'contact_person', 'phone', 'telegram', 'group', 'sales_person', 'payment_terms', 'credit_limit', 'tags', 'ytd', 'last_order'] as const;
type Col = typeof COLS[number];
const DEFAULT_COLS: Col[] = ['name', 'health', 'trend', 'phone', 'group', 'sales_person', 'ytd', 'last_order'];
const HEALTHS: Health[] = ['growing', 'steady', 'new', 'at_risk', 'lost', 'none'];

export default function Customers() {
  const { t, can, me, money, settings, savePrefs, audit } = useApp();
  const { customers, sales, profiles, orders, quotations, reload, loading } = useData(['customers', 'sales', 'profiles', 'orders', 'quotations']);
  const router = useRouter();
  const [view, setView] = useViewMode<'list' | 'gallery'>('customers');
  const [health, setHealth] = useState<string[]>([]);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [galleryLimit, setGalleryLimit] = useState(60);
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const [groups, setGroups] = useState<string[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [onlyInactive, setOnlyInactive] = useState(false);
  const [form, setForm] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get('new')) setForm(true); }, []);
  const [merging, setMerging] = useState<string[] | null>(null);
  const [dupView, setDupView] = useState(false);
  const saved: Col[] | undefined = me?.prefs?.customerCols;
  // people who chose their columns before health/trend existed get the two new columns once
  const cols: Col[] = saved ? (me?.prefs?.customerColsV2 ? saved : COLS.filter((c) => saved.includes(c) || c === 'health' || c === 'trend')) : DEFAULT_COLS;
  const stats = useMemo(() => statsFor(sales, settings.inactive_days || 60), [sales, settings.inactive_days]);

  const pname = new Map(profiles.map((p) => [p.id, p.name]));
  const unassigned = customers.filter((c) => !c.assigned_to).length;
  const allGroups = Array.from(new Set(customers.map((c) => c.group_name).filter(Boolean))) as string[];
  const inactiveDays = settings.inactive_days || 60;
  const isInactive = (id: string) => { const l = stats.get(id)?.last; return !l || daysBetween(l, today()) > inactiveDays; };

  const canMerge = me?.role === 'admin' || (can('customers', 'delete') && can('customers', 'edit') && can('import', 'edit'));
  const dupGroups = useMemo(() => findDuplicateGroups(customers), [customers]);
  // leave the duplicates view by itself once nothing is left to merge
  useEffect(() => { if (dupView && !dupGroups.length) setDupView(false); }, [dupView, dupGroups.length]);
  const dupIndex = useMemo(() => { const m = new Map<string, number>(); dupGroups.forEach((g, i) => g.forEach((c) => m.set(c.id, i))); return m; }, [dupGroups]);

  const rows = customers
    .filter((c) => !dupView || dupIndex.has(c.id))
    .filter((c) => (!q || [c.name, c.company, c.contact_person, c.phone, c.telegram, c.email, ...(c.tags || [])].join(' ').toLowerCase().includes(q.toLowerCase()))
      && (!groups.length || groups.includes(c.group_name || '')) && (!people.length || people.includes(c.assigned_to || '__none'))
      && (!onlyInactive || isInactive(c.id)) && (!health.length || health.includes(stats.get(c.id)?.health || 'none')))
    .map((c) => ({ c, ytd: stats.get(c.id)?.ytd || 0, last: stats.get(c.id)?.last || '', st: stats.get(c.id) }))
    .sort((a, b) => (dupView ? dupIndex.get(a.c.id)! - dupIndex.get(b.c.id)! : 0));

  if (!can('customers')) return <Denied />;

  const cell = (col: Col, r: typeof rows[number]) => {
    const c = r.c;
    switch (col) {
      case 'name': return <span className="flex items-center gap-2"><CustomerLogo c={c} size={26} className="!rounded-lg" /><Link href={`/customers/${c.id}`} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); goWithTransition(router, `/customers/${c.id}`, (e.currentTarget.closest('tr') || e.currentTarget) as HTMLElement); } }} className="font-medium hover:underline">{c.name}</Link></span>;
      case 'health': { const h = HEALTH_INFO[r.st?.health || 'none']; return <span title={h.hint}><Badge tone={h.tone}>{h.label}</Badge></span>; }
      case 'trend': return r.st ? <Spark data={r.st.months} className="w-20 h-6" tone={toneOf(r.st.health)} /> : null;
      case 'group': return c.group_name;
      case 'sales_person': return <Person p={profiles.find((x) => x.id === c.assigned_to)} />;
      case 'credit_limit': return c.credit_limit ? money(c.credit_limit) : '';
      case 'tags': return (c.tags || []).map((x) => <Badge key={x}>{x}</Badge>);
      case 'ytd': return money(r.ytd);
      case 'last_order': return <span className="flex items-center gap-2 whitespace-nowrap">{r.last || '—'} {isInactive(c.id) && <Badge tone="warn">{t('inactive')}</Badge>}</span>;
      default: return (c as any)[col] || '';
    }
  };
  const label = (col: Col) => col === 'ytd' ? `${t('total_sales')} YTD` : col === 'last_order' ? 'Last order' : col === 'health' ? 'Health' : col === 'trend' ? '12 months' : t(col);
  const canEdit = can('customers', 'edit');
  const save = (c: typeof rows[number]['c'], patch: Record<string, any>) => db.update('customers', c.id, patch).then(() => audit('edit', 'customer', c.id, `${c.name}: ${Object.keys(patch).join(', ')}`));
  const EDIT: Partial<Record<Col, any>> = !canEdit ? {} : {
    phone: { value: (r: typeof rows[number]) => r.c.phone || '', save: (r: typeof rows[number], v: string) => save(r.c, { phone: v }), placeholder: 'Add phone…', type: 'tel' },
    telegram: { value: (r: typeof rows[number]) => r.c.telegram || '', save: (r: typeof rows[number], v: string) => save(r.c, { telegram: v }), placeholder: 'Add…' },
    contact_person: { value: (r: typeof rows[number]) => r.c.contact_person || '', save: (r: typeof rows[number], v: string) => save(r.c, { contact_person: v }), placeholder: 'Add…' },
    company: { value: (r: typeof rows[number]) => r.c.company || '', save: (r: typeof rows[number], v: string) => save(r.c, { company: v }), placeholder: 'Add…' },
    payment_terms: { value: (r: typeof rows[number]) => r.c.payment_terms || '', save: (r: typeof rows[number], v: string) => save(r.c, { payment_terms: v }), placeholder: 'Add…' },
    group: { value: (r: typeof rows[number]) => r.c.group_name || '', save: (r: typeof rows[number], v: string) => save(r.c, { group_name: v }), placeholder: 'Add…', options: allGroups.map((g) => ({ value: g, label: g })) },
    credit_limit: { value: (r: typeof rows[number]) => r.c.credit_limit ? String(r.c.credit_limit) : '', save: (r: typeof rows[number], v: string) => save(r.c, { credit_limit: +v.replace(/[^\d.]/g, '') || 0 }), placeholder: 'Add…', type: 'text' },
    ...(me?.role === 'admin' ? { sales_person: { value: (r: typeof rows[number]) => r.c.assigned_to || '', save: (r: typeof rows[number], v: string) => save(r.c, { assigned_to: v || null }), options: salesPeople(profiles).map((p) => ({ value: p.id, label: p.name })) } } : {}),
  };
  const di = drawer ? rows.findIndex((r) => r.c.id === drawer) : -1;

  async function exportCsv(list = rows) {
    download('customers.csv', toCSV(list.map((r) => ({ name: r.c.name, company: r.c.company, contact_person: r.c.contact_person, phone: r.c.phone, telegram: r.c.telegram, email: r.c.email, address: r.c.address, group: r.c.group_name, sales_person: pname.get(r.c.assigned_to || ''), payment_terms: r.c.payment_terms, credit_limit: r.c.credit_limit, ytd_sales: r.ytd.toFixed(2), last_order: r.last }))), 'text/csv');
    await audit('export', 'customers', undefined, `${list.length} rows`);
  }

  return (
    <div>
      <PageHeader title={t('customers')} subtitle={`${rows.length} / ${customers.length}`}
        actions={<>
          <ViewToggle value={view} onChange={setView} options={['list', 'gallery']} />
          {can('customers', 'export') && <Btn onClick={() => exportCsv()}>{t('export')} CSV</Btn>}
          {me?.role === 'admin' && <Link href="/customers/assign"><Btn>Assign sales people{unassigned ? <span className="pill pill-warn ml-1.5">{unassigned} without</span> : null}</Btn></Link>}
          {can('customers', 'create') && <Btn variant="primary" onClick={() => setForm(true)}>+ {t('new')}</Btn>}
        </>} />
      <div className="flex flex-wrap gap-2 mb-4 items-center">
        <Input placeholder={t('search') + '…'} value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <MultiSelect label={t('group')} options={allGroups.map((g) => ({ value: g, label: g }))} value={groups} onChange={setGroups} />
        {me?.role === 'admin' && <MultiSelect label={t('sales_person')} options={[{ value: '__none', label: 'No sales person' }, ...profiles.map((p) => ({ value: p.id, label: p.name }))]} value={people} onChange={setPeople} />}
        <MultiSelect label="Health" options={HEALTHS.map((h) => ({ value: h, label: HEALTH_INFO[h].label }))} value={health} onChange={setHealth} />
        <label className="text-sm flex items-center gap-1.5"><input type="checkbox" checked={onlyInactive} onChange={(e) => setOnlyInactive(e.target.checked)} /> {t('inactive')} &gt; {inactiveDays}d</label>
        <div className="md:ml-auto flex flex-wrap gap-2 items-center"><SavedViews page="customers" state={{ q, groups, people, onlyInactive, health }} apply={(v) => { setQ(v.q); setGroups(v.groups); setPeople(v.people); setOnlyInactive(v.onlyInactive); setHealth(v.health || []); }} />{view === 'list' && <MultiSelect label="Columns" options={COLS.map((c) => ({ value: c, label: label(c) }))} value={cols} onChange={(v) => savePrefs({ customerCols: v.length ? COLS.filter((c) => v.includes(c)) : DEFAULT_COLS, customerColsV2: true })} />}</div>
      </div>
      {canMerge && dupGroups.length > 0 && (
        <div className="surface px-4 py-3 mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2"><Badge tone="warn">{dupGroups.length}</Badge>{dupGroups.length === 1 ? 'group of customers looks' : 'groups of customers look'} like duplicates (same name or phone).</span>
          <Btn onClick={() => setDupView(!dupView)}>{dupView ? 'Show all customers' : 'Review duplicates'}</Btn>
        </div>
      )}
      <FilterChips onClearAll={() => { setQ(''); setGroups([]); setPeople([]); setOnlyInactive(false); setHealth([]); }} chips={[
        ...health.map((h) => ({ label: HEALTH_INFO[h as Health].label, onRemove: () => setHealth(health.filter((x) => x !== h)) })),
        ...(q ? [{ label: `“${q}”`, onRemove: () => setQ('') }] : []),
        ...groups.map((g) => ({ label: g, onRemove: () => setGroups(groups.filter((x) => x !== g)) })),
        ...people.map((pid) => ({ label: pid === '__none' ? 'No sales person' : pname.get(pid) || 'Sales person', onRemove: () => setPeople(people.filter((x) => x !== pid)) })),
        ...(onlyInactive ? [{ label: `${t('inactive')} > ${inactiveDays}d`, onRemove: () => setOnlyInactive(false) }] : []),
      ]} />
      {view === 'gallery' && !dupView ? (
        <div>
          {!rows.length && loading && <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="surface p-4 space-y-3"><div className="flex items-center gap-3"><Skeleton className="h-11 w-11 !rounded-xl shrink-0" /><div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-2/3" /><Skeleton className="h-2.5 w-1/3" /></div></div><Skeleton className="h-2.5 w-full" /><Skeleton className="h-2.5 w-4/5" /></div>)}</div>}
          {!rows.length && !loading && <div className="surface"><Empty icon={customers.length ? 'search' : 'list'} action={customers.length ? <Btn variant="primary" onClick={() => { setQ(''); setGroups([]); setPeople([]); setOnlyInactive(false); setDupView(false); }}>Clear filters</Btn> : can('customers', 'create') ? <div className="flex gap-2"><Btn variant="primary" onClick={() => setForm(true)}>+ Add a customer</Btn><Link href="/import"><Btn>Import from Excel</Btn></Link></div> : null}>
          {customers.length ? 'No customers match your search or filters.' : 'No customers yet. Add your first one, or import a list from Excel.'}
        </Empty></div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 stagger">
            {[...rows].sort((a, b) => b.ytd - a.ytd || a.c.name.localeCompare(b.c.name)).slice(0, galleryLimit).map((r) => {
              const h = HEALTH_INFO[r.st?.health || 'none'];
              const tg = r.c.telegram ? (r.c.telegram.startsWith('@') ? `https://t.me/${r.c.telegram.slice(1)}` : `https://t.me/+${r.c.telegram.replace(/\D/g, '')}`) : '';
              return (
                <article key={r.c.id} className="surface card-link p-4 flex flex-col gap-3 cursor-pointer" data-no-peek tabIndex={0} aria-label={`Open ${r.c.name}`}
                  onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); goWithTransition(router, `/customers/${r.c.id}`, e.currentTarget); } }}
                  onClick={(e) => { if ((e.target as HTMLElement).closest('a,button')) return; goWithTransition(router, `/customers/${r.c.id}`, e.currentTarget); }}>
                  <div className="flex items-start gap-3">
                    <CustomerLogo c={r.c} size={44} />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold leading-tight truncate">{r.c.name}</h3>
                      <p className="text-xs text-muted truncate">{[r.c.group_name, pname.get(r.c.assigned_to || '')].filter(Boolean).join(' · ') || '—'}</p>
                    </div>
                    <span title={h.hint}><Badge tone={h.tone}>{h.label}</Badge></span>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <div><div className="text-[11px] text-muted">This year</div><div className="text-lg font-semibold tabular-nums">{money(r.ytd)}</div></div>
                    {r.st && <Spark data={r.st.months} className="w-28 h-9" tone={toneOf(r.st.health)} />}
                  </div>
                  <div className="flex items-center gap-1.5 pt-2 border-t border-line/70 text-xs">
                    <span className="text-muted mr-auto">{r.last ? `Last order ${r.last}` : 'No orders yet'}</span>
                    {r.c.phone && <a className="btn-fx h-7 w-7 grid place-items-center rounded-lg border border-line" href={`tel:${r.c.phone.replace(/\s/g, '')}`} title={`Call ${r.c.phone}`} aria-label="Call">☎</a>}
                    {tg && <a className="btn-fx h-7 w-7 grid place-items-center rounded-lg border border-line" href={tg} target="_blank" rel="noreferrer" title="Telegram" aria-label="Telegram">✈</a>}
                    {can('quotations', 'create') && <Link className="btn-fx h-7 px-2 grid place-items-center rounded-lg border border-line" href={`/quotations/quick?customer=${r.c.id}`} title="Quick quote">⚡ Quote</Link>}
                    <button className="btn-fx h-7 px-2 rounded-lg border border-line" onClick={() => setDrawer(r.c.id)} title="Preview">Peek</button>
                  </div>
                </article>
              );
            })}
          </div>
          {rows.length > galleryLimit && <div className="text-center mt-4"><Btn onClick={() => setGalleryLimit(galleryLimit + 60)}>Show more ({rows.length - galleryLimit} more)</Btn></div>}
        </div>
      ) : <div data-no-peek>
      <DataList rows={rows} rowKey={(r) => r.c.id} loading={loading} onRowClick={(r) => setDrawer(r.c.id)} initialSort={dupView ? undefined : { key: 'name', dir: 1 }}
        rowClass={(r) => dupView && dupIndex.get(r.c.id)! % 2 === 1 && 'bg-panel/60'}
        columns={[
          ...cols.map((col) => ({
            key: col, label: label(col), num: ['ytd', 'credit_limit'].includes(col), edit: EDIT[col],
            sort: col === 'trend' ? undefined : (r: typeof rows[number]) => col === 'health' ? HEALTHS.indexOf(r.st?.health || 'none') : col === 'ytd' ? r.ytd : col === 'last_order' ? r.last : col === 'credit_limit' ? (r.c.credit_limit || 0) : col === 'sales_person' ? (pname.get(r.c.assigned_to || '') || '') : String((r.c as any)[col === 'group' ? 'group_name' : col] || '').toLowerCase(),
            render: (r: typeof rows[number]) => cell(col, r),
          })),
          ...(dupView && canMerge ? [{ key: 'merge', label: '', card: false, render: (r: typeof rows[number]) => {
            const g = dupIndex.get(r.c.id)!; const first = dupGroups[g][0].id === r.c.id || rows.find((x) => dupIndex.get(x.c.id) === g)?.c.id === r.c.id;
            return first ? <Btn className="text-xs" variant="primary" onClick={() => setMerging(dupGroups[g].map((c) => c.id))}>Merge these {dupGroups[g].length}</Btn> : null;
          } }] : []),
        ]}
        bulk={canMerge || can('customers', 'export') || me?.role === 'admin' ? (selected, clear) => <>
          {canMerge && <Btn variant="primary" disabled={selected.length < 2} title={selected.length < 2 ? 'Tick at least 2 customers' : ''} onClick={() => { setMerging(selected.map((r) => r.c.id)); clear(); }}>Merge</Btn>}
          {me?.role === 'admin' && <Select value="" aria-label="Assign sales person" onChange={async (e) => { const v = e.target.value; if (!v) return; await assignCustomers(selected.map((r) => r.c), v === '__none' ? null : v, { audit, nameOf: (id) => (id ? pname.get(id) || 'someone' : 'no one'), onDone: reload }); clear(); }}>
            <option value="">Give to sales person…</option>{salesPeople(profiles).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="__none">No sales person</option>
          </Select>}
          {can('customers', 'export') && <Btn onClick={() => exportCsv(selected)}>Export selected</Btn>}
        </> : undefined}
        empty={<Empty icon={customers.length ? 'search' : 'list'} action={customers.length ? <Btn variant="primary" onClick={() => { setQ(''); setGroups([]); setPeople([]); setOnlyInactive(false); setDupView(false); }}>Clear filters</Btn> : can('customers', 'create') ? <div className="flex gap-2"><Btn variant="primary" onClick={() => setForm(true)}>+ Add a customer</Btn><Link href="/import"><Btn>Import from Excel</Btn></Link></div> : null}>
          {customers.length ? 'No customers match your search or filters.' : 'No customers yet. Add your first one, or import a list from Excel.'}
        </Empty>} />
      </div>}
      <CustomerDrawer c={di >= 0 ? rows[di].c : null} stats={di >= 0 ? rows[di].st : undefined} profiles={profiles} orders={orders} quotations={quotations}
        onClose={() => setDrawer(null)} onPrev={di > 0 ? () => setDrawer(rows[di - 1].c.id) : undefined} onNext={di >= 0 && di < rows.length - 1 ? () => setDrawer(rows[di + 1].c.id) : undefined} />
      {merging && <MergeCustomersModal list={customers.filter((c) => merging.includes(c.id))} profiles={profiles} onClose={() => setMerging(null)}
        onDone={() => { setMerging(null); reload(); }} />}
      {form && <CustomerForm open onClose={() => setForm(false)} profiles={profiles} groups={allGroups} onSaved={() => reload()} />}
    </div>
  );
}

const toneOf = (h: Health) => (h === 'growing' ? 'ok' : h === 'at_risk' ? 'warn' : h === 'lost' ? 'bad' : 'fg') as 'ok' | 'warn' | 'bad' | 'fg';
