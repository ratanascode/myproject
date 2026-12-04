'use client';
import { deleteWithUndo } from '@/lib/undo';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Denied, Empty, Field, Input, Modal, MultiSelect, PageHeader, Tabs } from '@/components/ui';
import { PdfImport } from './PdfImport';
import { download, toCSV } from '@/lib/utils';
import type { GroupPrice, PriceHistory, Product } from '@/lib/types';

export default function Products() {
  const { t, can, me, money, audit } = useApp();
  const { products, customers, reload } = useData(['products', 'customers']);
  const [tab, setTab] = useState('list');
  const [q, setQ] = useState('');
  const [brands, setBrands] = useState<string[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Record<string, Partial<Product>>>({});
  const [hist, setHist] = useState<PriceHistory[]>([]);
  const [gp, setGp] = useState<Product | null>(null);
  const [limit, setLimit] = useState(100);
  const showCost = me?.role === 'admin' || me?.visibility?.show_cost;
  const showMargin = me?.role === 'admin' || me?.visibility?.show_margin;
  const canEdit = can('products', 'edit');

  useEffect(() => { const x = new URLSearchParams(window.location.search).get('q'); if (x) setQ(x); }, []);
  useEffect(() => { db.list<PriceHistory>('price_history').then((h) => setHist(h.sort((a, b) => (a.changed_at < b.changed_at ? 1 : -1)))); }, [products]);

  const allBrands = Array.from(new Set(products.map((p) => p.brand))).sort();
  const rows = useMemo(() => products.filter((p) => (showInactive || p.active !== false) && (!brands.length || brands.includes(p.brand)) &&
    (!q || `${p.sku} ${p.name} ${p.description} ${p.brand}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.sku.localeCompare(b.sku)), [products, q, brands, showInactive]);

  if (!can('products')) return <Denied />;

  async function saveAll() {
    for (const [id, patch] of Object.entries(editing)) {
      const old = products.find((p) => p.id === id);
      const clean = { ...patch, price: patch.price !== undefined ? +patch.price : undefined, cost: patch.cost !== undefined ? (patch.cost === null || (patch.cost as any) === '' ? null : +patch.cost) : undefined, updated_at: new Date().toISOString() };
      Object.keys(clean).forEach((k) => (clean as any)[k] === undefined && delete (clean as any)[k]);
      if (id.startsWith('new-')) {
        const [p] = await db.insert('products', { brand: '', sku: '', name: '', unit: '', price: 0, active: true, ...clean });
        await audit('create', 'product', p.id, `${p.sku} ${p.name}`);
      } else {
        await db.update('products', id, clean);
        if (old && clean.price !== undefined && clean.price !== old.price) await db.insert('price_history', { product_id: id, sku: old.sku, old_price: old.price, new_price: clean.price, changed_at: new Date().toISOString() });
        await audit('edit', 'product', id, `${old?.sku}: ${Object.keys(clean).join(', ')}`);
      }
    }
    setEditing({}); reload();
  }
  const ed = (id: string, k: keyof Product, v: any) => setEditing((e) => ({ ...e, [id]: { ...e[id], [k]: v } }));
  const val = (p: Product, k: keyof Product) => (editing[p.id]?.[k] ?? p[k] ?? '') as any;
  const newRows = Object.keys(editing).filter((k) => k.startsWith('new-')).map((id) => ({ id, brand: '', sku: '', name: '', price: 0, ...editing[id] } as Product));
  const dirty = Object.keys(editing).length > 0;

  const cellInput = (p: Product, k: keyof Product, cls = '', type = 'text') => canEdit
    ? <input type={type} className={`w-full bg-transparent outline-none border-b border-transparent focus:border-fg ${cls}`} value={val(p, k)} onChange={(e) => ed(p.id, k, e.target.value)} />
    : <span className={cls}>{String(p[k] ?? '')}</span>;

  return (
    <div>
      <PageHeader title={t('products')} subtitle={`${rows.length} products · ${allBrands.length} brands`}
        actions={<>
          {can('products', 'export') && <Btn onClick={async () => { download('products.csv', toCSV(rows.map((p) => ({ brand: p.brand, sku: p.sku, name: p.name, description: p.description, unit: p.unit, price: p.price, ...(showCost ? { cost: p.cost } : {}) }))), 'text/csv'); await audit('export', 'products', undefined, `${rows.length} rows`); }}>{t('export')} CSV</Btn>}
          {can('products', 'create') && <Btn onClick={() => setTab('pdf')}>Upload PDF</Btn>}
        </>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'list', label: 'Product list' }, ...(can('products', 'create') ? [{ id: 'pdf', label: 'Upload price list (PDF)' }] : []), { id: 'history', label: 'Price history' }]} />

      {tab === 'list' && (
        <>
          <div className="flex flex-wrap gap-2 mb-3 items-center">
            <Input placeholder={t('search') + ' SKU / name…'} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
            <MultiSelect label={t('brand')} value={brands} onChange={setBrands} options={allBrands.map((b) => ({ value: b, label: b }))} />
            <label className="text-sm flex items-center gap-1.5"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />Show removed</label>
            <div className="ml-auto flex gap-2">
              {can('products', 'create') && <Btn onClick={() => ed('new-' + Date.now(), 'active', true)}>+ Row</Btn>}
              {dirty && <><Btn onClick={() => setEditing({})}>{t('cancel')}</Btn><Btn variant="primary" onClick={saveAll}>{t('save')} ({Object.keys(editing).length})</Btn></>}
            </div>
          </div>
          <div className="hidden md:block overflow-x-auto surface">
            <table className="tbl">
              <thead><tr><th>{t('brand')}</th><th>{t('sku')}</th><th>{t('name')}</th><th>{t('description')}</th><th>{t('unit')}</th><th className="num">{t('price')} (USD)</th>{showCost && <th className="num">{t('cost')}</th>}{showMargin && <th className="num">{t('margin')}</th>}<th /></tr></thead>
              <tbody>
                {[...newRows, ...rows.slice(0, limit)].map((p) => {
                  const price = +val(p, 'price'), cost = val(p, 'cost');
                  return (
                    <tr key={p.id} className={editing[p.id] ? 'bg-panel' : ''}>
                      <td className="min-w-[120px]">{cellInput(p, 'brand')}</td>
                      <td className="min-w-[80px] font-mono text-xs">{cellInput(p, 'sku')}</td>
                      <td className="min-w-[200px]">{cellInput(p, 'name')}{p.active === false && <Badge tone="warn">removed</Badge>}</td>
                      <td className="min-w-[140px] text-muted">{cellInput(p, 'description')}</td>
                      <td className="w-20">{cellInput(p, 'unit')}</td>
                      <td className="num w-28">{cellInput(p, 'price', 'text-right', 'number')}</td>
                      {showCost && <td className="num w-24">{cellInput(p, 'cost', 'text-right', 'number')}</td>}
                      {showMargin && <td className="num text-muted">{cost !== '' && cost != null && price ? (((price - +cost) / price) * 100).toFixed(1) + '%' : ''}</td>}
                      <td className="whitespace-nowrap text-right">
                        {!p.id.startsWith('new-') && <button className="text-xs underline text-muted mr-2" onClick={() => setGp(p)}>Group prices</button>}
                        {can('products', 'delete') && !p.id.startsWith('new-') && <button className="text-xs text-muted hover:text-bad" onClick={async () => { const [ph, gp] = await Promise.all([db.list('price_history', { product_id: p.id }), db.list('group_prices', { product_id: p.id })]); const orig = products.find((x) => x.id === p.id) || p; await deleteWithUndo({ table: 'products', rows: [orig], also: [{ table: 'price_history', rows: ph }, { table: 'group_prices', rows: gp }], label: `${p.sku} ${p.name}`, audit, onUndone: reload }); }}>{t('delete')}</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <Empty icon={products.length ? 'search' : 'box'} action={!products.length && can('products', 'create') ? <Btn variant="primary" onClick={() => setTab('pdf')}>Upload a PDF price list</Btn> : null}>
              {products.length ? 'No products match your search.' : 'No products yet. Upload your PDF price list to fill this table.'}
            </Empty>}
          </div>
          {/* phones: product cards (edit prices on a computer or tablet) */}
          <div className="md:hidden space-y-2">
            {rows.slice(0, limit).map((p) => (
              <div key={p.id} className="surface p-3.5">
                <div className="flex justify-between gap-3"><span className="font-medium min-w-0">{p.name}</span><span className="font-semibold tabular-nums shrink-0">{money(p.price)}</span></div>
                <div className="text-xs text-muted mt-0.5">{p.brand} · <span className="font-mono">{p.sku}</span>{p.unit ? ` · ${p.unit}` : ''}{p.active === false ? ' · removed' : ''}</div>
                {showCost && p.cost != null && <div className="text-xs text-muted mt-1">{t('cost')}: {money(+p.cost)}{showMargin && p.price ? ` · ${t('margin')} ${(((p.price - +p.cost) / p.price) * 100).toFixed(1)}%` : ''}</div>}
              </div>
            ))}
            {!rows.length && <div className="surface"><Empty icon={products.length ? 'search' : 'box'}>{products.length ? 'No products match your search.' : 'No products yet.'}</Empty></div>}
          </div>
          {rows.length > limit && <div className="text-center mt-3"><Btn onClick={() => setLimit(limit + 100)}>Show more ({rows.length - limit} more)</Btn></div>}
        </>
      )}

      {tab === 'pdf' && <PdfImport existing={products} onDone={() => { reload(); setTab('list'); }} />}

      {tab === 'history' && (
        <div className="overflow-x-auto surface">
          <table className="tbl">
            <thead><tr><th>{t('date')}</th><th>{t('sku')}</th><th>{t('product')}</th><th className="num">Old</th><th className="num">New</th><th className="num">Change</th></tr></thead>
            <tbody>{hist.map((h) => {
              const p = products.find((x) => x.id === h.product_id); const ch = h.old_price ? ((h.new_price - h.old_price) / h.old_price) * 100 : 0;
              return <tr key={h.id}><td>{h.changed_at.slice(0, 10)}</td><td className="font-mono text-xs">{h.sku}</td><td>{p?.name}</td><td className="num">{money(h.old_price)}</td><td className="num">{money(h.new_price)}</td><td className={`num ${ch > 0 ? 'text-bad' : 'text-ok'}`}>{ch > 0 ? '+' : ''}{ch.toFixed(1)}%</td></tr>;
            })}</tbody>
          </table>
          {!hist.length && <Empty>No price changes yet.</Empty>}
        </div>
      )}

      {gp && <GroupPrices product={gp} groups={Array.from(new Set(customers.map((c) => c.group_name || '').filter(Boolean)))} onClose={() => setGp(null)} />}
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
    await audit('edit', 'group_prices', product.id, product.sku); onClose();
  }
  return (
    <Modal open onClose={onClose} title={`Price list per customer group · ${product.sku}`} footer={can('products', 'edit') && <Btn variant="primary" onClick={save}>Save</Btn>}>
      <p className="text-sm text-muted mb-3">Standard price: ${product.price}. Leave empty to use the standard price. Used automatically in quotations for customers in that group.</p>
      <div className="space-y-2">{groups.map((g) => <Field key={g} label={g}><Input type="number" step="0.01" value={vals[g] || ''} onChange={(e) => setVals({ ...vals, [g]: e.target.value })} /></Field>)}</div>
    </Modal>
  );
}
