'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from '@/components/Toast';
import { DOC_INFO, createDoc } from '@/lib/documents';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Denied, Empty, Field, Input, Modal, PageHeader, Select, TableSkeleton } from '@/components/ui';
import { cls, daysBetween, download, toCSV, today } from '@/lib/utils';
import type { Doc, Order } from '@/lib/types';

export default function Page() { return <Suspense><Orders /></Suspense>; }

function Orders() {
  const { t, can, money, settings, audit, me } = useApp();
  const { orders, customers, quotations, reload, loading } = useData(['orders', 'customers', 'quotations']);
  const hl = useSearchParams().get('highlight');
  const [filter, setFilter] = useState('open');
  const [q, setQ] = useState('');
  const [pay, setPay] = useState<Order | null>(null);
  const [view, setView] = useState<Order | null>(null);
  const [docsFor, setDocsFor] = useState<Order | null>(null);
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
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  async function setStatus(o: Order, s: Order['delivery_status']) {
    await db.update('orders', o.id, { delivery_status: s, delivered_at: s === 'delivered' ? td : null });
    await audit('edit', 'order', o.id, `${o.number} delivery → ${s}`); reload();
  }

  return (
    <div>
      <PageHeader title={t('orders')} subtitle={`${rows.length} orders`}
        actions={can('orders', 'export') && <Btn onClick={async () => { download('orders.csv', toCSV(rows.map((o) => ({ number: o.number, date: o.date, customer: cname.get(o.customer_id), total: o.total, paid: o.paid_amount, balance: bal(o), delivery_status: o.delivery_status, delivery_due: o.delivery_due, payment_due: o.payment_due }))), 'text/csv'); await audit('export', 'orders', undefined, `${rows.length} rows`); }}>{t('export')} CSV</Btn>} />
      <div className="flex flex-wrap gap-2 mb-3">
        <Input placeholder={t('search') + '…'} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="open">Open deliveries</option><option value="late">Overdue deliveries</option><option value="unpaid">Unpaid</option><option value="all">All</option>
        </Select>
        <span className="text-xs text-muted self-center flex gap-2"><Badge tone="ok">{t('on_time')}</Badge><Badge tone="warn">{t('due_soon')} ≤{soon}d</Badge><Badge tone="bad">{t('overdue')}</Badge></span>
      </div>
      <div className="overflow-x-auto surface">
        <table className="tbl">
          <thead><tr><th>No.</th><th>{t('date')}</th><th>{t('customer')}</th><th>Quote</th><th className="num">{t('total')}</th><th className="num">{t('balance')}</th><th>Delivery</th><th>Payment</th><th /></tr></thead>
          <tbody>{rows.map((o) => (
            <tr key={o.id} className={cls(hl === o.id && 'bg-panel')}>
              <td><button className="font-medium hover:underline" onClick={() => setView(o)}>{o.number}</button></td>
              <td className="whitespace-nowrap">{o.date}</td>
              <td><Link className="hover:underline" href={`/customers/${o.customer_id}`}>{cname.get(o.customer_id)}</Link></td>
              <td>{o.quotation_id ? <Link className="underline text-xs" href={`/quotations/${o.quotation_id}`}>{quotations.find((x) => x.id === o.quotation_id)?.number || 'view'}</Link> : ''}</td>
              <td className="num">{money(o.total, o.rate)}</td>
              <td className="num">{bal(o) > 0.009 ? money(bal(o), o.rate) : '—'}</td>
              <td><span className="flex items-center gap-1.5 whitespace-nowrap"><Badge tone={delivTone(o) as any} pulse={delivTone(o) === 'bad'}>{delivText(o)}</Badge>
                {can('orders', 'edit') && <select className="text-xs bg-bg border border-line rounded h-6" value={o.delivery_status} onChange={(e) => setStatus(o, e.target.value as any)}>
                  <option value="pending">pending</option><option value="in_transit">in transit</option><option value="delivered">delivered</option><option value="cancelled">cancelled</option></select>}</span></td>
              <td><Badge tone={payTone(o) as any} pulse={payTone(o) === 'bad'}>{bal(o) <= 0.009 ? t('paid') : o.payment_due ? (o.payment_due < td ? `${t('overdue')} · ${o.payment_due}` : `due ${o.payment_due}`) : 'unpaid'}</Badge></td>
              <td className="text-right whitespace-nowrap"><span className="inline-flex gap-1.5">
                <Btn className="h-6 text-xs" onClick={() => setDocsFor(o)}>Documents</Btn>
                {can('orders', 'edit') && bal(o) > 0.009 && <Btn className="h-6 text-xs" onClick={() => setPay(o)}>+ Payment</Btn>}
              </span></td>
            </tr>))}</tbody>
        </table>
        {loading && <TableSkeleton />}
        {!loading && !rows.length && <Empty icon="box" action={filter !== 'all' && orders.length ? <Btn onClick={() => setFilter('all')}>Show all orders</Btn> : !orders.length ? <Link href="/quotations"><Btn>Go to quotations</Btn></Link> : null}>
          {orders.length ? 'Nothing here right now. All clear.' : 'No orders yet. Open a quotation and choose “Convert to order”.'}
        </Empty>}
      </div>

      {pay && <PaymentModal o={pay} onClose={() => setPay(null)} onSaved={reload} />}
      {docsFor && <DocsModal o={docsFor} onClose={() => setDocsFor(null)} />}
      {view && (
        <Modal open wide onClose={() => setView(null)} title={`${view.number} · ${cname.get(view.customer_id)}`}>
          <table className="tbl"><thead><tr><th>SKU</th><th>Item</th><th>{t('brand')}</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr></thead>
            <tbody>{view.items.map((it, i) => <tr key={i}><td className="font-mono text-xs">{it.sku}</td><td>{it.name}</td><td>{it.brand}</td><td className="num">{it.qty} {it.unit}</td><td className="num">{money(it.price, view.rate)}</td><td className="num">{money(it.amount, view.rate)}</td></tr>)}</tbody>
          </table>
          <p className="text-right mt-3 font-medium">{t('total')} (incl. tax/discount): {money(view.total, view.rate, 'BOTH')}</p>
          {can('orders', 'edit') && <div className="grid grid-cols-2 gap-3 mt-4">
            <Field label="Delivery due"><Input type="date" defaultValue={view.delivery_due || ''} onBlur={async (e) => { await db.update('orders', view.id, { delivery_due: e.target.value }); reload(); }} /></Field>
            <Field label="Payment due"><Input type="date" defaultValue={view.payment_due || ''} onBlur={async (e) => { await db.update('orders', view.id, { payment_due: e.target.value }); reload(); }} /></Field>
          </div>}
        </Modal>
      )}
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
      await audit('edit', 'order', o.id, `Payment ${a} on ${o.number}`);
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
        {docs === null ? <p className="text-muted">Loading…</p> : docs.length ? (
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
