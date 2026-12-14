'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from '@/components/Toast';
import { celebrate } from '@/components/Celebrate';
import { DOC_INFO, createDoc } from '@/lib/documents';
import { recordOrderSales } from '@/lib/orderSales';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Denied, Empty, Field, Input, LinesSkeleton, Modal, PageHeader, Select } from '@/components/ui';
import { DataList, FilterChips, SavedViews } from '@/components/DataList';
import { Board, ViewToggle, useViewMode } from '@/components/Board';
import { Blocks } from '@/components/Rearrange';
import { OrdersSummary } from '@/components/ListSummaries';

const FILTER_LABEL: Record<string, string> = { open: 'Open deliveries', late: 'Overdue deliveries', unpaid: 'Unpaid', all: 'All' };
import { addDays, cls, daysBetween, download, toCSV, today } from '@/lib/utils';
import type { Doc, Order, Sale } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';

export default function Page() { return <Suspense><Orders /></Suspense>; }

function Orders() {
  const { t, can, money, settings, audit, me } = useApp();
  const { orders, customers, quotations, reload, loading } = useData(['orders', 'customers', 'quotations']);
  const sp = useSearchParams();
  const hl = sp.get('highlight');
  const [filter, setFilter] = useState(sp.get('filter') || (hl ? 'all' : 'open'));
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const [pay, setPay] = useState<Order | null>(null);
  const [view, setView] = useState<Order | null>(null);
  const [docsFor, setDocsFor] = useState<Order | null>(null);
  const [viewMode, setViewMode] = useViewMode('orders');
  if (!can('orders')) return <Denied />;
  const td = today(); const soon = settings.due_soon_days ?? 3;
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  const delivTone = (o: Order) => o.delivery_status === 'delivered' ? (o.delivered_at && o.delivery_due && o.delivered_at > o.delivery_due ? 'warn' : 'ok') : o.delivery_status === 'cancelled' ? 'gray'
    : !o.delivery_due ? 'gray' : o.delivery_due < td ? 'bad' : daysBetween(td, o.delivery_due) <= soon ? 'warn' : 'ok';
  const delivText = (o: Order) => o.delivery_status === 'delivered' ? `${t('done')} ${o.delivered_at || ''}` : o.delivery_status === 'cancelled' ? 'cancelled'
    : !o.delivery_due ? o.delivery_status : o.delivery_due < td ? `${t('overdue')} ${daysBetween(o.delivery_due, td)}d` : daysBetween(td, o.delivery_due) <= soon ? `${t('due_soon')} · ${o.delivery_due}` : `${t('on_time')} · ${o.delivery_due}`;
  const bal = (o: Order) => o.total - (o.paid_amount || 0);
  const payTone = (o: Order) => bal(o) <= 0.009 ? 'ok' : o.payment_due && o.payment_due < td ? 'bad' : o.payment_due && daysBetween(td, o.payment_due) <= soon ? 'warn' : 'gray';

  const mineOnly = me?.role !== 'admin' && me?.visibility?.only_assigned;
  const rows = orders
    .filter((o) => !mineOnly || o.sales_person === me?.id)
    .filter((o) => filter === 'all' || (filter === 'open' && !['delivered', 'cancelled'].includes(o.delivery_status)) || (filter === 'late' && delivTone(o) === 'bad') || (filter === 'unpaid' && bal(o) > 0.009 && o.delivery_status !== 'cancelled'))
    .filter((o) => !q || `${o.number} ${cname.get(o.customer_id)}`.toLowerCase().includes(q.toLowerCase()))


  async function exportCsv(list: Order[]) {
    download('orders.csv', toCSV(list.map((o) => ({ number: o.number, date: o.date, customer: cname.get(o.customer_id), total: o.total, paid: o.paid_amount, balance: bal(o), delivery_status: o.delivery_status, delivery_due: o.delivery_due, payment_due: o.payment_due }))), 'text/csv');
    await audit('export', 'orders', undefined, `${list.length} rows`);
  }
  async function setStatus(o: Order, s: Order['delivery_status']) {
    await db.update('orders', o.id, { delivery_status: s, delivered_at: s === 'delivered' ? td : null });
    await audit('edit', 'order', o.id, `${o.number} delivery → ${s}`); reload();
  }

  return (
    <div>
      <PageHeader title={t('orders')} subtitle={`${rows.length} orders`}
        actions={<><ViewToggle value={viewMode} onChange={(v) => { setViewMode(v); if (v === 'board' && filter === 'open') setFilter('all'); }} />{can('orders', 'export') && <Btn onClick={() => exportCsv(rows)}>{t('export')} CSV</Btn>}</>} />
      <Blocks page="orders" label="Orders" blocks={[
        { id: 'summary', label: 'To collect and deliver', size: 'full', node: <OrdersSummary orders={orders} onPick={(f) => { setFilter(f); setViewMode('list'); }} /> },
        { id: 'filters', label: 'Search and filters', size: 'full', node: (<div>
      <div className="flex flex-wrap gap-2 mb-3 items-center">
        <Input placeholder={t('search') + '…'} value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="open">Open deliveries</option><option value="late">Overdue deliveries</option><option value="unpaid">Unpaid</option><option value="all">All orders</option>
        </Select>
        <span className="text-xs text-muted flex gap-2"><Badge tone="ok">{t('on_time')}</Badge><Badge tone="warn">{t('due_soon')} ≤{soon}d</Badge><Badge tone="bad">{t('overdue')}</Badge></span>
        <div className="md:ml-auto"><SavedViews page="orders" state={{ filter, q }} apply={(v) => { setFilter(v.filter); setQ(v.q); }} /></div>
      </div>
      <FilterChips onClearAll={() => { setFilter('all'); setQ(''); }} chips={[
        ...(filter !== 'all' ? [{ label: FILTER_LABEL[filter], onRemove: () => setFilter('all') }] : []),
        ...(q ? [{ label: `“${q}”`, onRemove: () => setQ('') }] : []),
      ]} />
        </div>) },
        { id: 'list', label: 'Order list', size: 'full', node: (<div>
      {viewMode === 'board' ? <Board columns={[{ id: 'pending', label: 'To deliver' }, { id: 'in_transit', label: 'On the way' }, { id: 'delivered', label: 'Delivered' }]}
        items={rows.filter((o) => o.delivery_status !== 'cancelled' && (o.delivery_status !== 'delivered' || (o.delivered_at || o.date) >= addDays(td, -14)))}
        column={(o) => o.delivery_status} rowKey={(o) => o.id} onOpen={(o) => setView(o)} canMove={can('orders', 'edit')}
        total={(xs) => money(xs.reduce((a, o) => a + o.total, 0))}
        onMove={(o, to) => setStatus(o, to as any)}
        card={(o) => <>
          <div className="flex justify-between gap-2"><span className="font-medium">{o.number}</span><span className="tabular-nums">{money(o.total, o.rate)}</span></div>
          <div className="text-xs text-muted truncate">{cname.get(o.customer_id)}</div>
          <div className="mt-1.5 flex flex-wrap gap-1"><Badge tone={delivTone(o) as any} pulse={delivTone(o) === 'bad'}>{delivText(o)}</Badge>{bal(o) > 0.009 && <Badge tone={payTone(o) as any}>owes {money(bal(o), o.rate)}</Badge>}</div>
        </>} /> :
      <DataList rows={rows} rowKey={(o) => o.id} loading={loading} onRowClick={(o) => setView(o)} initialSort={{ key: 'date', dir: -1 }}
        rowClass={(o) => hl === o.id && 'bg-panel'}
        columns={[
          { key: 'number', label: 'No.', sort: (o) => o.number, render: (o) => <span className="font-medium whitespace-nowrap">{o.number}</span> },
          { key: 'date', label: t('date'), sort: (o) => o.date, render: (o) => <span className="whitespace-nowrap">{o.date}</span> },
          { key: 'customer', label: t('customer'), sort: (o) => cname.get(o.customer_id) || '', render: (o) => <Link className="hover:underline" href={`/customers/${o.customer_id}`}>{cname.get(o.customer_id)}</Link> },
          { key: 'quote', label: 'Quote', card: false, render: (o) => o.quotation_id ? <Link className="underline text-xs whitespace-nowrap" href={`/quotations/${o.quotation_id}`}>{quotations.find((x) => x.id === o.quotation_id)?.number || 'view'}</Link> : '' },
          { key: 'total', label: t('total'), num: true, sort: (o) => o.total, render: (o) => money(o.total, o.rate) },
          { key: 'balance', label: t('balance'), num: true, sort: (o) => bal(o), render: (o) => (bal(o) > 0.009 ? money(bal(o), o.rate) : '—') },
          { key: 'delivery', label: 'Delivery', sort: (o) => o.delivery_due || '', render: (o) => <span className="flex flex-wrap items-center gap-1.5"><Badge tone={delivTone(o) as any} pulse={delivTone(o) === 'bad'}>{delivText(o)}</Badge>
            {can('orders', 'edit') && <select aria-label="Delivery status" className="text-xs bg-bg border border-line rounded h-6" value={o.delivery_status} onChange={(e) => setStatus(o, e.target.value as any)}>
              <option value="pending">pending</option><option value="in_transit">in transit</option><option value="delivered">delivered</option><option value="cancelled">cancelled</option></select>}</span> },
          { key: 'payment', label: 'Payment', sort: (o) => o.payment_due || '', render: (o) => <Badge tone={payTone(o) as any} pulse={payTone(o) === 'bad'}>{bal(o) <= 0.009 ? t('paid') : o.payment_due ? (o.payment_due < td ? `${t('overdue')} · ${o.payment_due}` : `due ${o.payment_due}`) : 'unpaid'}</Badge> },
          { key: 'actions', label: '', card: false, className: 'text-right whitespace-nowrap', render: (o) => <span className="inline-flex gap-1.5">
            <Btn className="h-6 text-xs" onClick={() => setDocsFor(o)}>Documents</Btn>
            {can('orders', 'edit') && bal(o) > 0.009 && <Btn className="h-6 text-xs" onClick={() => setPay(o)}>+ Payment</Btn>}
          </span> },
        ]}
        cardFooter={(o) => <span className="flex gap-2"><Btn className="text-xs" onClick={() => setDocsFor(o)}>Documents</Btn>{can('orders', 'edit') && bal(o) > 0.009 && <Btn className="text-xs" onClick={() => setPay(o)}>+ Payment</Btn>}</span>}
        bulk={can('orders', 'edit') || can('orders', 'export') ? (selected, clear) => <>
          {can('orders', 'edit') && <Btn onClick={async () => { for (const o of selected) await db.update('orders', o.id, { delivery_status: 'in_transit', delivered_at: null }); await audit('edit', 'order', undefined, `${selected.length} orders → in transit`); toast(`${selected.length} orders marked in transit`); clear(); }}>Mark in transit</Btn>}
          {can('orders', 'edit') && <Btn variant="primary" onClick={async () => { for (const o of selected) await db.update('orders', o.id, { delivery_status: 'delivered', delivered_at: td }); await audit('edit', 'order', undefined, `${selected.length} orders → delivered`); toast(`${selected.length} orders marked delivered`); clear(); }}>Mark delivered</Btn>}
          {can('orders', 'export') && <Btn onClick={() => exportCsv(selected)}>Export selected</Btn>}
        </> : undefined}
        empty={<Empty icon="box" action={filter !== 'all' && orders.length ? <Btn variant="primary" onClick={() => setFilter('all')}>Show all orders</Btn> : !orders.length ? <Link href="/quotations"><Btn variant="primary">Go to quotations</Btn></Link> : null}>
          {orders.length ? 'Nothing here right now. All clear.' : 'No orders yet. Open a quotation and choose “Convert to order”.'}
        </Empty>} />}
      {viewMode === 'board' && <p className="text-xs text-muted mt-2">Delivered orders from the last 14 days are shown. Drag a card to change its delivery status.</p>}
        </div>) },
      ]} />
      {pay && <PaymentModal o={pay} onClose={() => setPay(null)} onSaved={reload} />}
      {docsFor && <DocsModal o={docsFor} onClose={() => setDocsFor(null)} />}
      {view && (
        <Modal open wide onClose={() => setView(null)} title={`${view.number} · ${cname.get(view.customer_id)}`}>
          <table className="tbl"><thead><tr><th>SKU</th><th>Item</th><th>{t('brand')}</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr></thead>
            <tbody>{view.items.map((it, i) => <tr key={i}><td className="font-mono text-xs">{it.sku}</td><td>{it.name}</td><td>{it.brand}</td><td className="num">{it.qty} {it.unit}</td><td className="num">{money(it.price, view.rate)}</td><td className="num">{money(it.amount, view.rate)}</td></tr>)}</tbody>
          </table>
          <p className="text-right mt-3 font-medium">{t('total')} (incl. tax/discount): {money(view.total, view.rate, 'BOTH')}</p>
          <OrderSalesNote o={view} />
          {can('orders', 'edit') && <div className="grid grid-cols-2 gap-3 mt-4">
            <Field label="Delivery due"><Input type="date" defaultValue={view.delivery_due || ''} onBlur={async (e) => { await db.update('orders', view.id, { delivery_due: e.target.value }); reload(); }} /></Field>
            <Field label="Payment due"><Input type="date" defaultValue={view.payment_due || ''} onBlur={async (e) => { await db.update('orders', view.id, { payment_due: e.target.value }); reload(); }} /></Field>
          </div>}
        </Modal>
      )}
    </div>
  );
}

/** Also list the payment in the monthly Collection report (needs database update 17; skipped quietly without it). */
async function addToCollection(o: Order, amount: number, method: string, note: string, by?: string) {
  try {
    await db.all('payments', 60_000); // fails when the table isn't there yet
    const c = await db.get<{ name: string }>('customers', o.customer_id).catch(() => null);
    await db.insert('payments', { date: today(), customer_id: o.customer_id, customer_name: c?.name || null, amount: +amount.toFixed(2), method, order_id: o.id, note: [`Order ${o.number}`, method, note].filter(Boolean).join(' · '), recorded_by: by || null });
  } catch {}
}

/** In the order window: whether the order counts in sales, and a button to count it when it doesn't. */
function OrderSalesNote({ o }: { o: Order }) {
  const { can, me, audit, money } = useApp();
  const [lines, setLines] = useState<Sale[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => db.all<Sale>('sales', 15_000).then((ss) => setLines(ss.filter((s) => s.order_id === o.id))).catch(() => setLines([]));
  useEffect(() => { load(); }, [o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (lines === null) return null;
  if (lines.length) {
    const fromExcel = lines.filter((s) => s.import_id?.startsWith('live:')).length;
    return <p className="mt-3 text-sm text-muted">Counted in sales: {lines.length} line{lines.length === 1 ? '' : 's'}, {money(lines.reduce((a, s) => a + s.amount, 0), o.rate)}{fromExcel ? ` · ${fromExcel === lines.length ? 'matched with' : `${fromExcel} matched with`} your Excel invoice` : ' · waiting for the invoice in your Excel file'}.</p>;
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-panel/70 px-3 py-2 text-sm">
      <span className="flex-1 min-w-[200px]">Not counted in sales yet.</span>
      {can('orders', 'edit') && <Btn variant="primary" disabled={busy} onClick={async () => {
        setBusy(true);
        try {
          const r = await recordOrderSales(o, { date: o.date, by: me?.id });
          await audit('create', 'sales', o.id, `${o.number}: ${r.recorded} sales line(s) recorded`);
          toast(r.skipped ? `${r.recorded} line${r.recorded === 1 ? '' : 's'} recorded, ${r.skipped} already in your Excel sales` : r.recorded ? `${o.number} now counts in sales` : 'Already in your Excel sales: nothing to add');
          load();
        } catch (e: any) { toast('Could not record the sales: ' + (e?.message || e), 'bad'); } finally { setBusy(false); }
      }}>{busy ? 'Recording…' : 'Record as sales'}</Btn>}
      <span className="w-full text-xs text-muted">Lines already in your Excel sales are not added twice, and when the invoice arrives in Excel the CRM keeps one copy.</span>
    </div>
  );
}

function PaymentModal({ o, onClose, onSaved }: { o: Order; onClose: () => void; onSaved: () => void }) {
  const { me, audit, money } = useApp();
  const [amt, setAmt] = useState(String((o.total - o.paid_amount).toFixed(2)));
  const [note, setNote] = useState('');
  const [method, setMethod] = useState('Cash');
  const [receipt, setReceipt] = useState(true);
  const [busy, setBusy] = useState(false);
  const { settings, rates } = useApp();
  const router = useRouter();
  async function save() {
    const a = parseFloat(String(amt).replace(/[$,\s]/g, ''));
    if (!a || a < 0) { toast('Enter the amount received, e.g. 250.', 'bad'); return; }
    setBusy(true);
    try {
      await db.update('orders', o.id, { paid_amount: +(o.paid_amount + a).toFixed(2) });
      await db.insert('activities', { customer_id: o.customer_id, type: 'payment', text: `Payment for ${o.number} (${method})${note ? ' — ' + note : ''}`, amount: a, date: today(), by: me!.id, by_name: me!.name });
      await addToCollection(o, a, method, note, me?.id);
      await audit('edit', 'order', o.id, `Payment ${a} on ${o.number}`);
      if (o.paid_amount + a >= o.total - 0.009) celebrate({ title: '💵 Paid in full!', sub: `${o.number} · ${money(o.total, o.rate)}` });
      if (receipt) {
        const customer = await db.get('customers', o.customer_id);
        const d = await createDoc('receipt', o, { settings, rates, customer, userId: me?.id, receipt: { amount: a, method: method + (note ? ` · ${note}` : ''), paidBefore: o.paid_amount } });
        await audit('create', 'receipt', d.id, d.number);
        toast(`Payment saved · receipt ${d.number} created`);
        router.push(`/documents/${d.id}`);
      } else toast('Payment saved');
      onSaved(); onClose();
    } catch (e: any) { toast('Could not save payment: ' + (e.message || e), 'bad'); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={`Record payment · ${o.number}`} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={save}>Save payment</Btn></>}>
      <p className="text-sm text-muted mb-3">Balance: {money(o.total - o.paid_amount, o.rate, 'BOTH')}</p>
      <div className="space-y-3"><Field label="Amount (USD)"><Input type="number" value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
        <Field label="Method"><Select className="w-full" value={method} onChange={(e) => setMethod(e.target.value)}>{['Cash', 'ABA transfer', 'ACLEDA transfer', 'Wing', 'KHQR', 'Cheque', 'Other'].map((m) => <option key={m}>{m}</option>)}</Select></Field>
        <Field label="Note (reference…)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={receipt} onChange={(e) => setReceipt(e.target.checked)} />Make a printable receipt</label></div>
    </Modal>
  );
}

function DocsModal({ o, onClose }: { o: Order; onClose: () => void }) {
  const { can, settings, rates, me, audit, money } = useApp();
  const router = useRouter();
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { db.list<Doc>('documents', { order_id: o.id }).then(setDocs).catch((e) => { setDocs([]); toast('Could not load documents: ' + (e.message || e), 'bad'); }); }, [o.id]);
  async function make(kind: 'invoice' | 'delivery_note' | 'receipt') {
    setBusy(kind);
    try {
      const [customer, sp] = await Promise.all([db.get('customers', o.customer_id), o.sales_person ? db.get('profiles', o.sales_person) : null]);
      const d = await createDoc(kind, o, { settings, rates, customer, salesPerson: sp as any, userId: me?.id, receipt: kind === 'receipt' ? { amount: o.paid_amount, method: 'Cash', paidBefore: 0 } : undefined });
      await audit('create', kind, d.id, `${d.number} for ${o.number}`);
      toast(`${DOC_INFO[kind].label} ${d.number} created`);
      router.push(`/documents/${d.id}`);
    } catch (e: any) { toast('Could not create document: ' + (e.message || e), 'bad'); setBusy(''); }
  }
  return (
    <Modal open onClose={onClose} title={`Documents · ${o.number}`}>
      <div className="space-y-4 text-sm">
        {docs === null ? <LinesSkeleton lines={3} /> : docs.length ? (
          <ul className="divide-y divide-line">{docs.map((d) => (
            <li key={d.id} className="py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2"><Badge tone={DOC_INFO[d.kind].tone}>{DOC_INFO[d.kind].label}</Badge><Link className="underline" href={`/documents/${d.id}`}>{d.number}</Link></span>
              <span className="text-muted text-xs">{d.date}{d.kind !== 'delivery_note' && ` · ${money(d.total, d.rate)}`}</span>
            </li>))}</ul>
        ) : <p className="text-muted">No documents for this order yet.</p>}
        {can('orders', 'create') && <div className="flex flex-wrap gap-2 pt-1">
          <Btn variant="primary" disabled={!!busy} onClick={() => make('invoice')}>{busy === 'invoice' ? '…' : '+ Invoice'}</Btn>
          <Btn disabled={!!busy} onClick={() => make('delivery_note')}>{busy === 'delivery_note' ? '…' : '+ Delivery note'}</Btn>
          <Btn disabled={!!busy || !o.paid_amount} title={o.paid_amount ? '' : 'Record a payment first'} onClick={() => make('receipt')}>{busy === 'receipt' ? '…' : '+ Receipt for all paid'}</Btn>
        </div>}
        <p className="text-xs text-muted">Each document opens as an editable A4 page you can print or save as PDF. Receipts are also made automatically when you record a payment.</p>
      </div>
    </Modal>
  );
}
