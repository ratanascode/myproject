'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { outstandingByCustomer, useSamples } from '@/lib/samples';
import { Btn, Card, Empty } from '@/components/ui';
import { MoveList } from './MoveList';
import { RecordForm, type RecordDraft } from './RecordForm';
import { Thumb } from './parts';

/** The Samples tab on a customer's profile: books they still hold, and every delivery and return. */
export function CustomerSamples({ customerId }: { customerId: string }) {
  const { can } = useApp();
  const s = useSamples();
  const [draft, setDraft] = useState<RecordDraft | null>(null);
  const moves = useMemo(() => s.moves.filter((m) => m.customer_id === customerId), [s.moves, customerId]);
  const holding = useMemo(() => Array.from(outstandingByCustomer(moves).get(customerId)?.entries() || []).filter(([, n]) => n > 0), [moves, customerId]);
  const delivered = moves.filter((m) => m.kind === 'delivered').reduce((a, m) => a + Math.abs(m.qty), 0);
  const returned = moves.filter((m) => m.kind === 'returned').reduce((a, m) => a + Math.abs(m.qty), 0);
  const held = holding.reduce((a, [, n]) => a + n, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="grid grid-cols-3 gap-2 flex-1 min-w-[260px]">
          {[['Delivered', delivered], ['Returned', returned], ['Still holding', held]].map(([l, v]) => (
            <div key={l as string} className="surface p-3"><div className="text-xs text-muted">{l}</div><div className="text-xl font-semibold tabular-nums">{v}</div></div>
          ))}
        </div>
        {can('samples', 'create') && <div className="flex gap-2">
          <Btn onClick={() => setDraft({ kind: 'returned', customer_id: customerId })} className="h-10">Return</Btn>
          <Btn variant="primary" onClick={() => setDraft({ kind: 'delivered', customer_id: customerId })} className="h-10">Deliver samples</Btn>
        </div>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card title={`Books still with this customer (${held})`} bodyClass="px-4 py-2">
          {holding.length ? holding.map(([bid, n]) => { const b = s.allBooks.find((x) => x.id === bid); return (
            <div key={bid} className="flex items-center gap-3 py-2"><Thumb src={b?.photo} alt="" size={28} /><span className="flex-1 min-w-0 truncate text-sm">{b?.title || 'Unknown book'}</span><span className="font-semibold tabular-nums">{n}</span></div>); })
            : <p className="py-3 text-sm text-muted">Nothing outstanding.</p>}
        </Card>
        <Card title={`Sample records (${moves.length})`} actions={<Link href={`/samples/customers?c=${customerId}`} className="text-sm text-brand">Open in Samples</Link>} bodyClass="px-4 py-2">
          {s.loading ? <p className="py-3 text-sm text-muted">Loading…</p> : moves.length
            ? <MoveList moves={moves.slice(0, 200)} books={s.allBooks} customers={s.customers} onEdit={(m) => setDraft(m)} compact />
            : <Empty icon="box">No samples delivered to this customer yet.</Empty>}
        </Card>
      </div>
      <RecordForm open={!!draft} onClose={() => setDraft(null)} draft={draft} books={s.books} customers={s.customers} bal={s.bal} />
    </div>
  );
}
