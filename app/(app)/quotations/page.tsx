'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Badge, Btn, Denied, Empty, Input, PageHeader, Select, TableSkeleton } from '@/components/ui';
import { today } from '@/lib/utils';

const STATUS_TONE: Record<string, any> = { draft: 'gray', sent: 'warn', accepted: 'ok', rejected: 'bad', converted: 'solid' };

export default function Quotations() {
  const { t, can, money, me } = useApp();
  const { quotations, customers, profiles, loading } = useData(['quotations', 'customers', 'profiles']);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  if (!can('quotations')) return <Denied />;
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  const pname = new Map(profiles.map((p) => [p.id, p.name]));
  const rows = quotations
    .filter((x) => (me?.role === 'admin' || !me?.visibility?.only_assigned || x.sales_person === me?.id || x.created_by === me?.id))
    .filter((x) => (!status || x.status === status) && (!q || `${x.number} ${cname.get(x.customer_id || '')}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.number.localeCompare(a.number)));
  return (
    <div>
      <PageHeader title={t('quotations')} subtitle={`${rows.length} quotations`}
        actions={can('quotations', 'create') && <Link href="/quotations/new"><Btn variant="primary">+ {t('new')} {t('quotation')}</Btn></Link>} />
      <div className="flex flex-wrap gap-2 mb-3">
        <Input placeholder={t('search') + '…'} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('status')}: {t('all')}</option>{['draft', 'sent', 'accepted', 'rejected', 'converted'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      <div className="overflow-x-auto surface">
        <table className="tbl">
          <thead><tr><th>No.</th><th>{t('date')}</th><th>{t('customer')}</th><th>{t('sales_person')}</th><th>{t('status')}</th><th>Valid until</th><th className="num">{t('total')}</th></tr></thead>
          <tbody>{rows.map((x) => (
            <tr key={x.id}>
              <td><Link className="font-medium hover:underline" href={`/quotations/${x.id}`}>{x.number}</Link></td>
              <td className="whitespace-nowrap">{x.date}</td>
              <td>{cname.get(x.customer_id || '') || '—'}</td>
              <td>{pname.get(x.sales_person || '') || ''}</td>
              <td><Badge tone={STATUS_TONE[x.status]}>{x.status}</Badge>{x.valid_until && x.valid_until < today() && ['draft', 'sent'].includes(x.status) && <span className="ml-1"><Badge tone="bad">expired</Badge></span>}</td>
              <td className="whitespace-nowrap">{x.valid_until}</td>
              <td className="num">{money(x.total, x.rate)}</td>
            </tr>))}</tbody>
        </table>
        {loading && <TableSkeleton />}
        {!loading && !rows.length && <Empty icon={quotations.length ? 'search' : 'list'} action={!quotations.length && can('quotations', 'create') ? <Link href="/quotations/new"><Btn variant="primary">+ New quotation</Btn></Link> : null}>
          {quotations.length ? 'No quotations match your search.' : 'No quotations yet. Create one and it will appear here.'}
        </Empty>}
      </div>
    </div>
  );
}
