'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Badge, Btn, Card, Denied, Empty, Input, MultiSelect, PageHeader, Segmented, Select, Tabs } from '@/components/ui';
import { AddStock, GiveSample, KIND, priceListNames, SampleList, stockLabel, StockRow, stockStatus, useSamples, withoutBook } from '@/components/Samples';
import type * as XLSXNS from 'xlsx';
// the Excel reader loads only when a file is read or made
let XLSX: typeof XLSXNS;
const loadXLSX = async () => { if (!XLSX) { const m: any = await import('xlsx'); XLSX = m.default?.utils ? m.default : m; } return XLSX; };
import { today } from '@/lib/utils';
import { byNewest, launchLabel } from '@/lib/catalog';
import type { SampleKind } from '@/lib/types';
import { SampleImport } from '@/components/SampleImport';
import { SampleReport } from '@/components/SampleReport';
import { EditStock } from '@/components/SampleEdit';
import { useDebounced } from '@/lib/useDebounced';

export default function SamplesPage() {
  const { can, money } = useApp();
  const { customers, collections, products, sales } = useData(['customers', 'collections', 'products', 'sales']);
  const { samples, stock, missing } = useSamples();
  const [tab, setTab] = useState('out');
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const [kinds, setKinds] = useState<string[]>([]);
  const [status, setStatus] = useState('out');
  const [give, setGive] = useState<null | { customerId?: string; collectionId?: string; kind?: SampleKind }>(null);
  const [add, setAdd] = useState(false);
  const [imp, setImp] = useState(false);
  const [show, setShow] = useState<'current' | 'disc' | 'all'>('current');
  const [sqLive, setSq] = useState(''); const sq = useDebounced(sqLive);
  const [editSt, setEditSt] = useState<null | typeof stock[number]>(null);
  const [covCol, setCovCol] = useState('');
  useEffect(() => { const p = new URLSearchParams(location.search); if (p.get('tab')) setTab(p.get('tab')!); if (p.get('c')) setCovCol(p.get('c')!); if (p.get('filter') === 'overdue') { setTab('out'); setStatus('overdue'); } }, []);

  const cols = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  const prods = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const cname = useMemo(() => new Map(customers.map((c) => [c.id, c.name])), [customers]);
  const td = today();
  const onList = useMemo(() => priceListNames(collections, products), [collections, products]);
  const stStatus = useMemo(() => new Map(stock.map((st) => [st.id, stockStatus(st, cols, onList)])), [stock, cols, onList]);
  const isDisc = (id: string) => !!stStatus.get(id)?.discontinued;
  // the newest collection that has a sample book
  const bookCols = useMemo(() => collections.filter((c) => c.active !== false && stock.some((s) => s.kind === 'book' && s.collection_id === c.id && !isDisc(s.id))).sort(byNewest), [collections, stock, stStatus]);
  const cov = covCol || bookCols[0]?.id || '';
  const coverage = useMemo(() => (cov ? withoutBook(cov, customers, sales, samples) : null), [cov, customers, sales, samples]);

  if (!can('samples')) return <Denied />;
  const list = samples.filter((s) => (!kinds.length || kinds.includes(s.kind))
    && (status === 'all' || (status === 'overdue' ? s.status === 'out' && s.return_by && s.return_by < td : s.status === status))
    && (!q || q.toLowerCase().split(/\s+/).every((w) => `${cname.get(s.customer_id) || ''} ${cols.get(s.collection_id || '')?.name || ''} ${cols.get(s.collection_id || '')?.brand || ''} ${prods.get(s.product_id || '')?.name || ''} ${s.note || ''} ${s.given_on}`.toLowerCase().includes(w))))
    .sort((a, b) => (a.given_on < b.given_on ? 1 : -1));
  const outN = samples.filter((s) => s.status === 'out').length;
  const overdue = samples.filter((s) => s.status === 'out' && s.return_by && s.return_by < td).length;
  const low = stock.filter((s) => !isDisc(s.id) && s.in_stock <= s.low_at).length;
  const discN = stock.filter((s) => isDisc(s.id)).length;
  const outOf = (st: typeof stock[number]) => samples.filter((s) => s.status === 'out' && s.kind === st.kind && s.collection_id === st.collection_id && (s.product_id || null) === (st.product_id || null)).reduce((a, s) => a + (s.qty || 1), 0);

  async function exportStock() {
    await loadXLSX();
    const rows = stock.slice().sort((a, b) => stockLabel(a, cols, prods).localeCompare(stockLabel(b, cols, prods))).map((st) => {
      const c = cols.get(st.collection_id || ''), x = stStatus.get(st.id)!;
      return { Brand: c?.brand || '', Collection: c?.name || '', Design: st.product_id ? prods.get(st.product_id)?.name || '' : '', Type: KIND[st.kind], 'In stock': st.in_stock, 'With customers': outOf(st),
        'On price list': x.notOnList ? 'No' : 'Yes', Status: x.discontinued ? 'Discontinued' : 'Current', 'Set by': x.auto ? 'Price list check' : 'By hand' };
    });
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Sample stock'); XLSX.writeFile(wb, `Sample stock ${td}.xlsx`);
  }

  return (
    <div>
      <PageHeader title="Samples" subtitle={`${outN} with customers${overdue ? ` · ${overdue} overdue` : ''} · ${stock.reduce((a, s) => a + s.in_stock, 0)} in stock`}
        actions={<>{can('samples', 'create') && <Btn onClick={() => setImp(true)}>⤒ Import</Btn>}{can('samples', 'edit') && <Btn onClick={() => setAdd(true)}>+ Add stock</Btn>}{can('samples', 'create') && <Btn variant="primary" onClick={() => setGive({})}>+ Give a sample</Btn>}</>} />
      {missing && <div className="surface px-4 py-3 mb-4 text-sm">Samples need a small database update. Ask the admin to run <code>supabase/migrations/013_fabric_samples.sql</code> in Supabase → SQL Editor.</div>}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'out', label: `With customers (${outN})` }, { id: 'stock', label: `Stock${low ? ` · ${low} low` : ''}` }, { id: 'coverage', label: 'Who doesn’t have the newest book' }, { id: 'report', label: 'Monthly report' }]} />

      {tab === 'out' && <>
        <div className="flex flex-wrap gap-2 mb-3 items-center">
          <Input placeholder="Search customer, collection, brand, note or date…" value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
          <MultiSelect label="Type" value={kinds} onChange={setKinds} options={[{ value: 'book', label: 'Sample book' }, { value: 'hanger', label: 'Hanger' }]} />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="out">With customer</option><option value="overdue">Return overdue</option><option value="returned">Returned</option><option value="lost">Lost</option><option value="all">All</option></Select>
        </div>
        <div className={list.length ? 'surface overflow-hidden md:p-0 px-5 py-2' : 'surface'}>{list.length ? <SampleList list={list} /> : <Empty icon={samples.length ? 'search' : 'box'} action={!samples.length && can('samples', 'create') ? <Btn variant="primary" onClick={() => setGive({})}>+ Give a sample</Btn> : null}>{samples.length ? 'No samples match.' : 'No samples recorded yet. Each sample book or hanger you give to a customer appears here.'}</Empty>}</div>
      </>}

      {tab === 'stock' && <>
        <div className="flex flex-wrap gap-2 mb-3 items-center">
          <Input placeholder="Search collection or brand…" value={sqLive} onChange={(e) => setSq(e.target.value)} className="max-w-xs" aria-label="Search stock" />
          <Segmented<typeof show> label="Show" value={show} onChange={setShow} options={[['current', `Current (${stock.length - discN})`], ['disc', `Discontinued (${discN})`], ['all', `All (${stock.length})`]] as const} />
          <Btn onClick={exportStock}>Excel</Btn>
          <span className="text-xs text-muted">Discontinued = the collection’s name isn’t on your price list, or marked with “Discon.”{onList.size ? '' : ' (no price list yet, so nothing is discontinued automatically)'}</span>
        </div>
        <div className="grid lg:grid-cols-2 gap-4 items-start">
          {(['book', 'hanger'] as SampleKind[]).map((k) => {
            const rows = stock.filter((s) => s.kind === k && (show === 'all' || (show === 'disc') === isDisc(s.id)) && (!sq || `${cols.get(s.collection_id || '')?.name || ''} ${cols.get(s.collection_id || '')?.brand || ''} ${prods.get(s.product_id || '')?.name || ''}`.toLowerCase().includes(sq.toLowerCase()))).sort((a, b) => stockLabel(a, cols, prods).localeCompare(stockLabel(b, cols, prods)));
            return (
              <Card key={k} title={<span>{KIND[k]}s <span className="text-muted font-normal text-xs">{rows.length} · {rows.reduce((a, s) => a + s.in_stock, 0)} in stock</span></span>}>
                {rows.length ? <ul className="divide-y divide-line">{rows.map((st) => <StockRow key={st.id} st={st} out={outOf(st)} status={stStatus.get(st.id)} onEdit={() => setEditSt(st)} label={<><Link href={`/products/collections/${st.collection_id}`} className="font-medium hover:underline">{cols.get(st.collection_id || '')?.name || 'Collection'}</Link>{st.product_id && <span className="text-muted"> · {prods.get(st.product_id)?.name}</span>}<span className="text-xs text-muted"> · {cols.get(st.collection_id || '')?.brand}</span></>} />)}</ul>
                  : <p className="text-sm text-muted">{show === 'disc' ? `No discontinued ${KIND[k].toLowerCase()}s.` : `No ${KIND[k].toLowerCase()}s counted yet. Use “+ Add stock”.`}</p>}
              </Card>
            );
          })}
        </div>
      </>}

      {tab === 'coverage' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Collection</span>
            <Select value={cov} onChange={(e) => setCovCol(e.target.value)}>{!bookCols.length && <option value="">No sample books in stock yet</option>}{bookCols.map((c, i) => <option key={c.id} value={c.id}>{c.brand} · {c.name}{c.launched ? ` · ${launchLabel(c.launched)}` : ''}{i === 0 ? ' (newest)' : ''}</option>)}</Select>
          </div>
          {coverage ? <Card title={<span>{coverage.has.length} of {coverage.regular} regular customers have the {cols.get(cov)?.name} book</span>}>
            <div className="h-2.5 rounded-full bg-panel overflow-hidden mb-4"><div className="h-full rounded-full bg-chart" style={{ width: `${coverage.regular ? (Math.min(coverage.has.length, coverage.regular) / coverage.regular) * 100 : 0}%` }} /></div>
            {coverage.missing.length ? <div className="table-scroll -mx-5 px-5"><table className="tbl">
              <thead><tr><th>Customer</th><th>Group</th><th className="num">Bought, last 12 months</th><th /></tr></thead>
              <tbody>{coverage.missing.map((c) => <tr key={c.id}><td><Link className="hover:underline font-medium" href={`/customers/${c.id}`}>{c.name}</Link></td><td className="text-muted">{c.group_name || '—'}</td><td className="num">{money(coverage.spend.get(c.id) || 0)}</td><td className="text-right">{can('samples', 'create') && <Btn className="text-xs" onClick={() => setGive({ customerId: c.id, collectionId: cov, kind: 'book' })}>Give book</Btn>}</td></tr>)}</tbody>
            </table></div> : <p className="text-sm text-muted">Every regular customer has this book. 👏</p>}
            <p className="text-xs text-muted mt-3">Regular customers are those who bought something in the last 12 months.</p>
          </Card> : <Card><p className="text-sm text-muted">Count your sample books on the Stock tab first. The newest collection with a book appears here.</p></Card>}
        </div>
      )}

      {give && <GiveSample {...give} onClose={() => setGive(null)} />}
      {add && <AddStock onClose={() => setAdd(false)} />}
      {imp && <SampleImport onClose={() => setImp(false)} />}
      {editSt && <EditStock st={editSt} onClose={() => setEditSt(null)} />}
      {tab === 'report' && <SampleReport />}
    </div>
  );
}
