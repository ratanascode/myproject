'use client';
import React, { useState } from 'react';
import { useApp } from '@/lib/store';
import { deleteWithUndo } from '@/lib/undo';
import { KIND_LABEL, KIND_TONE } from '@/lib/samples';
import { cls } from '@/lib/utils';
import type { SampleCustomer, SampleBook, SampleMove } from '@/lib/types';
import { Badge, Modal } from '@/components/ui';
import { Thumb } from './parts';

const fmtDate = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** One row per movement, with its photo. Tap to see the full record. */
export function MoveList({ moves, books, customers, onEdit, compact }: {
  moves: (SampleMove & { _pending?: boolean })[]; books: SampleBook[]; customers: SampleCustomer[]; onEdit?: (m: SampleMove) => void; compact?: boolean;
}) {
  const { can, audit } = useApp();
  const [view, setView] = useState<SampleMove | null>(null);
  const bmap = new Map(books.map((b) => [b.id, b]));
  const cmap = new Map(customers.map((c) => [c.id, c]));
  const vb = view ? bmap.get(view.book_id) : null;
  return (
    <>
      <ul className="flex flex-col divide-y divide-line/70">
        {moves.map((m) => {
          const b = bmap.get(m.book_id); const c = m.customer_id ? cmap.get(m.customer_id) : null;
          const sign = m.kind === 'delivered' ? '−' : m.kind === 'adjust' && m.qty < 0 ? '−' : '+';
          return (
            <li key={m.id}>
              <button type="button" onClick={() => setView(m)} className="w-full text-left flex items-center gap-3 py-2.5 hover:bg-panel/60 rounded-lg px-1">
                <Thumb src={m.photo || b?.photo} alt="" size={compact ? 34 : 40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{b?.title || 'Unknown book'}</span>
                  <span className="block truncate text-xs text-muted">{KIND_LABEL[m.kind]}{c ? ` · ${c.name}` : ''} · {fmtDate(m.date)}{!compact && m.by_name ? ` · ${m.by_name}` : ''}</span>
                </span>
                {m._pending && <Badge tone="warn">Not sent</Badge>}
                <span className={cls('shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums', m.kind === 'delivered' ? 'bg-warn/10 text-warn' : 'bg-soft text-fg')}>{sign}{Math.abs(m.qty)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Modal open={!!view} onClose={() => setView(null)} title={view ? `${KIND_LABEL[view.kind]} · ${vb?.title || ''}` : ''}
        footer={view && <>
          {can('samples', 'delete') && <button className="mr-auto text-sm text-bad" onClick={async () => { const v = view; setView(null); await deleteWithUndo({ table: 'sample_moves', rows: [v], label: 'Record', audit }); }}>Delete</button>}
          {onEdit && can('samples', 'edit') && <button className="btn-fx h-10 rounded-lg px-4 bg-brand text-brandfg text-sm" onClick={() => { const v = view; setView(null); onEdit(v); }}>Edit</button>}
        </>}>
        {view && (
          <div className="flex flex-col gap-3 text-sm">
            {(view.photo || vb?.photo) && <img src={view.photo || vb!.photo!} alt="Record photo" className="w-full max-h-[50vh] object-contain rounded-xl bg-panel" />}
            <dl className="grid grid-cols-[120px_1fr] gap-y-1.5">
              <dt className="text-muted">Type</dt><dd><Badge tone={KIND_TONE[view.kind]}>{KIND_LABEL[view.kind]}</Badge></dd>
              <dt className="text-muted">Book</dt><dd>{vb?.title}{vb?.code ? ` (${vb.code})` : ''}</dd>
              <dt className="text-muted">Quantity</dt><dd className="font-semibold">{view.qty}</dd>
              <dt className="text-muted">Customer</dt><dd>{view.customer_id ? cmap.get(view.customer_id)?.name || '—' : '—'}</dd>
              <dt className="text-muted">Date</dt><dd>{fmtDate(view.date)}</dd>
              <dt className="text-muted">Recorded by</dt><dd>{view.by_name || '—'}</dd>
              {view.received_by && <><dt className="text-muted">Received by</dt><dd>{view.received_by}</dd></>}
              {view.note && <><dt className="text-muted">Note</dt><dd>{view.note}</dd></>}
            </dl>
            {view.signature && <img src={view.signature} alt="Signature" className="h-24 rounded-lg border border-line bg-white object-contain" />}
          </div>
        )}
      </Modal>
    </>
  );
}
