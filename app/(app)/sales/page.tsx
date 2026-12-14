'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { LiveLinkChip } from '@/components/LiveLinkWatch';
import { SalesSources, SOURCE_LABEL, sourceOf, useUploads, type SaleSource } from '@/components/SalesSources';
import { Btn, Denied, Empty, Field, Input, Modal, MultiSelect, PageHeader, Select } from '@/components/ui';
import { DataList, FilterChips, SavedViews } from '@/components/DataList';
import { toast } from '@/components/Toast';
import { deleteWithUndo } from '@/lib/undo';
import { download, rateOn, toCSV } from '@/lib/utils';
import type { Sale } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';

export default function Page() { return <Suspense><SalesRecords /></Suspense>; }

function SalesRecords() {
  const sp = useSearchParams();
  const { t, can, money, me, audit, rates } = useApp();
  const { sales, customers, profiles, orders, loading } = useData(['sales', 'customers', 'profiles', 'orders']);
  const uploads = useUploads();
  const [src, setSrc] = useState<SaleSource | ''>('');
  const [qLive, setQ] = useState(sp.get('q') || ''); const q = useDebounced(qLive);
  const [brands, setBrands] = useState<string[]>(sp.get('brand') ? [sp.get('brand')!] : []);
  const [from, setFrom] = useState(sp.get('from') || '');
  const [to, setTo] = useState(sp.get('to') || '');
  const [month, setMonth] = useState(sp.get('month') || '');
  const [person, setPerson] = useState(sp.get('person') || '');
  const [cust, setCust] = useState(sp.get('customer') || '');
  const [edit, setEdit] = useState<Sale | null>(null);
  useEffect(() => { if (sp.get('month')) { setFrom(''); setTo(''); } }, [sp]);

  const cname = useMemo(() => new Map(customers.map((c) => [c.id, c.name])), [customers]);
  const pname = new Map(profiles.map((p) => [p.id, p.name]));
  const allBrands = Array.from(new Set(sales.map((s) => s.brand))).sort();
  const base = useMemo(() => sales.filter((s) =>
    (!brands.length || brands.includes(s.brand)) && (!month || s.date.startsWith(month)) && (!from || s.date >= from) && (!to || s.date <= to)
    && (!person || s.sales_person === person) && (!cust || s.customer_id === cust)
    && (!q || `${s.invoice_no} ${cname.get(s.customer_id) || s.customer_name} ${s.product} ${s.sku} ${s.brand}`.toLowerCase().includes(q.toLowerCase()))),
  [sales, brands, month, from, to, person, cust, q, cname]);
  // "Show" in the breakdown narrows the list to one source (Excel, orders, uploads, by hand)
  const rows = useMemo(() => (src ? base.filter((s) => sourceOf(s, uploads).kind === src) : base), [base, src, uploads]);
  const total = rows.reduce((a, s) => a + s.amount, 0);
  const invoices = new Set(rows.map((s) => s.invoice_no)).size;

  if (!can('customers') && !can('dashboard')) return <Denied />;
  const canEdit = can('import', 'edit'), canDel = can('import', 'delete');
  const clear = () => { setQ(''); setBrands([]); setFrom(''); setTo(''); setMonth(''); setPerson(''); setCust(''); setSrc(''); };
  const exportCsv = async (list: Sale[]) => {
    download('sales-records.csv', toCSV(list.map((s) => ({ invoice_no: s.invoice_no, date: s.date, customer: cname.get(s.customer_id) || s.customer_name, brand: s.brand, product: s.product, sku: s.sku, qty: s.qty, unit_price: s.unit_price, amount: s.amount, sales_person: pname.get(s.sales_person || '') }))), 'text/csv');
    await audit('export', 'sales', undefined, `${list.length} rows`);
  };

  return (
    <div>
      <PageHeader title={t('sales_records')} subtitle={`${rows.length.toLocaleString()} lines · ${invoices.toLocaleString()} invoices · ${money(total)}`}
        actions={<>{can('import', 'create') && <LiveLinkChip />}{(can('import', 'create') || me?.role === 'admin') && <Link href="/import/pdf"><Btn title="Record invoices you made by hand">⤒ Invoices from PDF</Btn></Link>}{(can('import', 'export') || can('customers', 'export')) && <Btn onClick={() => exportCsv(rows)}>{t('export')} CSV</Btn>}</>} />
      <div className="flex flex-wrap gap-2 mb-3 items-center">
        <Input placeholder="Search invoice, customer, product…" value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <MultiSelect label={t('brand')} value={brands} onChange={setBrands} options={allBrands.map((b) => ({ value: b, label: b }))} />
        <Input type="date" aria-label="From" value={from} onChange={(e) => { setFrom(e.target.value); setMonth(''); }} className="!w-[150px]" />
        <span className="text-muted text-sm">→</span>
        <Input type="date" aria-label="To" value={to} onChange={(e) => { setTo(e.target.value); setMonth(''); }} className="!w-[150px]" />
        {me?.role === 'admin' && <Select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Sales person"><option value="">{t('sales_person')}: {t('all')}</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}
        <div className="md:ml-auto"><SavedViews page="sales" state={{ q, brands, from, to, month, person, cust }} apply={(v) => { setQ(v.q); setBrands(v.brands); setFrom(v.from); setTo(v.to); setMonth(v.month); setPerson(v.person); setCust(v.cust); }} /></div>
      </div>
      <FilterChips onClearAll={clear} chips={[
        ...(q ? [{ label: `“${q}”`, onRemove: () => setQ('') }] : []),
        ...brands.map((b) => ({ label: b, onRemove: () => setBrands(brands.filter((x) => x !== b)) })),
        ...(month ? [{ label: month, onRemove: () => setMonth('') }] : []),
        ...(from ? [{ label: `From ${from}`, onRemove: () => setFrom('') }] : []),
        ...(to ? [{ label: `To ${to}`, onRemove: () => setTo('') }] : []),
        ...(person ? [{ label: pname.get(person) || 'Sales person', onRemove: () => setPerson('') }] : []),
        ...(cust ? [{ label: cname.get(cust) || 'Customer', onRemove: () => setCust('') }] : []),
        ...(src ? [{ label: SOURCE_LABEL[src], onRemove: () => setSrc('') }] : []),
      ]} />
      {!loading && <SalesSources rows={base} all={sales} orders={orders} cname={cname} show={src} onShow={setSrc} defaultOpen={sp.get('sources') === '1'} />}
      <DataList rows={rows} rowKey={(s) => s.id} loading={loading} initialSort={{ key: 'date', dir: -1 }} onRowClick={canEdit ? (s) => setEdit(s) : undefined}
        columns={[
          { key: 'date', label: t('date'), sort: (s) => s.date, render: (s) => <span className="whitespace-nowrap">{s.date}</span> },
          { key: 'invoice', label: t('invoice_no'), sort: (s) => s.invoice_no, render: (s) => <span className="font-medium">{s.invoice_no || '—'}</span> },
          { key: 'customer', label: t('customer'), sort: (s) => cname.get(s.customer_id) || '', render: (s) => <Link className="hover:underline" href={`/customers/${s.customer_id}`}>{cname.get(s.customer_id) || s.customer_name}</Link> },
          { key: 'brand', label: t('brand'), sort: (s) => s.brand, render: (s) => s.brand },
          { key: 'product', label: t('product'), sort: (s) => s.product || '', render: (s) => <span>{s.product}{s.sku && <span className="text-xs text-muted font-mono"> · {s.sku}</span>}{s.amount < 0 && <span className="pill pill-bad ml-1.5">credit note</span>}</span> },
          { key: 'qty', label: t('qty'), num: true, sort: (s) => s.qty, render: (s) => s.qty },
          { key: 'amount', label: t('amount'), num: true, sort: (s) => s.amount, render: (s) => money(s.amount, s.rate) },
          { key: 'person', label: t('sales_person'), sort: (s) => pname.get(s.sales_person || '') || '', render: (s) => pname.get(s.sales_person || '') || '—' },
        ]}
        bulk={canDel || can('import', 'export') ? (sel, clr) => <>
          <Btn onClick={() => exportCsv(sel)}>Export selected</Btn>
          {canDel && <Btn variant="danger" onClick={async () => { await deleteWithUndo({ table: 'sales', rows: sel, label: `${sel.length} sales line${sel.length === 1 ? '' : 's'}`, audit }); clr(); }}>Delete</Btn>}
        </> : undefined}
        empty={<Empty icon={sales.length ? 'search' : 'list'} action={sales.length ? <Btn variant="primary" onClick={clear}>Clear filters</Btn> : <Link href="/import"><Btn variant="primary">Import sales</Btn></Link>}>
          {sales.length ? 'No sales lines match these filters.' : 'No sales yet. Import your sales file to see every invoice line here.'}
        </Empty>} />
      {edit && <EditSale s={edit} customers={customers} brands={allBrands} onClose={() => setEdit(null)} rates={rates} audit={audit} canDel={canDel} />}
    </div>
  );
}

function EditSale({ s, customers, brands, onClose, rates, audit, canDel }: { s: Sale; customers: any[]; brands: string[]; onClose: () => void; rates: any[]; audit: any; canDel: boolean }) {
  const [v, setV] = useState({ ...s });
  const set = (k: keyof Sale, x: any) => setV((o) => ({ ...o, [k]: x }));
  async function save() {
    const qty = +v.qty || 0, price = +v.unit_price || 0;
    const amount = +v.amount || +(qty * price).toFixed(2);
    const c = customers.find((x) => x.id === v.customer_id);
    try {
      await db.update('sales', s.id, { date: v.date, invoice_no: v.invoice_no, customer_id: v.customer_id, customer_name: c?.name || v.customer_name, brand: v.brand.trim(), product: v.product, sku: v.sku, qty, unit_price: price, amount, rate: v.date !== s.date ? rateOn(rates, v.date) : s.rate });
      await audit('edit', 'sales', s.id, `${v.invoice_no} ${v.product}`);
      toast('Sales line updated'); onClose();
    } catch (e: any) { toast('Could not save: ' + (e.message || e), 'bad'); }
  }
  return (
    <Modal open onClose={onClose} title={`Edit sales line · ${s.invoice_no || s.date}`}
      footer={<>{canDel && <Btn variant="danger" className="mr-auto" onClick={async () => { onClose(); await deleteWithUndo({ table: 'sales', rows: [s], label: 'Sales line', audit }); }}>Delete</Btn>}<Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" onClick={save}>Save</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><Input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Invoice No."><Input value={v.invoice_no || ''} onChange={(e) => set('invoice_no', e.target.value)} /></Field>
        <Field label="Customer" className="col-span-2"><Select className="w-full" value={v.customer_id} onChange={(e) => set('customer_id', e.target.value)}>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Brand"><Input list="sale-brands" value={v.brand} onChange={(e) => set('brand', e.target.value)} /><datalist id="sale-brands">{brands.map((b) => <option key={b} value={b} />)}</datalist></Field>
        <Field label="SKU / Code"><Input value={v.sku || ''} onChange={(e) => set('sku', e.target.value)} /></Field>
        <Field label="Product" className="col-span-2"><Input value={v.product || ''} onChange={(e) => set('product', e.target.value)} /></Field>
        <Field label="Quantity"><Input type="number" value={v.qty} onChange={(e) => set('qty', e.target.value)} /></Field>
        <Field label="Unit price (USD)"><Input type="number" step="0.01" value={v.unit_price} onChange={(e) => set('unit_price', e.target.value)} /></Field>
        <Field label="Amount (USD)" className="col-span-2"><Input type="number" step="0.01" value={v.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
      </div>
      <p className="text-xs text-muted mt-3">Changes count straight away in the dashboard, year-over-year and postcards.</p>
    </Modal>
  );
}
