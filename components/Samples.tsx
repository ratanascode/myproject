'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { cache, db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { addDays, cls, today } from '@/lib/utils';
import { useMedia, useProgressive, useVirtual } from '@/lib/useVirtual';
import { Badge, Btn, Card, Empty, Field, Input, Modal, Select, Textarea } from './ui';
import { toast } from './Toast';
import { EditSample } from './SampleEdit';
import type { Collection, Customer, Product, Sale, Sample, SampleKind, SampleStock } from '@/lib/types';

export const KIND: Record<SampleKind, string> = { book: 'Sample book', hanger: 'Hanger' };
export const STATUS: Record<Sample['status'], { label: string; tone: 'ok' | 'gray' | 'bad' }> = { out: { label: 'With customer', tone: 'ok' }, returned: { label: 'Returned', tone: 'gray' }, lost: { label: 'Lost', tone: 'bad' } };

/** Samples and sample stock, shared by every page and kept live. */
export function useSamples() {
  const [s, setS] = useState<{ samples: Sample[]; stock: SampleStock[]; missing: boolean }>({ samples: cache.get('samples') || [], stock: cache.get('sample_stock') || [], missing: false });
  useEffect(() => {
    const pull = () => setS((x) => ({ ...x, samples: cache.get('samples') || [], stock: cache.get('sample_stock') || [] }));
    Promise.all([db.all('samples', 15_000), db.all('sample_stock', 15_000)]).then(pull).catch(() => setS((x) => ({ ...x, missing: true })));
    return cache.subscribe((t) => { if (t === 'samples' || t === 'sample_stock') { if (cache.get(t) === null) db.all(t).then(pull).catch(() => {}); else pull(); } });
  }, []);
  return s;
}

/** What a stock line is called: "Bouclé 2026 · book" or "Bouclé 2026 · BC-210 hanger". */
export const stockLabel = (st: Pick<SampleStock, 'kind' | 'collection_id' | 'product_id'>, cols: Map<string, Collection>, prods: Map<string, Product>) =>
  `${cols.get(st.collection_id || '')?.name || 'Collection'}${st.product_id ? ' · ' + (prods.get(st.product_id)?.name || 'design') : ''}`;

const nameKey = (s: string) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\u1780-\u17ff]+/g, '');

/** Collection names on the price list: collections that have designs or a price. */
export function priceListNames(collections: Collection[], products: Product[]) {
  const withDesigns = new Set(products.map((p) => p.collection_id).filter(Boolean));
  return new Set(collections.filter((c) => withDesigns.has(c.id) || c.price != null).map((c) => nameKey(c.name)));
}

/** Is this stock line discontinued? Set by hand, or else: its collection's name is not on the price list. */
export function stockStatus(st: SampleStock, cols: Map<string, Collection>, onList: Set<string>) {
  const c = cols.get(st.collection_id || '');
  const auto = onList.size > 0 && (!c || !onList.has(nameKey(c.name)));
  return { discontinued: st.discontinued ?? auto, auto: st.discontinued == null, notOnList: auto };
}

const findStock = (stock: SampleStock[], kind: SampleKind, collectionId: string, productId?: string | null) =>
  stock.find((x) => x.kind === kind && x.collection_id === collectionId && (x.product_id || null) === (productId || null));

/** Record a sample given to a customer (and take it out of stock). */
export function GiveSample({ onClose, customerId, collectionId, kind: kind0, productId }: { onClose: () => void; customerId?: string; collectionId?: string; kind?: SampleKind; productId?: string | null }) {
  const { me, audit } = useApp();
  const { customers, collections, products } = useData(['customers', 'collections', 'products']);
  const { stock } = useSamples();
  const [f, setF] = useState({ customer: customerId || '', kind: kind0 || ('book' as SampleKind), collection: collectionId || '', product: productId || '', qty: 1, given_on: today(), return_by: '', note: '' });
  const [busy, setBusy] = useState(false);
  const designs = products.filter((p) => p.collection_id === f.collection && p.active !== false);
  const st = f.collection ? findStock(stock, f.kind, f.collection, f.kind === 'hanger' ? f.product || null : null) : undefined;
  async function save() {
    if (!f.customer || !f.collection) { toast('Choose the customer and the collection.', 'bad'); return; }
    setBusy(true);
    try {
      const [s] = await db.insert<Sample>('samples', { stock_id: st?.id || null, kind: f.kind, collection_id: f.collection, product_id: f.kind === 'hanger' ? f.product || null : null, customer_id: f.customer, qty: f.qty || 1, given_on: f.given_on, given_by: me?.id, return_by: f.return_by || null, status: 'out', note: f.note });
      if (st) await db.update('sample_stock', st.id, { in_stock: Math.max(0, st.in_stock - (f.qty || 1)) });
      const cname = customers.find((c) => c.id === f.customer)?.name;
      await audit('create', 'sample', s.id, `${KIND[f.kind]} ${collections.find((c) => c.id === f.collection)?.name} → ${cname}`);
      toast(`${KIND[f.kind]} recorded for ${cname}`); onClose();
    } catch (e: any) { toast(/samples|sample_stock/.test(e?.message || '') ? 'Samples need a small database update. Ask the admin to run supabase/migrations/013_fabric_samples.sql.' : 'Could not save: ' + (e?.message || e), 'bad'); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title="Give a sample" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={save}>Save</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Customer" className="col-span-2"><Select className="w-full" value={f.customer} onChange={(e) => setF({ ...f, customer: e.target.value })} disabled={!!customerId}><option value="">Choose…</option>{customers.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Type" className="col-span-2">
          <div className="inline-flex rounded-lg border border-line overflow-hidden w-fit">{(['book', 'hanger'] as SampleKind[]).map((k) => <button key={k} type="button" onClick={() => setF({ ...f, kind: k })} className={cls('h-8 px-4 text-sm', f.kind === k ? 'bg-brand text-brandfg' : 'hover:bg-panel')}>{KIND[k]}</button>)}</div>
        </Field>
        <Field label="Collection" className="col-span-2"><Select className="w-full" value={f.collection} onChange={(e) => setF({ ...f, collection: e.target.value, product: '' })}><option value="">Choose…</option>{collections.filter((c) => c.active !== false).sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.brand} · {c.name}</option>)}</Select></Field>
        {f.kind === 'hanger' && <Field label="Hanger shows" className="col-span-2"><Select className="w-full" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })}><option value="">The whole collection</option>{designs.map((d) => <option key={d.id} value={d.id}>{d.name}{d.sku ? ` (${d.sku})` : ''}</option>)}</Select></Field>}
        <Field label="Given on"><Input type="date" value={f.given_on} onChange={(e) => setF({ ...f, given_on: e.target.value })} /></Field>
        <Field label="Quantity"><Input type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: Math.max(1, +e.target.value || 1) })} /></Field>
        <Field label="Return by (optional)" className="col-span-2"><div className="flex gap-2 items-center"><Input type="date" value={f.return_by} onChange={(e) => setF({ ...f, return_by: e.target.value })} className="!w-44" />
          {[30, 60, 90].map((n) => <button key={n} type="button" className="text-xs underline text-muted" onClick={() => setF({ ...f, return_by: addDays(f.given_on, n) })}>{n} days</button>)}</div></Field>
        <Field label="Note" className="col-span-2"><Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
      {f.collection && <p className={cls('text-xs mt-3', st && st.in_stock <= 0 ? 'text-bad' : 'text-muted')}>{st ? (st.in_stock > 0 ? `${st.in_stock} in stock now · ${st.in_stock - f.qty} left after this` : 'None left in stock. It will still be recorded.') : 'This sample isn’t in your stock list, so stock won’t change. Add it on the Samples page → Stock.'}</p>}
    </Modal>
  );
}

/** Mark returned (back into stock) or lost. */
export async function setSampleStatus(s: Sample, status: Sample['status'], stock: SampleStock[], audit: (a: string, e: string, id?: string, d?: string) => Promise<void>) {
  await db.update('samples', s.id, { status, returned_on: status === 'returned' ? today() : null });
  const st = stock.find((x) => x.id === s.stock_id) || findStock(stock, s.kind, s.collection_id || '', s.product_id);
  if (st && status === 'returned' && s.status === 'out') await db.update('sample_stock', st.id, { in_stock: st.in_stock + (s.qty || 1) });
  if (st && s.status === 'returned' && status !== 'returned') await db.update('sample_stock', st.id, { in_stock: Math.max(0, st.in_stock - (s.qty || 1)) });
  await audit('edit', 'sample', s.id, `→ ${status}`);
}

/** A list of samples (customer page, Samples page). */
export function SampleList({ list, showCustomer = true, compact = false }: { list: Sample[]; showCustomer?: boolean; compact?: boolean }) {
  const { audit, can, me } = useApp();
  const { customers, collections, products } = useData(['customers', 'collections', 'products']);
  const { stock } = useSamples();
  const [edit, setEdit] = useState<Sample | null>(null);
  const cols = new Map(collections.map((c) => [c.id, c])), prods = new Map(products.map((p) => [p.id, p])), cname = new Map(customers.map((c) => [c.id, c.name]));
  const td = today();
  // computers: a virtualized table (1,000+ samples scroll smoothly); phones: a list that grows as you scroll
  const isDesk = useMedia('(min-width: 768px)');
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const v = useVirtual({ count: list.length, rowHeight: 49, overscan: 12, scroller: compact ? 'window' : box });
  const pg = useProgressive(list.length, 60);
  if (!list.length) return <p className="text-sm text-muted">No samples yet.</p>;
  return (
    <>
    {edit && <EditSample sample={edit} onClose={() => setEdit(null)} />}
    {/* computers: a table whose header stays in view */}
    {isDesk && <div ref={setBox} className={cls('hidden md:block', !compact && 'table-scroll')}>
      <table className="tbl no-rise">
        <thead><tr><th>Type</th><th>Sample</th>{showCustomer && <th>Customer</th>}<th>Given</th><th>Return by</th><th className="num">Qty</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody ref={v.listRef}>
          {v.padTop > 0 && <tr className="v-pad" aria-hidden="true" style={{ height: v.padTop }}><td colSpan={8} /></tr>}
          {list.slice(v.start, v.end).map((s, vi) => {
          const late = s.status === 'out' && s.return_by && s.return_by < td;
          return (
            <tr key={s.id} ref={vi === 0 ? v.measureRef : undefined}>
              <td><Badge tone="brand">{KIND[s.kind]}</Badge></td>
              <td className="min-w-[160px] max-w-[320px]"><span className="block truncate" title={s.note || undefined}><span className="font-medium">{cols.get(s.collection_id || '')?.name || 'Collection'}</span>{s.product_id && <span className="text-muted"> · {prods.get(s.product_id)?.name}</span>}{s.note && !compact && <span className="text-xs text-muted"> — {s.note}</span>}</span></td>
              {showCustomer && <td><Link className="hover:underline" href={`/customers/${s.customer_id}`}>{cname.get(s.customer_id) || '—'}</Link></td>}
              <td className="whitespace-nowrap text-muted">{s.given_on}</td>
              <td className={cls('whitespace-nowrap', late ? 'text-bad font-medium' : 'text-muted')}>{s.return_by || '—'}</td>
              <td className="num">{s.qty || 1}</td>
              <td>{late ? <Badge tone="bad" dot>Return overdue</Badge> : <Badge tone={STATUS[s.status].tone} dot>{STATUS[s.status].label}</Badge>}</td>
              <td className="whitespace-nowrap text-right">
                {s.status === 'out' && can('samples', 'edit') && <>
                  <Btn className="text-xs" onClick={async () => { await setSampleStatus(s, 'returned', stock, audit); toast('Marked returned · back in stock'); }}>Returned</Btn>{' '}
                  <Btn variant="ghost" className="text-xs text-muted" onClick={async () => { await setSampleStatus(s, 'lost', stock, audit); toast('Marked lost'); }}>Lost</Btn>
                </>}
                {(can('samples', 'edit') || (s.given_by && s.given_by === me?.id)) && <Btn variant="ghost" className="text-xs" onClick={() => setEdit(s)} aria-label="Edit sample">Edit</Btn>}
              </td>
            </tr>
          );
        })}
          {v.padBottom > 0 && <tr className="v-pad" aria-hidden="true" style={{ height: v.padBottom }}><td colSpan={8} /></tr>}
        </tbody>
      </table>
    </div>}
    {/* phones: the compact list */}
    {!isDesk && <><ul className="md:hidden divide-y divide-line">
      {list.slice(0, pg.limit).map((s) => {
        const late = s.status === 'out' && s.return_by && s.return_by < td;
        return (
          <li key={s.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Badge tone="brand">{KIND[s.kind]}</Badge>
            <span className="min-w-0 flex-1"><b className="font-medium">{cols.get(s.collection_id || '')?.name || 'Collection'}</b>{s.product_id && <> · {prods.get(s.product_id)?.name}</>}{s.qty > 1 && ` × ${s.qty}`}
              {showCustomer && <> · <Link className="hover:underline" href={`/customers/${s.customer_id}`}>{cname.get(s.customer_id) || '—'}</Link></>}
              <span className="block text-xs text-muted">Given {s.given_on}{s.return_by ? ` · return by ${s.return_by}` : ''}{s.note && !compact ? ` · ${s.note}` : ''}</span></span>
            {late ? <Badge tone="bad">Return overdue</Badge> : <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Badge>}
            {s.status === 'out' && can('samples', 'edit') && <span className="flex gap-1">
              <Btn className="text-xs" onClick={async () => { await setSampleStatus(s, 'returned', stock, audit); toast('Marked returned · back in stock'); }}>Returned</Btn>
              <Btn variant="ghost" className="text-xs text-muted" onClick={async () => { await setSampleStatus(s, 'lost', stock, audit); toast('Marked lost'); }}>Lost</Btn>
            </span>}
            {(can('samples', 'edit') || (s.given_by && s.given_by === me?.id)) && <Btn variant="ghost" className="text-xs" onClick={() => setEdit(s)} aria-label="Edit sample">Edit</Btn>}
          </li>
        );
      })}
    </ul>
    {pg.more && <div ref={pg.sentinel} className="py-3 text-center text-xs text-muted">Loading more…</div>}</>}
    </>
  );
}

/** Customer page block. */
export function CustomerSamples({ customer }: { customer: Customer }) {
  const { can } = useApp();
  const { samples, missing } = useSamples();
  const [give, setGive] = useState(false);
  const list = samples.filter((s) => s.customer_id === customer.id).sort((a, b) => (a.status === 'out' ? 0 : 1) - (b.status === 'out' ? 0 : 1) || (a.given_on < b.given_on ? 1 : -1));
  return (
    <Card title={<span className="flex items-center gap-2">Samples <span className="text-muted font-normal text-xs">{list.filter((s) => s.status === 'out').length} with customer</span></span>} actions={!missing && can('samples', 'create') && <Btn className="text-xs" onClick={() => setGive(true)}>+ Give sample</Btn>}>
      {missing ? <p className="text-sm text-muted">Samples need a small database update. Ask the admin to run supabase/migrations/013_fabric_samples.sql in Supabase → SQL Editor.</p> : <SampleList list={list} showCustomer={false} compact />}
      {give && <GiveSample customerId={customer.id} onClose={() => setGive(false)} />}
    </Card>
  );
}

/** Regular customers = bought in the last 12 months. Who doesn't have this collection's book yet? */
export function withoutBook(collectionId: string, customers: Customer[], sales: Sale[], samples: Sample[]) {
  const from = addDays(today(), -365);
  const spend = new Map<string, number>();
  sales.forEach((s) => { if (s.date >= from) spend.set(s.customer_id, (spend.get(s.customer_id) || 0) + s.amount); });
  const has = new Set(samples.filter((s) => s.kind === 'book' && s.collection_id === collectionId && s.status === 'out').map((s) => s.customer_id));
  const regular = customers.filter((c) => spend.has(c.id));
  return { has: customers.filter((c) => has.has(c.id)), missing: regular.filter((c) => !has.has(c.id)).sort((a, b) => (spend.get(b.id) || 0) - (spend.get(a.id) || 0)), spend, regular: regular.length };
}

/** Collection page block: sample stock and who has the book. */
export function CollectionSamples({ collection, designs, customers, sales }: { collection: Collection; designs: Product[]; customers: Customer[]; sales: Sale[] }) {
  const { money, can } = useApp();
  const { samples, stock, missing } = useSamples();
  const [give, setGive] = useState<{ customerId?: string; kind?: SampleKind } | null>(null);
  const [add, setAdd] = useState(false);
  const mine = stock.filter((s) => s.collection_id === collection.id);
  const out = (st: SampleStock) => samples.filter((s) => s.status === 'out' && s.kind === st.kind && s.collection_id === st.collection_id && (s.product_id || null) === (st.product_id || null)).reduce((a, s) => a + (s.qty || 1), 0);
  const cov = useMemo(() => withoutBook(collection.id, customers, sales, samples), [collection.id, customers, sales, samples]);
  const prods = new Map(designs.map((d) => [d.id, d]));
  const all = useData(['collections', 'products']);
  const onList = useMemo(() => priceListNames(all.collections, all.products), [all.collections, all.products]);
  if (missing) return <Card title="Sample books and hangers"><p className="text-sm text-muted">Samples need a small database update. Ask the admin to run supabase/migrations/013_fabric_samples.sql in Supabase → SQL Editor.</p></Card>;
  return (
    <div className="grid lg:grid-cols-2 gap-4 items-start">
      <Card title="Sample stock" actions={can('samples', 'edit') && <Btn className="text-xs" onClick={() => setAdd(true)}>+ Add stock</Btn>}>
        {mine.length ? <ul className="divide-y divide-line">{mine.map((st) => <StockRow key={st.id} st={st} out={out(st)} status={stockStatus(st, new Map([[collection.id, collection]]), onList)} label={`${KIND[st.kind]}${st.product_id ? ' · ' + (prods.get(st.product_id)?.name || 'design') : ''}`} />)}</ul>
          : <p className="text-sm text-muted">No sample books or hangers counted for this collection yet.</p>}
      </Card>
      <Card title={<span>Who has the sample book <span className="text-muted font-normal text-xs">{cov.has.length} of {cov.regular} regular customers</span></span>}>
        <div className="h-2.5 rounded-full bg-panel overflow-hidden mb-3"><div className="h-full rounded-full bg-chart" style={{ width: `${cov.regular ? (Math.min(cov.has.length, cov.regular) / cov.regular) * 100 : 0}%` }} /></div>
        {cov.missing.length ? <>
          <p className="text-xs text-muted mb-2">Regular customers without this book (biggest buyers first):</p>
          <ul className="divide-y divide-line">{cov.missing.slice(0, 8).map((c) => (
            <li key={c.id} className="py-1.5 flex items-center gap-2 text-sm"><Link href={`/customers/${c.id}`} className="flex-1 min-w-0 truncate hover:underline">{c.name}</Link><span className="text-xs text-muted tabular-nums">{money(cov.spend.get(c.id) || 0)}</span>{can('samples', 'create') && <Btn className="text-xs" onClick={() => setGive({ customerId: c.id, kind: 'book' })}>Give book</Btn>}</li>
          ))}</ul>
          {cov.missing.length > 8 && <Link href={`/samples?tab=coverage&c=${collection.id}`} className="text-xs underline mt-2 inline-block">See all {cov.missing.length}</Link>}
        </> : <p className="text-sm text-muted">{cov.regular ? 'Every regular customer has this book. 👏' : 'No regular customers yet.'}</p>}
      </Card>
      {give && <GiveSample collectionId={collection.id} customerId={give.customerId} kind={give.kind} onClose={() => setGive(null)} />}
      {add && <AddStock collectionId={collection.id} onClose={() => setAdd(false)} />}
    </div>
  );
}

export function StockRow({ st, out, label, status, onEdit }: { st: SampleStock; out: number; label: React.ReactNode; status?: { discontinued: boolean; auto: boolean; notOnList: boolean }; onEdit?: () => void }) {
  const { can, audit } = useApp();
  const disc = !!status?.discontinued;
  const low = !disc && st.in_stock <= st.low_at;
  const change = async (d: number) => { await db.update('sample_stock', st.id, { in_stock: Math.max(0, st.in_stock + d) }); await audit('edit', 'sample_stock', st.id, `${d > 0 ? '+' : ''}${d}`); };
  const toggle = async () => {
    try { await db.update('sample_stock', st.id, { discontinued: !disc }); await audit('edit', 'sample_stock', st.id, disc ? 'current again' : 'discontinued'); toast(disc ? 'Marked current' : 'Marked discontinued'); }
    catch (e: any) { toast(/discontinued/.test(e?.message || '') ? 'This needs a small database update. Ask the admin to run supabase/migrations/014_samples_discontinued.sql in Supabase → SQL Editor.' : 'Could not save: ' + (e?.message || e), 'bad', { life: 8000 }); }
  };
  return (
    <li className={cls('py-2 flex flex-wrap items-center gap-3 text-sm', disc && 'opacity-70')}>
      <span className="flex-1 min-w-0">{label}<span className="block text-xs text-muted">{out} with customers{status?.notOnList && ' · not on the price list'}</span></span>
      {disc && <Badge tone="bad">Discontinued</Badge>}
      {low && <Badge tone="warn">Low</Badge>}
      {status && can('samples', 'edit') && <Btn variant="ghost" className="text-xs" onClick={toggle} title={disc ? 'Show it as a current sample again' : 'Mark this sample discontinued'}>{disc ? 'Not discon.' : 'Discon.'}</Btn>}
      <span className="flex items-center gap-1">
        {can('samples', 'edit') && <Btn className="w-9 !px-0" onClick={() => change(-1)} aria-label="One less">−</Btn>}
        <b className="w-10 text-center tabular-nums display text-base">{st.in_stock}</b>
        {can('samples', 'edit') && <Btn className="w-9 !px-0" onClick={() => change(1)} aria-label="One more">+</Btn>}
      </span>
      <span className="text-xs text-muted w-14">in stock</span>
      {onEdit && can('samples', 'edit') && <Btn variant="ghost" className="text-xs" onClick={onEdit} aria-label="Edit stock line">Edit</Btn>}
    </li>
  );
}

/** Add books or hangers to the stock list (or more of one you already count). */
export function AddStock({ collectionId, onClose }: { collectionId?: string; onClose: () => void }) {
  const { audit } = useApp();
  const { collections, products } = useData(['collections', 'products']);
  const { stock } = useSamples();
  const [f, setF] = useState({ kind: 'book' as SampleKind, collection: collectionId || '', product: '', qty: 10, low: 2 });
  const designs = products.filter((p) => p.collection_id === f.collection && p.active !== false);
  async function save() {
    if (!f.collection) { toast('Choose the collection.', 'bad'); return; }
    const ex = findStock(stock, f.kind, f.collection, f.kind === 'hanger' ? f.product || null : null);
    try {
      if (ex) await db.update('sample_stock', ex.id, { in_stock: ex.in_stock + f.qty, low_at: f.low });
      else await db.insert('sample_stock', { kind: f.kind, collection_id: f.collection, product_id: f.kind === 'hanger' ? f.product || null : null, in_stock: f.qty, low_at: f.low });
      await audit('edit', 'sample_stock', undefined, `+${f.qty} ${KIND[f.kind]}`);
      toast(`${f.qty} added to stock`); onClose();
    } catch (e: any) { toast(/sample_stock/.test(e?.message || '') ? 'Samples need update 010.' : 'Could not save: ' + (e?.message || e), 'bad'); }
  }
  return (
    <Modal open onClose={onClose} title="Add to sample stock" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" onClick={save}>Add</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type" className="col-span-2"><div className="inline-flex rounded-lg border border-line overflow-hidden w-fit">{(['book', 'hanger'] as SampleKind[]).map((k) => <button key={k} type="button" onClick={() => setF({ ...f, kind: k })} className={cls('h-8 px-4 text-sm', f.kind === k ? 'bg-brand text-brandfg' : 'hover:bg-panel')}>{KIND[k]}</button>)}</div></Field>
        <Field label="Collection" className="col-span-2"><Select className="w-full" value={f.collection} disabled={!!collectionId} onChange={(e) => setF({ ...f, collection: e.target.value, product: '' })}><option value="">Choose…</option>{collections.filter((c) => c.active !== false).map((c) => <option key={c.id} value={c.id}>{c.brand} · {c.name}</option>)}</Select></Field>
        {f.kind === 'hanger' && <Field label="Hanger shows" className="col-span-2"><Select className="w-full" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })}><option value="">The whole collection</option>{designs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>}
        <Field label="How many to add"><Input type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: Math.max(1, +e.target.value || 1) })} /></Field>
        <Field label="Warn when only this many left"><Input type="number" min={0} value={f.low} onChange={(e) => setF({ ...f, low: Math.max(0, +e.target.value || 0) })} /></Field>
      </div>
    </Modal>
  );
}
