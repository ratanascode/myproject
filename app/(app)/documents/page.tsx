'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { DOC_INFO } from '@/lib/documents';
import { Badge, Btn, Denied, Empty, Input, PageHeader, Tabs } from '@/components/ui';
import { DataList } from '@/components/DataList';
import type { Doc } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';

export default function Documents() {
  const { t, can, money } = useApp();
  const { customers, orders } = useData(['customers', 'orders']);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [kind, setKind] = useState('all');
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  useEffect(() => { db.all<Doc>('documents', 15_000).then(setDocs).catch(() => setDocs([])); }, []);
  if (!can('orders')) return <Denied />;
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  const visible = new Set(customers.map((c) => c.id));
  const onum = new Map(orders.map((o) => [o.id, o.number]));
  const rows = (docs || [])
    .filter((d) => !d.customer_id || visible.has(d.customer_id))
    .filter((d) => (kind === 'all' || d.kind === kind) && (!q || `${d.number} ${cname.get(d.customer_id || '')} ${onum.get(d.order_id || '')}`.toLowerCase().includes(q.toLowerCase())))
    ;
  return (
    <div>
      <PageHeader title={t('documents')} subtitle="Invoices, delivery notes and receipts" actions={<Link href="/orders"><Btn>Go to orders</Btn></Link>} />
      <Tabs value={kind} onChange={setKind} tabs={[{ id: 'all', label: t('all') }, { id: 'invoice', label: 'Invoices' }, { id: 'delivery_note', label: 'Delivery notes' }, { id: 'receipt', label: 'Receipts' }]} />
      <Input placeholder={t('search') + '…'} value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs mb-3" />
      <DataList rows={rows} rowKey={(d) => d.id} loading={docs === null} href={(d) => `/documents/${d.id}`} initialSort={{ key: 'date', dir: -1 }}
        columns={[
          { key: 'number', label: 'No.', sort: (d) => d.number, render: (d) => <span className="font-medium">{d.number}</span> },
          { key: 'kind', label: 'Type', sort: (d) => d.kind, render: (d) => <Badge tone={DOC_INFO[d.kind].tone}>{DOC_INFO[d.kind].label}</Badge> },
          { key: 'date', label: t('date'), sort: (d) => d.date, render: (d) => <span className="whitespace-nowrap">{d.date}</span> },
          { key: 'customer', label: t('customer'), sort: (d) => cname.get(d.customer_id || '') || '', render: (d) => cname.get(d.customer_id || '') || '—' },
          { key: 'order', label: t('order'), render: (d) => d.order_id ? <Link className="underline text-xs" href={`/orders?highlight=${d.order_id}`}>{onum.get(d.order_id) || 'view'}</Link> : '' },
          { key: 'amount', label: t('amount'), num: true, sort: (d) => d.total, render: (d) => (d.kind === 'delivery_note' ? '—' : money(d.total, d.rate)) },
        ]}
        empty={<Empty icon="box" action={<Link href="/orders"><Btn variant="primary">Open orders</Btn></Link>}>
          {docs?.length ? 'No documents match.' : 'No documents yet. On the Orders page, click “Documents” on an order to make its invoice, delivery note or receipt.'}
        </Empty>} />
    </div>
  );
}
