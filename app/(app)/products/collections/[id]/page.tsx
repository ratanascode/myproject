'use client';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Card, Crumbs, Denied, Empty, Field, Input, Modal, NotFound, PageSkeleton, Select, Textarea } from '@/components/ui';
import { confirmDialog } from '@/components/Confirm';
import { toast } from '@/components/Toast';
import { ColourTiles } from '@/components/Swatch';
import { coloursText, designFinder, launchLabel, launchOf, parseColours, setCollectionPrice, USES } from '@/lib/catalog';
import { addDays, cls, today } from '@/lib/utils';
import { CollectionSamples } from '@/components/Samples';
import type { Collection, Product } from '@/lib/types';

export default function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can, money, audit } = useApp();
  const { collections, products, sales, customers, loading, reload } = useData(['collections', 'products', 'sales', 'customers']);
  const [paste, setPaste] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const col = collections.find((c) => c.id === id);
  const designs = useMemo(() => products.filter((p) => p.collection_id === id).sort((a, b) => a.name.localeCompare(b.name)), [products, id]);
  const canEdit = can('products', 'edit');

  // sales of the last 12 months, by design
  const byDesign = useMemo(() => {
    const find = designFinder(designs);
    const from = addDays(today(), -365);
    const m = new Map<string, { amount: number; qty: number; customers: Set<string> }>();
    sales.forEach((s) => { if (s.date < from) return; const d = find(s); if (!d) return; const x = m.get(d.id) || { amount: 0, qty: 0, customers: new Set() }; x.amount += s.amount; x.qty += s.qty || 0; x.customers.add(s.customer_id); m.set(d.id, x); });
    return m;
  }, [sales, designs]);
  const total = Array.from(byDesign.values()).reduce((a, x) => a + x.amount, 0);

  if (!can('products')) return <Denied />;
  if (loading && !col) return <PageSkeleton rows={10} />;
  if (!col) return <NotFound title="Collection not found" href="/products" back="All products">It may have been removed, or update 010 has not been run yet.</NotFound>;

  const saveCol = async (patch: Partial<Collection>, what: string) => { await db.update('collections', col.id, { ...patch, updated_at: new Date().toISOString() }); await audit('edit', 'collection', col.id, `${col.name}: ${what}`); };
  const shown = designs.filter((d) => showRemoved || d.active !== false);
  const own = designs.filter((d) => d.price_own !== false && col.price != null && d.price !== col.price && d.active !== false).length;

  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: 'Products', href: '/products' }, { label: col.brand, href: `/products?tab=collections` }, { label: col.name }]} />
      <section className="surface p-5 vt-hero">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-[240px] flex-1">
            <p className="text-sm text-muted">{col.brand}</p>
            {canEdit ? <input defaultValue={col.name} key={col.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== col.name) saveCol({ name: v }, 'name'); }}
              className="text-2xl font-semibold tracking-tight display bg-transparent outline-none border-b border-transparent focus:border-fg w-full max-w-xl" aria-label="Collection name" />
              : <h1 className="text-2xl font-semibold tracking-tight">{col.name}</h1>}
            <div className="flex flex-wrap gap-2 mt-2 text-sm">
              <Badge tone="brand">{designs.filter((d) => d.active !== false).length} designs</Badge>
              <Badge>{designs.reduce((a, d) => a + (d.colours?.length || 0), 0)} colours</Badge>
              {own > 0 && <Badge tone="warn">{own} with their own price</Badge>}
              {!canEdit && col.code && <Badge>Code {col.code}</Badge>}
              {!canEdit && col.launched && <Badge>Launched {launchLabel(col.launched)}</Badge>}
              {col.active === false && <Badge tone="bad">removed</Badge>}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-end w-full xl:w-auto xl:min-w-[640px]">
            <Field label="Use"><Select disabled={!canEdit} value={col.use || ''} onChange={(e) => saveCol({ use: e.target.value || null }, 'use')}><option value="">—</option>{USES.map((u) => <option key={u}>{u}</option>)}</Select></Field>
            <Field label="Unit"><Input disabled={!canEdit} defaultValue={col.unit || ''} key={'u' + col.unit} onBlur={(e) => { if (e.target.value !== (col.unit || '')) saveCol({ unit: e.target.value || null }, 'unit'); }} placeholder="m" className="!w-24" /></Field>
            <Field label="Collection price (USD)" className="col-span-2 sm:col-span-1"><PriceBox col={col} designs={designs} disabled={!canEdit} onDone={reload} /></Field>
            {canEdit && <Field label="Collection code"><Input defaultValue={col.code || ''} key={'c' + col.code} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (col.code || '')) saveCol({ code: v || null }, 'code'); }} placeholder="C00933" className="font-mono" /></Field>}
            {canEdit && <Field label="Launched"><Input defaultValue={launchLabel(col.launched)} key={'l' + col.launched} onBlur={(e) => { const v = launchOf(e.target.value); if (v !== (col.launched || '')) saveCol({ launched: v || null }, 'launch date'); }} placeholder="Apr 2026" /></Field>}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-line/70">
          <div><div className="text-xs text-muted">Sales, last 12 months</div><div className="text-lg font-semibold tabular-nums display">{money(total)}</div></div>
          <div><div className="text-xs text-muted">Customers who bought</div><div className="text-lg font-semibold tabular-nums display">{new Set(Array.from(byDesign.values()).flatMap((x) => Array.from(x.customers))).size}</div></div>
          <div><div className="text-xs text-muted">Best design</div><div className="text-lg font-semibold truncate">{(() => { const b = Array.from(byDesign).sort((a, b) => b[1].amount - a[1].amount)[0]; return b ? designs.find((d) => d.id === b[0])?.name : '—'; })()}</div></div>
          <div className="flex items-end justify-end gap-2">
            {can('products', 'delete') && <Btn variant="ghost" className="text-muted hover:text-bad" onClick={async () => {
              if (!(await confirmDialog({ title: `Remove ${col.name}?`, message: 'The collection is hidden from lists and pickers. Its designs and past sales stay.', confirmLabel: 'Remove collection', danger: true }))) return;
              await saveCol({ active: false }, 'removed'); toast(`${col.name} removed`); router.push('/products');
            }}>Remove collection</Btn>}
          </div>
        </div>
      </section>

      <Card title={<span className="flex items-center gap-2">Designs <span className="text-muted font-normal text-xs">{shown.length}</span></span>}
        actions={<div className="flex items-center gap-2">
          <label className="text-xs flex items-center gap-1.5"><input type="checkbox" checked={showRemoved} onChange={(e) => setShowRemoved(e.target.checked)} />Removed</label>
          {can('products', 'create') && <><Btn className="h-7 text-xs" onClick={() => setPaste(true)}>Paste many</Btn><Btn className="h-7 text-xs" variant="primary" onClick={async () => {
            await db.insert('products', { brand: col.brand, collection_id: col.id, sku: '', name: 'New design', unit: col.unit || '', price: col.price ?? 0, price_own: col.price == null, colours: [], active: true, updated_at: new Date().toISOString() });
            reload();
          }}>+ Design</Btn></>}
        </div>} bodyClass="p-0">
        {shown.length ? <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Code</th><th>Design</th><th>Colours</th><th>Use</th><th>Width</th><th>Composition</th><th className="num">Price</th><th className="num">Sales 12 m</th><th /></tr></thead>
          <tbody>{shown.map((d) => <DesignRow key={d.id} d={d} col={col} sold={byDesign.get(d.id)?.amount || 0} canEdit={canEdit} canDelete={can('products', 'delete')} onChanged={reload} />)}</tbody>
        </table></div> : <Empty icon="box" action={can('products', 'create') ? <Btn variant="primary" onClick={() => setPaste(true)}>Paste a list of designs</Btn> : null}>No designs in this collection yet.</Empty>}
        <p className="text-xs text-muted px-5 py-3 border-t border-line/70">Leave a design’s price empty to use the collection price. Colours: separate with commas, a colour code can go in brackets, e.g. “Charcoal (01), Taupe (02)”. Click any cell to change it.</p>
      </Card>

      {can('samples') && <CollectionSamples collection={col} designs={designs} customers={customers} sales={sales} />}

      {paste && <PasteDesigns col={col} onClose={() => setPaste(false)} onDone={() => { setPaste(false); reload(); }} />}
    </div>
  );
}

/** The collection price: designs without their own price follow it. */
function PriceBox({ col, designs, disabled, onDone }: { col: Collection; designs: Product[]; disabled?: boolean; onDone: () => void }) {
  const { audit } = useApp();
  const [v, setV] = useState(col.price == null ? '' : String(col.price));
  const changed = (v === '' ? null : +v) !== (col.price ?? null);
  const followers = designs.filter((d) => d.price_own === false).length;
  return (
    <div className="flex gap-2 items-center">
      <Input type="number" step="0.01" disabled={disabled} value={v} onChange={(e) => setV(e.target.value)} className="!w-28 text-right" aria-label="Collection price" />
      {changed && <Btn variant="primary" onClick={async () => {
        const n = await setCollectionPrice(col, v === '' ? null : +v, designs);
        await audit('edit', 'collection', col.id, `${col.name}: price ${col.price ?? '—'} → ${v || '—'}`);
        toast(n ? `Price saved · ${n} design${n === 1 ? '' : 's'} updated` : 'Price saved'); onDone();
      }}>Save</Btn>}
      {!changed && <span className="text-xs text-muted whitespace-nowrap">{followers} design{followers === 1 ? '' : 's'} follow it</span>}
    </div>
  );
}

function DesignRow({ d, col, sold, canEdit, canDelete, onChanged }: { d: Product; col: Collection; sold: number; canEdit: boolean; canDelete: boolean; onChanged: () => void }) {
  const { money, audit } = useApp();
  const [flash, setFlash] = useState(false);
  const save = async (patch: Partial<Product>, what: string) => {
    await db.update('products', d.id, { ...patch, updated_at: new Date().toISOString() });
    if (patch.price !== undefined && patch.price !== d.price) await db.insert('price_history', { product_id: d.id, sku: d.sku, old_price: d.price, new_price: patch.price, changed_at: new Date().toISOString() }).catch(() => {});
    await audit('edit', 'product', d.id, `${d.name}: ${what}`);
    setFlash(true); setTimeout(() => setFlash(false), 900);
  };
  const follows = d.price_own === false;
  const box = 'w-full bg-transparent outline-none border-b border-transparent focus:border-fg';
  return (
    <tr className={cls(flash && 'cell-saved', d.active === false && 'opacity-50')}>
      <td className="w-24 font-mono text-xs">{canEdit ? <input className={box} defaultValue={d.sku} placeholder="—" onBlur={(e) => { if (e.target.value !== d.sku) save({ sku: e.target.value.trim() }, 'code'); }} aria-label="Code" /> : d.sku}</td>
      <td className="min-w-[160px]">{canEdit ? <input className={cls(box, 'font-medium')} defaultValue={d.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== d.name) save({ name: v }, 'name'); }} aria-label="Design name" /> : d.name}</td>
      <td className="min-w-[220px]">{canEdit ? <input className={cls(box, 'text-xs')} defaultValue={coloursText(d.colours)} placeholder="Add colours…" onBlur={(e) => { if (e.target.value !== coloursText(d.colours)) save({ colours: parseColours(e.target.value, d.colours) }, 'colours'); }} aria-label="Colours" />
        : <span className="text-xs">{coloursText(d.colours)}</span>}
        {(d.colours?.length || 0) > 0 && (d.colours!.some((c) => c.image)
          ? <ColourTiles colours={d.colours!} />
          : <div className="flex flex-wrap gap-1 mt-1">{d.colours!.slice(0, 8).map((c) => <span key={c.name + c.code} className="text-[10.5px] rounded-full bg-soft px-2 py-0.5">{c.name}</span>)}{d.colours!.length > 8 && <span className="text-[10.5px] text-muted">+{d.colours!.length - 8}</span>}</div>)}</td>
      <td className="w-36">{canEdit ? <select className={cls('bg-transparent outline-none bare-field text-sm w-full', !d.use && 'text-muted')} title={d.use ? 'Own use' : 'Same as the collection'} value={d.use || ''} onChange={(e) => save({ use: e.target.value || null }, 'use')} aria-label="Use">
        <option value="">{col.use || '—'}</option>{USES.map((u) => <option key={u}>{u}</option>)}</select> : (d.use || col.use)}</td>
      <td className="w-24 text-sm">{canEdit ? <span className="flex items-center gap-1"><input type="number" className={cls(box, 'min-w-[3.5rem] text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none')} defaultValue={d.width_cm ?? ''} placeholder="—" aria-label="Width in cm"
        onBlur={(e) => { const v = e.target.value === '' ? null : +e.target.value; if (v !== (d.width_cm ?? null)) save({ width_cm: v }, `width ${v ?? '—'}`); }} /><span className="text-xs text-muted">cm</span></span> : d.width_cm ? `${d.width_cm} cm` : '—'}</td>
      <td className="min-w-[180px] text-xs">{canEdit ? <input className={cls(box, 'text-xs')} defaultValue={d.composition || ''} title={d.composition || ''} placeholder="e.g. 100% Polyester" aria-label="Composition"
        onBlur={(e) => { const v = e.target.value.trim(); if (v !== (d.composition || '')) save({ composition: v || null }, 'composition'); }} /> : d.composition || '—'}</td>
      <td className="num w-36">{canEdit ? <span className="flex items-center gap-1.5 justify-end">
        {follows ? <span className="text-[10.5px] text-muted">collection</span> : col.price != null && d.price !== col.price ? <span className="text-[10.5px] text-warn">own</span> : null}
        <input type="number" step="0.01" className={cls(box, 'w-20 text-right', follows && 'text-muted')} defaultValue={follows ? '' : d.price} key={`${d.price}-${follows}`} placeholder={col.price != null ? String(col.price) : '0'} aria-label="Price"
          onBlur={(e) => { const v = e.target.value; if (v === '' && !follows) save({ price: col.price ?? d.price, price_own: false }, 'price → collection price'); else if (v !== '' && (+v !== d.price || follows)) save({ price: +v, price_own: true }, `price ${v}`); }} />
      </span> : money(d.price)}</td>
      <td className="num text-muted">{sold ? money(sold) : '—'}</td>
      <td className="text-right w-16">{canDelete && (d.active === false
        ? <button className="text-xs underline text-muted" onClick={async () => { await save({ active: true }, 'restored'); onChanged(); }}>Restore</button>
        : <button className="text-xs text-muted hover:text-bad" onClick={async () => { await save({ active: false }, 'removed'); onChanged(); toast(`${d.name} removed`); }}>Remove</button>)}</td>
    </tr>
  );
}

/** Add many designs at once: one per line, "Design | colours | price" (price optional). */
function PasteDesigns({ col, onClose, onDone }: { col: Collection; onClose: () => void; onDone: () => void }) {
  const { audit } = useApp();
  const [text, setText] = useState('');
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, colours, price, code] = l.split(/\t|\|/).map((x) => (x || '').trim());
    const p = price ? parseFloat(price.replace(/[$,]/g, '')) : NaN;
    return { name, colours: parseColours(colours || ''), price: isNaN(p) ? null : p, code: code || '' };
  }).filter((x) => x.name);
  async function save() {
    const now = new Date().toISOString();
    const rows = lines.map((l) => ({ brand: col.brand, collection_id: col.id, sku: l.code, name: l.name, colours: l.colours, unit: col.unit || '', price: l.price ?? col.price ?? 0, price_own: l.price != null && l.price !== col.price, active: true, updated_at: now }));
    await db.insert('products', rows);
    await audit('create', 'product', undefined, `${rows.length} designs in ${col.name}`);
    toast(`${rows.length} designs added`); onDone();
  }
  return (
    <Modal open onClose={onClose} wide title={`Add designs to ${col.name}`} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={!lines.length} onClick={save}>Add {lines.length || ''} designs</Btn></>}>
      <p className="text-sm text-muted mb-2">One design per line: <b>Design name | colours | price | code</b>. Only the name is needed. You can also copy rows straight from Excel (columns in that order).</p>
      <Textarea rows={8} className="w-full font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Bouclé Chunky | Charcoal (01), Taupe (02), Olive (03)\nBouclé Fine | Ivory, Sand | 14.50 | BF-100'} />
      {lines.length > 0 && <div className="mt-3 max-h-56 overflow-y-auto"><table className="tbl"><thead><tr><th>Design</th><th>Colours</th><th className="num">Price</th><th>Code</th></tr></thead>
        <tbody>{lines.slice(0, 200).map((l, i) => <tr key={i}><td>{l.name}</td><td className="text-xs">{coloursText(l.colours) || '—'}</td><td className="num">{l.price != null ? '$' + l.price.toFixed(2) : <span className="text-muted">collection</span>}</td><td className="font-mono text-xs">{l.code}</td></tr>)}</tbody></table></div>}
    </Modal>
  );
}
