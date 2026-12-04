'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { DOC_INFO } from '@/lib/documents';
import { Badge, Btn, Denied, Empty, Input, PageHeader, Tabs, TableSkeleton } from '@/components/ui';
import type { Doc } from '@/lib/types';

export default function Documents() {
  const { t, can, money } = useApp();
  const { customers, orders } = useData(['customers', 'orders']);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  useEffect(() => { db.list<Doc>('documents').then(setDocs).catch(() => setDocs([])); }, []);
  if (!can('orders')) return <Denied />;
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  const visible = new Set(customers.map((c) => c.id));
  const onum = new Map(orders.map((o) => [o.id, o.number]));
  const rows = (docs || [])
    .filter((d) => !d.customer_id || visible.has(d.customer_id))
    .filter((d) => (kind === 'all' || d.kind === kind) && (!q || `${d.number} ${cname.get(d.customer_id || '')} ${onum.get(d.order_id || '')}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.number.localeCompare(a.number)));
  return (
    <div>
      <PageHeader title={t('documents')} subtitle="Invoices, delivery notes and receipts" actions={<Link href="/orders"><Btn>Go to orders</Btn></Link>} />
      <Tabs value={kind} onChange={setKind} tabs={[{ id: 'all', label: t('all') }, { id: 'invoice', label: 'Invoices' }, { id: 'delivery_note', label: 'Delivery notes' }, { id: 'receipt', label: 'Receipts' }]} />
      <Input placeholder={t('search') + '…'} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs mb-3" />
      <div className="overflow-x-auto surface">
        <table className="tbl">
          <thead><tr><th>No.</th><th>Type</th><th>{t('date')}</th><th>{t('customer')}</th><th>{t('order')}</th><th className="num">{t('amount')}</th></tr></thead>
          <tbody>{rows.map((d) => (
            <tr key={d.id}>
              <td><Link className="font-medium hover:underline" href={`/documents/${d.id}`}>{d.number}</Link></td>
              <td><Badge tone={DOC_INFO[d.kind].tone}>{DOC_INFO[d.kind].label}</Badge></td>
              <td className="whitespace-nowrap">{d.date}</td>
              <td>{cname.get(d.customer_id || '') || '—'}</td>
              <td>{d.order_id ? <Link className="underline text-xs" href={`/orders?highlight=${d.order_id}`}>{onum.get(d.order_id) || 'view'}</Link> : ''}</td>
              <td className="num">{d.kind === 'delivery_note' ? '—' : money(d.total, d.rate)}</td>
            </tr>))}</tbody>
        </table>
        {docs === null && <TableSkeleton />}
        {docs !== null && !rows.length && <Empty icon="box" action={<Link href="/orders"><Btn variant="primary">Open orders</Btn></Link>}>
          {docs.length ? 'No documents match.' : 'No documents yet. On the Orders page, click “Documents” on an order to make its invoice, delivery note or receipt.'}
        </Empty>}
      </div>
    </div>
  );
}
