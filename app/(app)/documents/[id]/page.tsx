'use client';
import { deleteWithUndo } from '@/lib/undo';
import { confirmDialog } from '@/components/Confirm';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Crumbs, Denied, Empty, Field, Input, Modal, NotFound, PageSkeleton, Select } from '@/components/ui';
import { GridEditor, GridEditorHandle } from '@/components/GridEditor';
import { SaveLayoutModal } from '@/components/LayoutModal';
import { toast } from '@/components/Toast';
import { Grid, computeAll, fillItems, fromLayout, readItems } from '@/lib/grid';
import { DOC_INFO, buildDocForOrder, fitToPage, layoutValues } from '@/lib/documents';
import { nodesToPdf } from '@/lib/exporter';
import type { Doc, Layout } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';

export default function DocumentEditor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can, money, audit, settings, rates } = useApp();
  const { customers, orders, products, profiles, loading } = useData(['customers', 'orders', 'products', 'profiles']);
  const [d, setD] = useState<Doc | null | undefined>(undefined);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);
  const [saveLayout, setSaveLayout] = useState(false);
  const [layouts, setLayouts] = useState<Layout[]>([]);
  const editor = useRef<GridEditorHandle>(null);
  const pageEl = useRef<HTMLDivElement>(null);

  useEffect(() => { db.get<Doc>('documents', id).then((x) => { setD(x); if (x) setGrid(x.grid); }); }, [id]);
  useEffect(() => { if (d) db.list<Layout>('layouts', { kind: d.kind }).then(setLayouts).catch(() => {}); }, [d?.kind]); // eslint-disable-line

  const total = useMemo(() => {
    if (!grid || !d) return 0;
    if (d.kind === 'receipt' && grid.meta.totalCell) { const [r, c] = grid.meta.totalCell.split(',').map(Number); return computeAll(grid, { RATE: d.rate }).get(r, c); }
    return readItems(grid, d.rate).total;
  }, [grid, d?.rate, d?.kind]); // eslint-disable-line

  if (!can('orders')) return <Denied />;
  if (d === undefined || loading) return <PageSkeleton rows={14} />;
  if (!d || !grid) return <NotFound title="Document not found" href="/documents" back="All documents" />;
  const info = DOC_INFO[d.kind];
  const canEdit = can('orders', 'edit');
  const customer = customers.find((c) => c.id === d.customer_id) || null;
  const order = orders.find((o) => o.id === d.order_id) || null;
  const salesPerson = profiles.find((p) => p.id === order?.sales_person) || null;
  const vals = layoutValues({
    number: d.number, date: d.date, customer, salesPerson: salesPerson?.name, paid: order?.paid_amount,
    ref1: d.kind === 'invoice' ? order?.payment_due || '' : order?.number || '',
    ref2: d.kind === 'invoice' ? order?.number || '' : order?.delivery_due || '',
  });

  async function save() {
    setSaving(true);
    try {
      const saved = await db.update<Doc>('documents', d!.id, { grid, total, date: d!.date, rate: d!.rate, amount: d!.kind === 'receipt' ? total : null, updated_at: new Date().toISOString() });
      await audit('edit', d!.kind, d!.id, d!.number);
      setD(saved); setDirty(false); toast(`${info.label} saved`);
    } catch (e: any) { toast('Could not save: ' + (e.message || e), 'bad'); } finally { setSaving(false); }
  }
  async function applyLayout(lid: string) {
    if (!order) return;
    if (dirty && !(await confirmDialog({ title: 'Replace this page?', message: 'The page is rebuilt with the chosen layout. Unsaved changes are lost.', confirmLabel: 'Replace', danger: true }))) return;
    const layout = lid === 'builtin' ? null : layouts.find((l) => l.id === lid) || null;
    let g: Grid;
    if (d!.kind === 'receipt' || !layout) g = await buildDocForOrder(d!.kind, order, { settings, rates, customer, salesPerson, number: d!.number, layout });
    else g = fitToPage(fillItems(fromLayout(layout.grid, vals), order.items.map((it) => ({ sku: it.sku, name: it.name, unit: it.unit, qty: it.qty, price: it.price }))));
    setGrid(g); setDirty(true);
  }
  async function del() {
    const row = { ...d!, grid };
    if (await deleteWithUndo({ table: 'documents', rows: [row], label: d!.number, audit, onUndone: () => router.push(`/documents/${row.id}`) })) router.push('/documents');
  }

  return (
    <div>
      <Crumbs items={[{ label: 'Documents', href: '/documents' }, ...(order ? [{ label: order.number, href: `/orders?highlight=${order.id}` }] : []), { label: d.number }]} />
      <div className="no-print flex flex-wrap items-end gap-2 mb-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-xl font-semibold flex items-center gap-2 flex-wrap">{d.number} <Badge tone={info.tone}>{info.label}</Badge>{dirty && <span className="text-xs text-warn">unsaved</span>}</h1>
          <p className="text-sm text-muted">{customer?.name || '—'}{order && <> · <Link className="underline" href={`/orders?highlight=${order.id}`}>{order.number}</Link></>} · {d.kind === 'delivery_note' ? 'quantities only' : money(total, d.rate, 'BOTH')}</p>
        </div>
        <Btn onClick={() => window.print()}>Print</Btn>
        <Btn onClick={async () => { if (pageEl.current) { await nodesToPdf([pageEl.current], `${d.number}.pdf`, { w: 210, h: 297 }); await audit('export', d.kind, d.id, `PDF ${d.number}`); } }}>PDF</Btn>
        {canEdit && d.kind !== 'receipt' && <Btn onClick={() => setSaveLayout(true)}>Save as layout</Btn>}
        {can('orders', 'delete') && <Btn variant="danger" onClick={del}>Delete</Btn>}
        {canEdit && <Btn variant="primary" onClick={save} disabled={saving}>{saving ? '…' : 'Save'}</Btn>}
      </div>
      <div className="no-print grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
        <Field label="Date"><Input type="date" disabled={!canEdit} value={d.date} onChange={(e) => { setD({ ...d, date: e.target.value }); setDirty(true); }} /></Field>
        <Field label="Exchange rate (KHR per USD)"><Input type="number" disabled={!canEdit} value={d.rate} onChange={(e) => { setD({ ...d, rate: +e.target.value }); setDirty(true); }} /></Field>
        {canEdit && order && d.kind !== 'receipt' && <Field label="Layout" className="col-span-2">
          <Select className="w-full" value="" onChange={(e) => e.target.value && applyLayout(e.target.value)}>
            <option value="">Apply a layout…</option><option value="builtin">Built-in {info.label.toLowerCase()}</option>
            {layouts.map((l) => <option key={l.id} value={l.id}>{l.name}{l.is_default ? ' (default)' : ''}</option>)}
          </Select>
        </Field>}
      </div>
      <GridEditor ref={editor} value={grid} rate={d.rate} readOnly={!canEdit} pageRef={pageEl}
        onChange={(g) => { setGrid(g); setDirty(true); }}
        toolbarExtra={d.kind !== 'receipt' ? <button className="h-7 px-2 rounded text-xs bg-brand text-brandfg" onClick={() => setPicker(true)}>+ Product</button> : undefined} />
      {picker && (
        <ProductPick products={products} onPick={(p) => { editor.current?.insertItem({ sku: p.sku, name: p.name, unit: p.unit || '', qty: 1, price: p.price }); setDirty(true); }} onClose={() => { setPicker(false); editor.current?.focus(); }} />
      )}
      {saveLayout && <SaveLayoutModal kind={d.kind} grid={grid} values={vals} onClose={() => { setSaveLayout(false); db.list<Layout>('layouts', { kind: d.kind }).then(setLayouts); }} />}
    </div>
  );
}

function ProductPick({ products, onPick, onClose }: { products: any[]; onPick: (p: any) => void; onClose: () => void }) {
  const [sLive, setS] = useState(''); const s = useDebounced(sLive);
  const list = products.filter((p) => p.active !== false && (!s || `${p.sku} ${p.name} ${p.brand}`.toLowerCase().includes(s.toLowerCase()))).slice(0, 60);
  return (
    <Modal open onClose={onClose} wide title="Add products" footer={<Btn variant="primary" onClick={onClose}>Done</Btn>}>
      <Input autoFocus placeholder="Search SKU, name or brand…" value={sLive} onChange={(e) => setS(e.target.value)} className="mb-3"
        onKeyDown={(e) => { if (e.key === 'Enter' && list[0]) { onPick(list[0]); setS(''); } }} />
      <table className="tbl"><thead><tr><th>Brand</th><th>SKU</th><th>Name</th><th className="num">Price</th></tr></thead>
        <tbody>{list.map((p) => <tr key={p.id} className="cursor-pointer" onClick={() => onPick(p)}><td className="text-muted">{p.brand}</td><td className="font-mono text-xs">{p.sku}</td><td>{p.name}</td><td className="num">${(+p.price).toFixed(2)}</td></tr>)}</tbody></table>
    </Modal>
  );
}
