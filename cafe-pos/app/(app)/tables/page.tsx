'use client';
import Link from 'next/link';
import Crud from '@/components/Crud';
import { Card, Pill } from '@/components/ui';
import { useApp } from '@/lib/store';
import type { Order } from '@/lib/types';

export default function Tables() {
  const { data, t, money } = useApp();
  const open = (data.orders as Order[]).filter((o) => (o.status === 'open' || o.status === 'new') && o.table_id);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {data.tables.map((tb: any) => {
          const o = open.find((x) => x.table_id === tb.id);
          return (
            <Link key={tb.id} href={o ? '/pos?order=' + o.id : '/pos?table=' + tb.id}>
              <Card className={'p-4 text-center hover:-translate-y-0.5 transition ' + (o ? 'bg-orange-50 border-orange-200' : '')}>
                <div className="text-2xl font-extrabold">{tb.name}</div>
                <div className="text-xs text-stone-500">{tb.seats || '–'} {t('Seats').toLowerCase()} · {tb.zone || ''}</div>
                <div className="mt-2">{o ? <Pill tone="orange">{money(o.total)}</Pill> : <Pill tone="green">Free</Pill>}</div>
              </Card>
            </Link>
          );
        })}
      </div>
      <Crud kind="tables" title="Tables" sort={(a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })}
        defaults={() => ({ name: 'T' + (data.tables.length + 1), seats: 4, zone: 'Inside' })}
        fields={[{ key: 'name', label: 'Name', required: true, half: true }, { key: 'seats', label: 'Seats', type: 'number', half: true }, { key: 'zone', label: 'Zone' }]}
        cols={[{ label: 'Name', render: (r) => <b>{r.name}</b> }, { label: 'Seats', render: (r) => r.seats }, { label: 'Zone', render: (r) => r.zone }]} />
    </div>
  );
}
