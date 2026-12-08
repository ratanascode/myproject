'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { db, uid } from '@/lib/db';
import { useApp } from '@/lib/store';
import { planTidy, restoreBackup, runTidy } from '@/lib/priceList';
import type { Collection, Product } from '@/lib/types';
import { Btn, Modal } from './ui';
import { toast } from './Toast';

/** How many design copies and misplaced designs Tidy up would fix. */
export const tidyCount = (products: Product[], collections: Collection[]) => planTidy(products, collections).steps.length;

/**
 * Tidy up designs: merge copies of the same design, and put designs without a collection into the collection
 * that already has a design (or is named) the same. Undo puts everything back.
 */
export function TidyDesigns({ products, collections, onClose, onDone, onUploadPdf }: { products: Product[]; collections: Collection[]; onClose: () => void; onDone: () => void; onUploadPdf: () => void }) {
  const { me, audit } = useApp();
  const [busy, setBusy] = useState(false);
  const plan = useMemo(() => planTidy(products, collections), [products, collections]);
  const place = plan.steps.filter((s) => s.reason !== 'copies');
  const copies = plan.steps.filter((s) => s.reason === 'copies');
  const removed = plan.steps.reduce((a, s) => a + s.extras.length, 0);

  async function run() {
    setBusy(true);
    const backup: any[] = [], id = uid();
    try {
      const res = await runTidy(plan.steps, backup);
      await db.insert('imports', { id, filename: 'Tidy up designs', kind: 'products', uploaded_by: me!.id, uploaded_by_name: me!.name, row_count: plan.steps.length, created_ids: [], backup, created_at: new Date().toISOString() });
      await audit('edit', 'products', id, `Tidy up: ${res.placed} designs put into collections, ${res.removed} copies merged`);
      onDone(); onClose();
      toast(`${res.placed ? `${res.placed} designs put into their collection` : ''}${res.placed && res.removed ? ', ' : ''}${res.removed ? `${res.removed} copies merged` : ''}`, 'ok', {
        life: 12000,
        action: { label: 'Undo', onClick: async () => { await restoreBackup(backup); await db.update('imports', id, { undone: true }); await audit('undo_import', 'products', id, 'Tidy up designs'); onDone(); toast('Undone'); } },
      });
    } catch (e: any) {
      toast('Tidy up stopped: ' + (e?.message || e) + '. Undo what was done in Data Import → Import history.', 'bad', { life: 12000 });
      if (backup.length) await db.insert('imports', { id, filename: 'Tidy up designs (stopped)', kind: 'products', uploaded_by: me!.id, uploaded_by_name: me!.name, row_count: 0, created_ids: [], backup, created_at: new Date().toISOString() }).catch(() => {});
      onDone();
    } finally { setBusy(false); }
  }

  const ex = (list: typeof plan.steps, f: (s: typeof plan.steps[number]) => string) => (
    <ul className="mt-1.5 text-xs text-muted space-y-0.5">
      {list.slice(0, 6).map((s, i) => <li key={i} className="truncate">{f(s)}</li>)}
      {list.length > 6 && <li>…and {(list.length - 6).toLocaleString()} more</li>}
    </ul>
  );

  return (
    <Modal open onClose={onClose} title="Tidy up designs"
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy || !plan.steps.length} onClick={run}>{busy ? 'Tidying…' : 'Tidy up'}</Btn></>}>
      <div className="space-y-4 text-sm">
        {!plan.steps.length && <p>Nothing to tidy: no copies of the same design, and no designs that match a collection.</p>}
        {place.length > 0 && <div>
          <p><b>{place.length.toLocaleString()} designs</b> without a collection go into the collection that already has them{place.some((s) => s.extras.length > (s.reason === 'same design in a collection' ? 1 : 0)) ? ', and their copies are merged' : ''}.</p>
          {ex(place, (s) => `${s.keep.name} → ${s.into?.name}${s.reason === 'same design in a collection' ? ` (${s.extras.length} cop${s.extras.length === 1 ? 'y' : 'ies'} merged)` : ''}`)}
        </div>}
        {copies.length > 0 && <div>
          <p><b>{copies.length.toLocaleString()} designs</b> are on your list more than once (same brand and name). The copies are merged into one: colours, group prices and price history are kept.</p>
          {ex(copies, (s) => `${s.keep.name} · ${s.keep.brand} ×${s.extras.length + 1}`)}
        </div>}
        {removed > 0 && <p className="text-xs text-muted">{removed.toLocaleString()} copies will be removed in total. You can undo this right after, or later in Data Import → Import history.</p>}
        {plan.looseLeft > 0 && <div className="rounded-xl bg-soft px-3 py-2.5">
          <p><b>{plan.looseLeft.toLocaleString()} designs</b> still have no collection I can match. Upload your price list with its Collection column and they are moved into their collections (copies merged too):</p>
          <div className="flex flex-wrap gap-2 mt-2"><Btn onClick={() => { onClose(); onUploadPdf(); }}>Upload price list (PDF)</Btn><Link href="/import?kind=products"><Btn>Import Excel</Btn></Link></div>
        </div>}
      </div>
    </Modal>
  );
}
