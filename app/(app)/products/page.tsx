'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteWithUndo } from '@/lib/undo';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Check, Denied, Empty, Field, Input, LazySelect, Modal, MultiSelect, PageHeader, Select, Tabs } from '@/components/ui';
import { toast } from '@/components/Toast';
import { PdfImport } from './PdfImport';
import { TidyDesigns } from '@/components/TidyDesigns';
import { planTidy } from '@/lib/priceList';
import { NewCollection } from '@/components/NewCollection';
import { StockLookup } from '@/components/StockLookup';
import { coloursText, launchLabel, parseColours, USES, useOf } from '@/lib/catalog';
import { cls, download, toCSV } from '@/lib/utils';
import type { Collection, GroupPrice, PriceHistory, Product } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';
import { useMedia, useVirtual } from '@/lib/useVirtual';

export default function Products() {
  const { t, can, me, money, audit } = useApp();
  const router = useRouter();
  const { products, customers, collections, reload } = useData(['products', 'customers', 'collections']);
  const [tab, setTab] = useState('collections');
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const [brands, setBrands] = useState<string[]>([]);
  const [uses, setUses] = useState<string[]>([]);
  const [onlyLoose, setOnlyLoose] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Record<string, Partial<Product> & { coloursText?: string }>>({});
  const [hist, setHist] = useState<PriceHistory[]>([]);
  const [gp, setGp] = useState<Product | null>(null);
  const [limit, setLimit] = useState(100);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [newCol, setNewCol] = useState<null | { forDesigns?: string[] }>(null);
  const [tidy, setTidy] = useState(false);
  const showCost = me?.role === 'admin' || me?.visibility?.show_cost;
  const showMargin = me?.role === 'admin' || me?.visibility?.show_margin;
  const canEdit = can('products', 'edit');

  useEffect(() => { const p = new URLSearchParams(window.location.search); if (p.get('q')) { setQ(p.get('q')!); setTab('designs'); } if (p.get('tab')) setTab(p.get('tab')!); }, []);
  useEffect(() => { if (tab === 'history') db.list<PriceHistory>('price_history').then((h) => setHist(h.sort((a, b) => (a.changed_at < b.changed_at ? 1 : -1)))); }, [tab, products]);

  const colById = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  const allBrands = Array.from(new Set([...products.map((p) => p.brand), ...collections.map((c) => c.brand)])).filter(Boolean).sort();
  const ql = q.toLowerCase();
  const matchP = (p: Product) => !ql || `${p.sku} ${p.name} ${p.description || ''} ${p.brand} ${colById.get(p.collection_id || '')?.name || ''} ${coloursText(p.colours)}`.toLowerCase().includes(ql);
  const rows = useMemo(() => products.filter((p) => (showInactive || p.active !== false) && (!brands.length || brands.includes(p.brand)) && (!onlyLoose || !p.collection_id)
    && (!uses.length || uses.includes(useOf(p, colById.get(p.collection_id || '')))) && matchP(p))
    .sort((a, b) => a.brand.localeCompare(b.brand) || (colById.get(a.collection_id || '')?.name || '~').localeCompare(colById.get(b.collection_id || '')?.name || '~') || a.name.localeCompare(b.name)),
  [products, q, brands, uses, onlyLoose, showInactive, colById]); // eslint-disable-line react-hooks/exhaustive-deps

  // collections with their designs, grouped by brand
  const designsOf = useMemo(() => { const m = new Map<string, Product[]>(); products.forEach((p) => { if (p.collection_id && p.active !== false) { const l = m.get(p.collection_id) || []; l.push(p); m.set(p.collection_id, l); } }); return m; }, [products]);
  const colRows = useMemo(() => collections.filter((c) => (showInactive || c.active !== false) && (!brands.length || brands.includes(c.brand)) && (!uses.length || uses.includes(c.use || ''))
    && (!ql || `${c.name} ${c.brand}`.toLowerCase().includes(ql) || (designsOf.get(c.id) || []).some(matchP)))
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name)), [collections, designsOf, q, brands, uses, showInactive]); // eslint-disable-line react-hooks/exhaustive-deps
  const loose = products.filter((p) => !p.collection_id && p.active !== false).length;
  const canTidy = can('products', 'edit') && can('products', 'delete');
  const tidyN = useMemo(() => (canTidy ? planTidy(products, collections).steps.length : 0), [products, collections, canTidy]);

  // Designs table: only the rows in view are drawn (thousands of designs stay smooth)
  const isDesk = useMedia('(min-width: 768px)');
  const [designBox, setDesignBox] = useState<HTMLDivElement | null>(null);
  const designList = useMemo(() => [...Object.keys(editing).filter((k) => k.startsWith('new-')).map((id) => ({ id, brand: '', sku: '', name: '', price: 0, ...editing[id] } as Product)), ...rows], [editing, rows]);
  const dv = useVirtual({ count: designList.length, rowHeight: 41, overscan: 14, scroller: designBox });

  if (!can('products')) return <Denied />;

  async function saveAll() {
    for (const [id, patch0] of Object.entries(editing)) {
      const { coloursText: ct, ...patch } = patch0;
      const old = products.find((p) => p.id === id);
      const clean: any = { ...patch, updated_at: new Date().toISOString() };
      if (patch.price !== undefined) {
        // an empty price means "use the collection price"
        const col = colById.get((patch.collection_id ?? old?.collection_id) || '');
        if ((patch.price as any) === '' && col) { clean.price = col.price ?? old?.price ?? 0; clean.price_own = false; } else { clean.price = +patch.price || 0; clean.price_own = true; }
      }
      if (patch.cost !== undefined) clean.cost = patch.cost === null || (patch.cost as any) === '' ? null : +patch.cost;
      if (ct !== undefined) clean.colours = parseColours(ct, old?.colours);
      if (patch.collection_id !== undefined) clean.collection_id = patch.collection_id || null;
      Object.keys(clean).forEach((k) => clean[k] === undefined && delete clean[k]);
      if (id.startsWith('new-')) {
        const [p] = await db.insert('products', { brand: '', sku: '', name: '', unit: '', price: 0, active: true, colours: [], ...clean });
        await audit('create', 'product', p.id, `${p.sku} ${p.name}`);
      } else {
        await db.update('products', id, clean);
        if (old && clean.price !== undefined && clean.price !== old.price) await db.insert('price_history', { product_id: id, sku: old.sku, old_price: old.price, new_price: clean.price, changed_at: new Date().toISOString() });
        await audit('edit', 'product', id, `${old?.sku || old?.name}: ${Object.keys(clean).join(', ')}`);
      }
    }
    setEditing({}); reload();
  }
  const ed = (id: string, k: string, v: any) => setEditing((e) => ({ ...e, [id]: { ...e[id], [k]: v } }));
  const val = (p: Product, k: string) => ((editing[p.id] as any)?.[k] ?? (k === 'coloursText' ? coloursText(p.colours) : (p as any)[k]) ?? '') as any;
  const dirty = Object.keys(editing).length > 0;
  const cellInput = (p: Product, k: string, c = '', type = 'text', ph = '') => canEdit
    ? <input type={type} placeholder={ph} className={`w-full bg-transparent outline-none border-b border-transparent focus:border-fg placeholder:text-muted/60 ${c}`} value={val(p, k)} onChange={(e) => ed(p.id, k, e.target.value)} />
    : <span className={c}>{String((p as any)[k] ?? '')}</span>;
  async function moveTo(colId: string) {
    const col = colById.get(colId); if (!col) return;
    for (const id of Array.from(sel)) await db.update('products', id, { collection_id: colId, brand: col.brand, updated_at: new Date().toISOString() });
    await audit('edit', 'product', undefined, `${sel.size} designs → ${col.name}`);
    toast(`${sel.size} design${sel.size === 1 ? '' : 's'} moved to ${col.name}`); setSel(new Set()); reload();
  }

  return (
    <div>
      <PageHeader title={t('products')} subtitle={`${collections.length} collection${collections.length === 1 ? '' : 's'} · ${products.filter((p) => p.active !== false).length.toLocaleString()} designs · ${allBrands.length} brands`}
        actions={<>
          {can('products', 'export') && <Btn onClick={async () => { download('designs.csv', toCSV(rows.map((p) => ({ brand: p.brand, collection: colById.get(p.collection_id || '')?.name || '', code: p.sku, design: p.name, colours: coloursText(p.colours), use: useOf(p, colById.get(p.collection_id || '')), unit: p.unit, price: p.price, ...(showCost ? { cost: p.cost } : {}) }))), 'text/csv'); await audit('export', 'products', undefined, `${rows.length} rows`); }}>{t('export')} CSV</Btn>}
          {can('products', 'create') && <Link href="/import?kind=products"><Btn>Import Excel</Btn></Link>}
          {can('products', 'create') && <Btn variant="primary" onClick={() => setNewCol({})}>+ Collection</Btn>}
        </>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'collections', label: `Collections (${collections.length})` }, { id: 'designs', label: 'Designs' }, { id: 'stock', label: 'Price & stock' }, ...(can('products', 'create') ? [{ id: 'pdf', label: 'Upload price list (PDF)' }] : []), { id: 'history', label: 'Price history' }]} />

      {(tab === 'collections' || tab === 'designs') && (
        <div className="flex flex-wrap gap-x-3 gap-y-2 mb-3 items-center">
          <Input placeholder="Search collection, design, colour or code…" value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search products" />
          <MultiSelect label={t('brand')} value={brands} onChange={setBrands} options={allBrands.map((b) => ({ value: b, label: b }))} />
          <MultiSelect label="Use" value={uses} onChange={setUses} options={USES.map((u) => ({ value: u, label: u }))} />
          <Check checked={showInactive} onChange={setShowInactive}>Show removed</Check>
          {tab === 'designs' && <Check checked={onlyLoose} onChange={setOnlyLoose}>Not in a collection ({loose.toLocaleString()})</Check>}
          {tab === 'designs' && <div className="ml-auto flex gap-2">
            {canTidy && tidyN > 0 && <Btn onClick={() => setTidy(true)} title="Merge copies of the same design and put designs into their collection">Tidy up ({tidyN.toLocaleString()})</Btn>}
            {can('products', 'create') && <Btn onClick={() => ed('new-' + Date.now(), 'active', true)}>+ Design</Btn>}
            {dirty && <><Btn onClick={() => setEditing({})}>{t('cancel')}</Btn><Btn variant="primary" onClick={saveAll}>{t('save')} ({Object.keys(editing).length})</Btn></>}
          </div>}
        </div>
      )}

      {tab === 'collections' && (
        <div className="space-y-4">
          {loose > 0 && <div className="surface px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 text-sm"><p className="flex-1 min-w-0"><Badge tone="warn" className="mr-1.5">{loose.toLocaleString()}</Badge>designs are not in a collection yet. Upload your price list with its Collection column (PDF or Excel) and they are moved into their collections, with copies merged. Or tick them on the Designs tab and choose “Move to collection”.</p><div className="flex flex-wrap gap-2 shrink-0">{canTidy && tidyN > 0 && <Btn variant="primary" onClick={() => setTidy(true)}>Tidy up ({tidyN.toLocaleString()})</Btn>}{can('products', 'create') && <Btn onClick={() => setTab('pdf')}>Upload price list</Btn>}<Btn onClick={() => { setTab('designs'); setOnlyLoose(true); }}>Show them</Btn></div></div>}
          {(() => {
            const byBrand = new Map<string, Collection[]>();
            colRows.forEach((c) => { const l = byBrand.get(c.brand) || []; l.push(c); byBrand.set(c.brand, l); });
            return allBrands.filter((b) => byBrand.has(b)).map((b) => <CollectionSection key={b} brand={b} cols={byBrand.get(b)!} designsOf={designsOf} />);
          })()}
          {!colRows.length && <div className="surface"><Empty icon={collections.length ? 'search' : 'box'} action={!collections.length && can('products', 'create') ? <div className="flex gap-2"><Btn variant="primary" onClick={() => setNewCol({})}>+ New collection</Btn><Link href="/import?kind=products"><Btn>Import from Excel</Btn></Link></div> : null}>
            {collections.length ? 'No collections match your search.' : 'No collections yet. Create one, or import your price list from Excel with Brand, Collection, Design and Colour columns.'}</Empty></div>}
        </div>
      )}

      {tab === 'designs' && (
        <>
          {sel.size > 0 && canEdit && (
            <div className="surface px-4 py-2.5 mb-3 flex flex-wrap items-center gap-2 text-sm sticky top-14 md:top-2 z-20">
              <b>{sel.size}</b> selected
              <Select value="" onChange={(e) => { if (e.target.value === '__new') setNewCol({ forDesigns: Array.from(sel) }); else if (e.target.value) moveTo(e.target.value); }} aria-label="Move to collection">
                <option value="">Move to collection…</option><option value="__new">+ New collection…</option>
                {collections.map((c) => <option key={c.id} value={c.id}>{c.brand} · {c.name}</option>)}
              </Select>
              <Btn variant="ghost" onClick={() => setSel(new Set())}>Clear</Btn>
            </div>
          )}
          {isDesk && <div className="hidden md:block surface overflow-hidden"><div className="table-scroll" ref={setDesignBox}>
            <table className="tbl no-rise">
              <thead><tr>{canEdit && <th className="w-8"><input type="checkbox" aria-label="Select all" checked={rows.length > 0 && rows.every((p) => sel.has(p.id))} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((p) => p.id)) : new Set())} /></th>}
                <th>{t('brand')}</th><th>Collection</th><th>Code</th><th>Design</th><th>Colours</th><th>Use</th><th>{t('unit')}</th><th className="num">{t('price')} (USD)</th>{showCost && <th className="num">{t('cost')}</th>}{showMargin && <th className="num">{t('margin')}</th>}<th /></tr></thead>
              <tbody ref={dv.listRef}>
                {dv.padTop > 0 && <tr className="v-pad" aria-hidden="true" style={{ height: dv.padTop }}><td colSpan={20} /></tr>}
                {designList.slice(dv.start, dv.end).map((p, vi) => {
                  const col = colById.get(val(p, 'collection_id') || '');
                  const follows = p.price_own === false && editing[p.id]?.price === undefined;
                  const price = +(val(p, 'price') || 0), cost = val(p, 'cost');
                  return (
                    <tr key={p.id} ref={vi === 0 ? dv.measureRef : undefined} className={editing[p.id] ? 'bg-panel' : ''}>
                      {canEdit && <td>{!p.id.startsWith('new-') && <input type="checkbox" aria-label={`Select ${p.name}`} checked={sel.has(p.id)} onChange={(e) => setSel((s) => { const n = new Set(s); e.target.checked ? n.add(p.id) : n.delete(p.id); return n; })} />}</td>}
                      <td className="min-w-[110px]">{cellInput(p, 'brand')}</td>
                      <td className="min-w-[140px]">{canEdit ? <LazySelect className="w-full bg-transparent outline-none bare-field text-sm" value={val(p, 'collection_id')} onChange={(e) => { const c = colById.get(e.target.value); ed(p.id, 'collection_id', e.target.value); if (c) ed(p.id, 'brand', c.brand); }}
                        current={<option value={val(p, 'collection_id') || ''}>{col?.name || '—'}</option>}
                        options={() => <><option value="">—</option>{collections.filter((c) => !val(p, 'brand') || c.brand === val(p, 'brand') || c.id === val(p, 'collection_id')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</>} /> : col?.name}</td>
                      <td className="min-w-[80px] font-mono text-xs">{cellInput(p, 'sku', '', 'text', 'optional')}</td>
                      <td className="min-w-[170px]">{cellInput(p, 'name')}{p.active === false && <Badge tone="warn">removed</Badge>}</td>
                      <td className="min-w-[180px] text-xs">{cellInput(p, 'coloursText', '', 'text', 'e.g. Charcoal, Taupe (02)')}</td>
                      <td className="min-w-[110px]">{canEdit ? <LazySelect className="w-full bg-transparent outline-none bare-field text-sm" value={val(p, 'use') || ''} onChange={(e) => ed(p.id, 'use', e.target.value || null)}
                        current={<option value={val(p, 'use') || ''}>{val(p, 'use') || col?.use || '—'}</option>}
                        options={() => <><option value="">{col?.use || '—'}</option>{USES.map((u) => <option key={u} value={u}>{u}</option>)}</>} /> : useOf(p, col)}</td>
                      <td className="min-w-[72px]">{cellInput(p, 'unit')}</td>
                      <td className="num w-32">{canEdit ? <span className="flex items-center gap-1 justify-end">{follows && <span className="text-[10px] text-muted" title="Uses the collection price">coll.</span>}<input type="number" className={cls('w-20 bg-transparent outline-none border-b border-transparent focus:border-fg text-right', follows && 'text-muted')} value={val(p, 'price')} onChange={(e) => ed(p.id, 'price', e.target.value)} placeholder={col?.price != null ? String(col.price) : ''} /></span> : money(p.price)}</td>
                      {showCost && <td className="num min-w-[88px]">{cellInput(p, 'cost', 'text-right', 'number')}</td>}
                      {showMargin && <td className="num text-muted">{cost !== '' && cost != null && price ? (((price - +cost) / price) * 100).toFixed(1) + '%' : ''}</td>}
                      <td className="whitespace-nowrap text-right">
                        {!p.id.startsWith('new-') && <button className="text-xs underline text-muted mr-2" onClick={() => setGp(p)}>Group prices</button>}
                        {can('products', 'delete') && !p.id.startsWith('new-') && <button className="text-xs text-muted hover:text-bad" onClick={async () => { const [ph, gpr] = await Promise.all([db.list('price_history', { product_id: p.id }), db.list('group_prices', { product_id: p.id })]); const orig = products.find((x) => x.id === p.id) || p; await deleteWithUndo({ table: 'products', rows: [orig], also: [{ table: 'price_history', rows: ph }, { table: 'group_prices', rows: gpr }], label: `${p.sku} ${p.name}`, audit, onUndone: reload }); }}>{t('delete')}</button>}
                      </td>
                    </tr>
                  );
                })}
                {dv.padBottom > 0 && <tr className="v-pad" aria-hidden="true" style={{ height: dv.padBottom }}><td colSpan={20} /></tr>}
              </tbody>
            </table></div>
            {!rows.length && <Empty icon={products.length ? 'search' : 'box'} action={products.length ? <Btn variant="primary" onClick={() => setQ('')}>Clear search</Btn> : can('products', 'create') ? <Link href="/import"><Btn variant="primary">Import price list</Btn></Link> : null}>{products.length ? 'No designs match your search. Check the spelling, or search by code.' : 'No designs yet. Import your price list from Excel or PDF.'}</Empty>}
          </div>}
          <p className="hidden md:block text-xs text-muted mt-2">Leave the price empty to use the collection price. Colours: separate with commas; a code can go in brackets, e.g. “Charcoal (01)”.</p>
          {!isDesk && <div className="md:hidden space-y-2">
            {rows.slice(0, limit).map((p) => (
              <div key={p.id} className="surface p-3.5 [content-visibility:auto] [contain-intrinsic-size:auto_84px]">
                <div className="flex justify-between gap-3"><span className="font-medium min-w-0">{p.name}</span><span className="font-semibold tabular-nums shrink-0">{money(p.price)}</span></div>
                <div className="text-xs text-muted mt-0.5">{[p.brand, colById.get(p.collection_id || '')?.name, p.sku, useOf(p, colById.get(p.collection_id || ''))].filter(Boolean).join(' · ')}</div>
                {(p.colours?.length || 0) > 0 && <div className="text-xs mt-1">{coloursText(p.colours)}</div>}
              </div>
            ))}
          </div>}
          {!isDesk && rows.length > limit && <div className="text-center mt-3"><Btn onClick={() => setLimit(limit + 200)}>Show more ({(rows.length - limit).toLocaleString()} more)</Btn></div>}
        </>
      )}

      {tab === 'stock' && <StockLookup products={products} collections={collections} />}
      {tab === 'pdf' && <PdfImport existing={products} onDone={() => { reload(); setTab('collections'); }} />}
      {tidy && <TidyDesigns products={products} collections={collections} onClose={() => setTidy(false)} onDone={reload} onUploadPdf={() => setTab('pdf')} />}

      {tab === 'history' && (
        <div className="surface overflow-hidden"><div className="table-scroll">
          <table className="tbl">
            <thead><tr><th>{t('date')}</th><th>Code</th><th>Design</th><th className="num">Old</th><th className="num">New</th><th className="num">Change</th></tr></thead>
            <tbody>{hist.slice(0, 500).map((h) => {
              const p = products.find((x) => x.id === h.product_id); const ch = h.old_price ? ((h.new_price - h.old_price) / h.old_price) * 100 : 0;
              return <tr key={h.id}><td>{h.changed_at.slice(0, 10)}</td><td className="font-mono text-xs">{h.sku}</td><td>{p?.name}</td><td className="num">{money(h.old_price)}</td><td className="num">{money(h.new_price)}</td><td className={`num ${ch > 0 ? 'text-bad' : 'text-ok'}`}>{ch > 0 ? '+' : ''}{ch.toFixed(1)}%</td></tr>;
            })}</tbody>
          </table></div>
          {!hist.length && <Empty>No price changes yet.</Empty>}
        </div>
      )}

      {gp && <GroupPrices product={gp} groups={Array.from(new Set(customers.map((c) => c.group_name || '').filter(Boolean)))} onClose={() => setGp(null)} />}
      {newCol && <NewCollection brands={allBrands} onClose={() => setNewCol(null)} onSaved={async (c) => {
        if (newCol.forDesigns?.length) { for (const id of newCol.forDesigns) await db.update('products', id, { collection_id: c.id, brand: c.brand }); toast(`${newCol.forDesigns.length} designs moved to ${c.name}`); setSel(new Set()); reload(); }
        else router.push(`/products/collections/${c.id}`);
        setNewCol(null);
      }} />}
    </div>
  );
}

function GroupPrices({ product, groups, onClose }: { product: Product; groups: string[]; onClose: () => void }) {
  const { can, audit } = useApp();
  const [list, setList] = useState<GroupPrice[]>([]);
  const [vals, setVals] = useState<Record<string, string>>({});
  useEffect(() => { db.list<GroupPrice>('group_prices', { product_id: product.id }).then((l) => { setList(l); setVals(Object.fromEntries(l.map((x) => [x.group_name, String(x.price)]))); }); }, [product.id]);
  async function save() {
    for (const g of groups) {
      const ex = list.find((x) => x.group_name === g); const v = vals[g];
      if (ex && !v) await db.remove('group_prices', ex.id);
      else if (ex && v) await db.update('group_prices', ex.id, { price: +v });
      else if (v) await db.insert('group_prices', { product_id: product.id, group_name: g, price: +v });
    }
    await audit('edit', 'group_prices', product.id, product.sku || product.name); onClose();
  }
  return (
    <Modal open onClose={onClose} title={`Price per customer group · ${product.name}`} footer={can('products', 'edit') && <Btn variant="primary" onClick={save}>Save</Btn>}>
      <p className="text-sm text-muted mb-3">Standard price: ${product.price}. Leave empty to use the standard price. Used automatically in quotations for customers in that group.</p>
      <div className="space-y-2">{groups.map((g) => <Field key={g} label={g}><Input type="number" step="0.01" value={vals[g] || ''} onChange={(e) => setVals({ ...vals, [g]: e.target.value })} /></Field>)}</div>
    </Modal>
  );
}

/**
 * One brand's collections. Only the rows in view are drawn (the page can hold 700+ collections),
 * with spacer rows keeping the scroll height.
 */
function CollectionSection({ brand, cols, designsOf }: { brand: string; cols: Collection[]; designsOf: Map<string, Product[]> }) {
  const { money } = useApp();
  const router = useRouter();
  const v = useVirtual({ count: cols.length, rowHeight: 41, overscan: 10, scroller: 'window' });
  return (
    <section className="surface overflow-hidden">
                <header className="flex items-center justify-between px-5 py-3 border-b border-line/70"><h3 className="font-medium">{brand}</h3><span className="text-xs text-muted">{`${cols.length.toLocaleString()} collection${cols.length === 1 ? '' : 's'}`}</span></header>
      <div className="overflow-x-auto"><table className="tbl no-rise">
        <thead><tr><th>Collection</th><th>Use</th><th>Launched</th><th className="num">Collection price</th><th className="num">Designs</th><th className="num">Colours</th><th className="num">Own prices</th></tr></thead>
        <tbody ref={v.listRef}>
          {v.padTop > 0 && <tr className="v-pad" aria-hidden="true" style={{ height: v.padTop }}><td colSpan={7} /></tr>}
          {cols.slice(v.start, v.end).map((c, vi) => {
            const ds = designsOf.get(c.id) || [];
            return (
                    <tr key={c.id} ref={vi === 0 ? v.measureRef : undefined} className="cursor-pointer" onClick={() => router.push(`/products/collections/${c.id}`)}>
                      <td><Link href={`/products/collections/${c.id}`} className="font-medium hover:underline">{c.name}</Link>{c.code && <span className="ml-2 text-[11px] text-muted font-mono">{c.code}</span>}{c.active === false && <> <Badge tone="warn">removed</Badge></>}</td>
                      <td>{c.use || <span className="text-muted">—</span>}</td>
                      <td className="text-muted whitespace-nowrap">{launchLabel(c.launched) || '—'}</td>
                      <td className="num">{c.price != null ? <>{money(c.price)}{c.unit ? <span className="text-muted"> / {c.unit}</span> : null}</> : <span className="text-muted">—</span>}</td>
                      <td className="num">{ds.length}</td>
                      <td className="num">{ds.reduce((a, d) => a + (d.colours?.length || 0), 0)}</td>
                      <td className="num text-muted">{ds.filter((d) => d.price_own !== false && c.price != null && d.price !== c.price).length || '—'}</td>
                    </tr>);
          })}
          {v.padBottom > 0 && <tr className="v-pad" aria-hidden="true" style={{ height: v.padBottom }}><td colSpan={7} /></tr>}
        </tbody>
      </table></div>
    </section>
  );
}
