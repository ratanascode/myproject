'use client';
import { deleteWithUndo } from '@/lib/undo';
import { confirmDialog } from '@/components/Confirm';
import { toast } from '@/components/Toast';
import { celebrate } from '@/components/Celebrate';
import { colourLabel, coloursText, designLabel, lineCode } from '@/lib/catalog';
import { Swatch } from '@/components/Swatch';
import { ShareQuoteModal } from '@/components/ShareQuote';
import { Comments } from '@/components/Comments';
import { Viewers } from '@/components/Viewers';
import { Blocks } from '@/components/Rearrange';
import { CustomerMini } from '@/components/CustomerMini';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Btn, Crumbs, Denied, Field, Input, Modal, Select, Empty, NotFound, PageSkeleton, StatusPill } from '@/components/ui';
import { QUOTE_TONE } from '@/lib/status';
import { GridEditor, GridEditorHandle } from '@/components/GridEditor';
import { Grid, buildTemplate, fillItems, fromLayout, key, linesWithRetail, readItems, setLineDiscount } from '@/lib/grid';
import { acaciaLayout } from '@/lib/quoteDesigns';
import { DiscountPct } from '@/components/DiscountPct';
import { layoutValues, quoteNumber } from '@/lib/documents';
import { fillBillTo, missingDetails } from '@/lib/billTo';
import { SaveLayoutModal } from '@/components/LayoutModal';
import { CustomerForm } from '@/components/CustomerForm';
import { addDays, cls, fmtUSD, rateOn, today } from '@/lib/utils';
import { isExcelSale } from '@/components/SalesSources';
import { recordOrderSales } from '@/lib/orderSales';
import { nodesToPdf } from '@/lib/exporter';
import type { Collection, Colour, GroupPrice, Layout, Order, Product, Quotation, Sale } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';


export default function QuotationEditor() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const { t, can, me, settings, rates, money, audit } = useApp();
  const { customers, products, profiles, quotations, sales, orders, collections, loading, reload } = useData(['customers', 'products', 'profiles', 'quotations', 'sales', 'orders', 'collections']);
  const [editCust, setEditCust] = useState(false);
  const [q, setQ] = useState<Quotation | null>(null);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);
  const [convert, setConvert] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [groupPrices, setGroupPrices] = useState<GroupPrice[]>([]);
  const [layouts, setLayouts] = useState<Layout[] | null>(null);
  const [saveLayout, setSaveLayout] = useState(false);
  const editor = useRef<GridEditorHandle>(null);
  const pageEl = useRef<HTMLDivElement>(null);
  const isNew = id === 'new';

  useEffect(() => { db.list<GroupPrice>('group_prices').then(setGroupPrices); db.list<Layout>('layouts', { kind: 'quotation' }).then(setLayouts).catch(() => setLayouts([])); }, []);

  useEffect(() => {
    if (loading || q || layouts === null) return;
    if (!isNew) {
      db.get<Quotation>('quotations', id).then((x) => { if (x) { setQ(x); setGrid(x.grid); } });
      return;
    }
    const date = today();
    const number = quoteNumber(settings, quotations, date);
    const c = customers.find((x) => x.id === sp.get('customer'));
    const g = newGrid(layouts.find((l) => l.is_default) || null, { number, date, c });
    setQ({ id: '', number, customer_id: c?.id || null, date, valid_until: addDays(date, settings.quote.validity_days), status: 'draft', total: 0, rate: rateOn(rates, date), grid: g, created_by: me?.id, sales_person: c?.assigned_to || me?.id });
    setGrid(g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, id, layouts]);

  function newGrid(layout: Layout | null, o: { number: string; date: string; c?: any }) {
    const validUntil = addDays(o.date, settings.quote.validity_days);
    if (layout) { const g = fromLayout(layout.grid, layoutValues({ number: o.number, date: o.date, ref1: validUntil, customer: o.c, salesPerson: me?.name, validDays: settings.quote.validity_days })); return (o.c && fillBillTo(g, o.c)) || g; }
    return buildTemplate({
      company: settings.company, number: o.number, date: o.date, validUntil,
      customer: o.c ? { name: o.c.name, company: o.c.company, contact_person: o.c.contact_person, phone: o.c.phone, address: o.c.address } : undefined,
      salesPerson: me?.name, terms: settings.quote.terms, footer: settings.quote.footer, vatPct: settings.quote.vat_pct, itemRows: settings.quote.item_rows,
    });
  }

  const totals = useMemo(() => (grid && q ? readItems(grid, q.rate) : { items: [], total: 0 }), [grid, q?.rate]); // eslint-disable-line

  if (!can('quotations')) return <Denied />;
  if (!q || !grid) return loading ? <PageSkeleton rows={14} /> : <NotFound title="Quotation not found" href="/quotations" back="All quotations" />;
  const locked = q.status === 'converted';
  const canEdit = (isNew ? can('quotations', 'create') : can('quotations', 'edit')) && !locked;
  const customer = customers.find((c) => c.id === q.customer_id);

  const upd = (patch: Partial<Quotation>) => { setQ({ ...q, ...patch }); setDirty(true); };

  async function save(extra: Partial<Quotation> = {}) {
    setSaving(true);
    try {
      const row = { ...q!, ...extra, grid, total: totals.total, updated_at: new Date().toISOString() } as any;
      if (!row.id) {
        delete row.id;
        const [saved] = await db.insert<Quotation>('quotations', row);
        await audit('create', 'quotation', saved.id, saved.number);
        setQ(saved); setDirty(false);
        router.replace(`/quotations/${saved.id}`);
        return saved;
      }
      const saved = await db.update<Quotation>('quotations', row.id, row);
      await audit('edit', 'quotation', row.id, `${row.number}${extra.status ? ' → ' + extra.status : ''}`);
      if ((extra.status === 'accepted' || extra.status === 'converted') && q!.status !== extra.status)
        celebrate({ title: extra.status === 'converted' ? '🎉 Deal won!' : '🤝 Quotation accepted!', sub: `${row.number} · ${money(row.total, row.rate)}`, big: true });
      setQ(saved); setDirty(false);
      return saved;
    } finally { setSaving(false); }
  }

  function fillCustomer(cid: string) {
    const c = customers.find((x) => x.id === cid);
    upd({ customer_id: cid || null, sales_person: c?.assigned_to || q!.sales_person });
    if (!c || !grid) return;
    let g = fillBillTo(grid, c);
    // the discount this customer had on their last quotation
    const prev = quotations.filter((x) => x.customer_id === c.id && x.id !== q!.id && x.grid?.meta?.discountPct).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
    if (prev && !grid.meta.discountPct) { g = setLineDiscount(g || grid, prev.grid.meta.discountPct!); toast(`Discount ${prev.grid.meta.discountPct}%, as on ${c.name}’s last quotation (${prev.number})`, 'info'); setDirty(true); }
    if (g) setGrid(g);
    if (!fillBillTo(grid, c)) toast('Could not find a “Bill to” box on this page. Type the customer details into the page, or switch to the built-in layout.', 'info');
    const miss = missingDetails(c);
    if (miss.length) toast(`${c.name} has no ${miss.join(', ')} saved. Add them on the customer's page (Customers → ${c.name} → Edit) and they will fill in next time.`, 'info');
  }

  function addProduct(pid: string, colour?: Colour) {
    const p = products.find((x) => x.id === pid); if (!p) return;
    const gp = groupPrices.find((x) => x.product_id === p.id && x.group_name === customer?.group_name);
    editor.current?.insertItem({ sku: lineCode(p, colour), name: designLabel(p, colour), unit: p.unit || collections.find((c) => c.id === p.collection_id)?.unit || '', qty: 1, price: gp?.price ?? p.price });
    setDirty(true);
  }

  async function pdf() {
    if (!pageEl.current) return;
    await nodesToPdf([pageEl.current], `${q!.number}.pdf`, { w: 210, h: 297 });
    await audit('export', 'quotation', q!.id, `PDF ${q!.number}`);
  }

  async function del() {
    if (!q!.id) return;
    const row = { ...q!, grid };
    if (await deleteWithUndo({ table: 'quotations', rows: [row], label: q!.number, audit, onUndone: () => router.push(`/quotations/${row.id}`) })) router.push('/quotations');
  }

  async function applyLayout(lid: string) {
    if (dirty && !(await confirmDialog({ title: 'Switch layout?', message: 'The page design changes. Customer details and item lines are kept.', confirmLabel: 'Switch layout' }))) return;
    // the ready-made Acacia quote, or a saved layout, or the built-in page
    const layout = lid === 'acacia' ? { grid: acaciaLayout({ company: settings.company as any }) } as Layout : lid === 'builtin' ? null : (layouts || []).find((l) => l.id === lid) || null;
    // keep each line with its retail price, and the discount
    const items = linesWithRetail(grid!, q!.rate);
    let g = newGrid(layout, { number: q!.number, date: q!.date, c: customer });
    g = fillItems(g, items);
    if (grid!.meta.discountPct !== undefined) g = { ...g, meta: { ...g.meta, discountPct: grid!.meta.discountPct } };
    setGrid(g); setDirty(true);
  }

  async function duplicate() {
    const nums = quotations.map((x) => parseInt(x.number.split('-').pop() || '0')).filter((n) => !isNaN(n));
    const number = quoteNumber(settings, quotations, today());
    const cells = { ...grid!.cells };
    Object.entries(cells).forEach(([k, c]) => { if (c.v === q!.number) cells[k] = { ...c, v: number }; });
    // a fresh draft: same customer, lines and layout; not the original's id, dates or customer acceptance
    const { id: _id, created_at: _c, updated_at: _u, accepted_at: _a, accepted_by: _b, ...rest } = q as any;
    const d = today();
    const [saved] = await db.insert<Quotation>('quotations', { ...rest, number, date: d, valid_until: addDays(d, settings.quote.validity_days), status: 'draft', rate: rateOn(rates, d), grid: { ...grid, cells }, created_by: me?.id });
    await audit('create', 'quotation', saved.id, `${number} (copy of ${q!.number})`);
    router.push(`/quotations/${saved.id}`);
  }

  return (
    <div>
      <Crumbs items={[{ label: t('quotations'), href: '/quotations' }, ...(customer ? [{ label: customer.name, href: `/customers/${customer.id}` }] : []), { label: q.number }]} />
      <div className="no-print flex flex-wrap items-end gap-2 mb-3">
        <div className="mr-auto vt-hero">
          <h1 className="text-xl font-semibold flex items-center gap-2">{q.number} <StatusPill status={q.status} tone={QUOTE_TONE[q.status]} />{dirty && <span className="text-xs text-warn">unsaved</span>}<Viewers /></h1>
          <p className="text-sm text-muted">{customer?.name || 'No customer'} · {t('total')}: {money(totals.total, q.rate, 'BOTH')}</p>
        </div>
        {canEdit && <Select className="max-w-[200px]" value="" aria-label="Apply a layout" onChange={(e) => { if (e.target.value) applyLayout(e.target.value); }}>
          <option value="">Layout…</option><option value="acacia">Acacia quote (ready-made)</option><option value="builtin">Built-in quotation</option>
          {(layouts || []).map((l) => <option key={l.id} value={l.id}>{l.name}{l.is_default ? ' (default)' : ''}</option>)}
        </Select>}
        {canEdit && <Btn onClick={() => setSaveLayout(true)}>Save as layout</Btn>}
        <Btn onClick={() => window.print()}>{t('print')}</Btn>
        {can('quotations', 'export') && <Btn onClick={pdf}>PDF</Btn>}
        {q.id && q.customer_id && !['rejected'].includes(q.status) && <Btn onClick={() => setSharing(true)} title="A private link where the customer can view and accept this quotation">✈ Send to customer</Btn>}
        {q.id && can('quotations', 'create') && <Btn onClick={duplicate}>Duplicate</Btn>}
        {q.id && can('quotations', 'delete') && !locked && <Btn variant="danger" onClick={del}>{t('delete')}</Btn>}
        {q.id && can('orders', 'create') && !locked && q.status !== 'rejected' && <Btn onClick={() => setConvert(true)}>Convert to order →</Btn>}
        {canEdit && <Btn variant="primary" onClick={() => save()} disabled={saving}>{saving ? '…' : t('save')}</Btn>}
      </div>
      {(q as any).accepted_at && <div className="no-print surface px-4 py-3 mb-3 flex flex-wrap items-center gap-3 text-sm border-ok/40">
        <span className="text-lg" aria-hidden="true">🤝</span><span className="flex-1 min-w-[200px]"><b>{(q as any).accepted_by || 'The customer'}</b> accepted this quotation online on {new Date((q as any).accepted_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.</span>
        {q.status === 'accepted' && can('orders', 'create') && <Btn variant="primary" onClick={() => setConvert(true)}>Convert to order →</Btn>}
      </div>}
      {locked && <p className="no-print text-sm text-muted mb-2">This quotation was converted to an order and is read-only. Use “Duplicate” to make a new version.</p>}

      <Blocks page="quotation" label="the quotation page" blocks={[
        { id: 'fields', label: 'Customer, status and dates', size: 'full', node: (
      <div className="no-print grid grid-cols-2 md:grid-cols-6 gap-2">
        <Field label={t('customer')} className="col-span-2">
          <span className="flex gap-2">
            <Select className="w-full" disabled={!canEdit} value={q.customer_id || ''} onChange={(e) => fillCustomer(e.target.value)}>
              <option value="">—</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            {canEdit && q.customer_id && can('customers', 'edit') && <Btn onClick={() => setEditCust(true)} title="Add or change this customer's contact person, phone and address">Edit details</Btn>}
          </span>
        </Field>
        <Field label={t('status')}><Select className="w-full" disabled={locked || !canEdit} value={q.status} onChange={(e) => upd({ status: e.target.value as any })}>{['draft', 'sent', 'accepted', 'rejected', ...(locked ? ['converted'] : [])].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        <Field label={t('date')}><Input type="date" disabled={!canEdit} value={q.date} onChange={(e) => upd({ date: e.target.value })} /></Field>
        <Field label="Valid until"><Input type="date" disabled={!canEdit} value={q.valid_until || ''} onChange={(e) => upd({ valid_until: e.target.value })} /></Field>
        <Field label={`${t('exchange_rate')} (KHR per USD)`}><Input type="number" disabled={!canEdit} value={q.rate} onChange={(e) => upd({ rate: +e.target.value })} /></Field>
        <Field label="Discount off retail price (every line)" className="col-span-2 md:col-span-6">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <DiscountPct value={grid?.meta.discountPct || 0} disabled={!canEdit || !grid} onChange={(v) => { if (!grid) return; setGrid(setLineDiscount(grid, v)); setDirty(true); }} />
            <span className="text-xs text-muted">{grid?.meta.discountPct ? `Unit price = retail price − ${grid.meta.discountPct}% · Amount = Qty × unit price` : 'Unit price = retail price. Pick a discount for wholesale customers.'}</span>
          </span>
        </Field>
      </div>
        ) },
        { id: 'document', label: 'Quotation', size: 'full', node: (
      <GridEditor ref={editor} value={grid} rate={q.rate} readOnly={!canEdit} pageRef={pageEl}
        onChange={(g) => { setGrid(g); setDirty(true); }}
        toolbarExtra={<button className="h-7 px-2 rounded text-xs bg-brand text-brandfg" onClick={() => setPicker(true)}>+ Product</button>} />
        ) },
        { id: 'customer', label: 'Customer', node: <div className="no-print"><CustomerMini c={customer} sales={sales} orders={orders} /></div> },
        ...(q.id ? [{ id: 'comments', label: 'Team comments', node: <div className="no-print"><Comments entity="quotation" id={q.id} profiles={profiles} /></div> }] : []),
      ]} />
      {sharing && q.id && <ShareQuoteModal q={q} customerName={customer?.contact_person || customer?.name} phone={customer?.phone} telegram={customer?.telegram} onClose={() => setSharing(false)} beforeShare={() => (dirty && canEdit ? save() : Promise.resolve())} />}
      {editCust && customer && <CustomerForm open initial={customer} profiles={profiles} groups={Array.from(new Set(customers.map((x) => x.group_name || '').filter(Boolean)))}
        onClose={() => setEditCust(false)}
        onSaved={(c) => { reload(); const g = fillBillTo(grid, c); if (g) { setGrid(g); setDirty(true); toast('Customer details updated on this quotation'); } }} />}
      {saveLayout && <SaveLayoutModal kind="quotation" grid={grid} values={layoutValues({ number: q.number, date: q.date, ref1: q.valid_until, customer, salesPerson: profiles.find((p) => p.id === q.sales_person)?.name || me?.name })}
        onClose={() => { setSaveLayout(false); db.list<Layout>('layouts', { kind: 'quotation' }).then(setLayouts); }} />}
      {picker && <ProductPicker products={products} collections={collections} onPick={(id, colour) => addProduct(id, colour)} onClose={() => { setPicker(false); editor.current?.focus(); }} groupName={customer?.group_name} groupPrices={groupPrices} />}
      {convert && <ConvertModal onClose={() => setConvert(false)} q={q} items={totals.items} total={totals.total} products={products}
        onDone={async (orderId) => { await save({ status: 'converted' }); router.push(`/orders?highlight=${orderId}`); }} />}
    </div>
  );
}

function ProductPicker({ products, collections, onPick, onClose, groupName, groupPrices }: { products: Product[]; collections: Collection[]; onPick: (id: string, colour?: Colour) => void; onClose: () => void; groupName?: string; groupPrices: GroupPrice[] }) {
  const [sLive, setS] = useState(''); const s = useDebounced(sLive);
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const cols = new Map(collections.map((c) => [c.id, c]));
  const terms = s.toLowerCase().split(/\s+/).filter(Boolean);
  const list = products.filter((p) => p.active !== false && (!terms.length || terms.every((t) => `${p.sku} ${p.name} ${p.brand} ${cols.get(p.collection_id || '')?.name || ''} ${coloursText(p.colours)}`.toLowerCase().includes(t)))).slice(0, 80);
  const pick = (p: Product, c?: Colour) => { onPick(p.id, c); setAdded((a) => [...a, p.id + (c?.name || '')]); toast(`Added ${designLabel(p, c)}`, 'ok', { life: 1800 }); };
  return (
    <Modal open onClose={onClose} title="Add designs" wide footer={<Btn variant="primary" onClick={onClose}>Done</Btn>}>
      <Input autoFocus placeholder="Search collection, design, colour or code…" value={sLive} onChange={(e) => { setS(e.target.value); setOpen(null); }} className="mb-3"
        onKeyDown={(e) => { if (e.key === 'Enter' && list[0]) { if (list[0].colours?.length) setOpen(list[0].id); else { pick(list[0]); setS(''); } } }} />
      <div className="overflow-x-auto"><table className="tbl">
        <thead><tr><th>Collection</th><th>Code</th><th>Design</th><th>Unit</th><th className="num">Price</th><th /></tr></thead>
        <tbody>{list.map((p) => {
          const gp = groupPrices.find((x) => x.product_id === p.id && x.group_name === groupName);
          const col = cols.get(p.collection_id || '');
          const n = added.filter((x) => x.startsWith(p.id)).length;
          return (
            <React.Fragment key={p.id}>
              <tr className="cursor-pointer" onClick={() => (p.colours?.length ? setOpen(open === p.id ? null : p.id) : pick(p))}>
                <td className="text-muted">{col ? col.name : p.brand}</td><td className="font-mono text-xs">{p.sku}</td>
                <td>{p.name}{(p.colours?.length || 0) > 0 && <span className="text-xs text-muted"> · {p.colours!.length} colours</span>}</td><td>{p.unit || col?.unit}</td>
                <td className="num">${(gp?.price ?? p.price).toFixed(2)}{gp && <span className="text-xs text-muted"> (group)</span>}</td>
                <td className="text-right text-xs whitespace-nowrap">{n ? `✓ ×${n}` : p.colours?.length ? 'Choose colour ▾' : 'Add'}</td>
              </tr>
              {open === p.id && <tr><td colSpan={6} className="bg-panel/60"><div className="flex flex-wrap gap-1.5 py-1">
                {p.colours!.map((c) => <button key={c.name + c.code} onClick={() => pick(p, c)} className={'btn-fx h-8 px-3 rounded-full border text-sm inline-flex items-center gap-1.5 ' + (c.image ? 'pl-1 ' : '') + (added.includes(p.id + c.name) ? 'bg-brand text-brandfg border-brand' : 'border-line bg-bg hover:border-fg')}><Swatch c={c} size={24} />{colourLabel(c)}{(() => { const k = added.filter((x) => x === p.id + c.name).length; return k ? <span className="text-xs font-medium"> ×{k}</span> : null; })()}</button>)}
                <button onClick={() => pick(p)} className="btn-fx h-8 px-3 rounded-full border border-dashed border-line text-sm text-muted">No colour</button>
              </div></td></tr>}
            </React.Fragment>);
        })}</tbody>
      </table></div>
    </Modal>
  );
}

function ConvertModal({ q, items, total, products, onClose, onDone }: { q: Quotation; items: any[]; total: number; products: any[]; onClose: () => void; onDone: (id: string) => void }) {
  const { settings, audit, me } = useApp();
  const [deliveryDue, setDeliveryDue] = useState(addDays(today(), settings.default_delivery_days || 5));
  const [paymentDue, setPaymentDue] = useState(addDays(today(), 30));
  const [paid, setPaid] = useState('0');
  const [recordSale, setRecordSale] = useState(true);
  // with the Excel link, the invoice arrives from Excel later: the sync then recognises this sale and keeps one copy
  const [fromExcel, setFromExcel] = useState(false);
  useEffect(() => { db.all<Sale>('sales', 60_000).then((ss) => { if (ss.some(isExcelSale)) setFromExcel(true); }).catch(() => {}); }, []);
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!q.customer_id) { toast('Select a customer first.', 'bad'); return; }
    setBusy(true);
    const orders = await db.list('orders');
    const nums = orders.map((o: any) => parseInt(o.number.split('-').pop() || '0')).filter((n: number) => !isNaN(n));
    const number = `${settings.quote.order_prefix}${today().slice(0, 4)}-${String(Math.max(500, ...nums) + 1).padStart(4, '0')}`;
    const its = items.map((it) => ({ ...it, brand: products.find((p) => p.sku === it.sku)?.brand || '' }));
    const [o] = await db.insert('orders', {
      number, quotation_id: q.id, customer_id: q.customer_id, date: today(), items: its, total, rate: q.rate,
      delivery_status: 'pending', delivery_due: deliveryDue, delivered_at: null, payment_due: paymentDue, paid_amount: +paid || 0, sales_person: q.sales_person || me?.id,
    });
    let skipped = 0, recorded = 0;
    if (recordSale) ({ skipped, recorded } = await recordOrderSales(o as Order, { by: me?.id }));
    await audit('create', 'order', o.id, `${number} from ${q.number}${recordSale ? `, ${recorded} sales line(s) recorded` : ''}`);
    if (recordSale) toast(skipped ? `Order ${number} created · ${recorded} sales line${recorded === 1 ? '' : 's'} recorded, ${skipped} already in your Excel sales` : `Order ${number} created · ${fmtUSD(total)} counted in sales`);
    onDone(o.id);
  }
  return (
    <Modal open onClose={onClose} title={`Convert ${q.number} to order`} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={go}>Create order</Btn></>}>
      <div className="space-y-3 text-sm">
        <p>{items.length} item line(s) · total ${total.toFixed(2)}</p>
        <Field label="Delivery due"><Input type="date" value={deliveryDue} onChange={(e) => setDeliveryDue(e.target.value)} /></Field>
        <Field label="Payment due"><Input type="date" value={paymentDue} onChange={(e) => setPaymentDue(e.target.value)} /></Field>
        <Field label="Deposit / paid now (USD)"><Input type="number" value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>
        <label className="flex items-center gap-2"><input type="checkbox" checked={recordSale} onChange={(e) => setRecordSale(e.target.checked)} />Record as sales (counts in dashboard & reports now)</label>
        {fromExcel && recordSale && <p className="text-xs text-muted">When this invoice reaches your Excel file, the CRM recognises it (same customer, design, quantity and total) and keeps one copy, so it never counts twice.</p>}
      </div>
    </Modal>
  );
}
