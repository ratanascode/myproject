'use client';
import { useMemo, useState } from 'react';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { cls, today } from '@/lib/utils';
import { Btn, Field, Input, Modal, Select, Textarea } from './ui';
import { toast } from './Toast';
import { confirmDialog } from './Confirm';
import { KIND, setSampleStatus, useSamples } from './Samples';
import type { Collection, Sample, SampleKind, SampleStock } from '@/lib/types';

const norm = (s: string) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
const Kinds = ({ value, onChange }: { value: SampleKind; onChange: (k: SampleKind) => void }) => (
  <div className="inline-flex rounded-lg border border-line overflow-hidden w-fit">{(['book', 'hanger'] as SampleKind[]).map((k) => <button key={k} type="button" onClick={() => onChange(k)} className={cls('h-8 px-4 text-sm', value === k ? 'bg-brand text-brandfg' : 'hover:bg-panel')}>{KIND[k]}</button>)}</div>
);
const colOptions = (collections: Collection[]) => collections.slice().sort((a, b) => a.name.localeCompare(b.name) || a.brand.localeCompare(b.brand)).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.brand}{c.active === false ? ' (inactive)' : ''}</option>);

/** Edit one sample given: customer, collection, type, quantity, dates, status, note. */
export function EditSample({ sample, onClose }: { sample: Sample; onClose: () => void }) {
  const { audit, can } = useApp();
  const { customers, collections, products } = useData(['customers', 'collections', 'products']);
  const { stock } = useSamples();
  const [f, setF] = useState({ ...sample, note: sample.note || '', return_by: sample.return_by || '', product_id: sample.product_id || '' });
  const [busy, setBusy] = useState(false);
  const designs = products.filter((p) => p.collection_id === f.collection_id);
  async function save() {
    if (!f.customer_id || !f.collection_id) { toast('Choose the customer and the collection.', 'bad'); return; }
    setBusy(true);
    try {
      const st = stock.find((x) => x.kind === f.kind && x.collection_id === f.collection_id && (x.product_id || null) === (f.kind === 'hanger' ? f.product_id || null : null));
      await db.update('samples', sample.id, { customer_id: f.customer_id, collection_id: f.collection_id, kind: f.kind, product_id: f.kind === 'hanger' ? f.product_id || null : null, stock_id: st?.id || null,
        qty: Math.max(1, Number(f.qty) || 1), given_on: f.given_on, return_by: f.return_by || null, note: f.note, ...(f.status === sample.status ? { returned_on: f.status === 'returned' ? f.returned_on || null : null } : {}) });
      if (f.status !== sample.status) await setSampleStatus({ ...sample, ...f, qty: Math.max(1, Number(f.qty) || 1), stock_id: st?.id || null } as Sample, f.status, stock, audit);
      await audit('edit', 'sample', sample.id, `${KIND[f.kind]} ${collections.find((c) => c.id === f.collection_id)?.name}`);
      toast('Saved'); onClose();
    } catch (e: any) { toast('Could not save: ' + (e?.message || e), 'bad'); } finally { setBusy(false); }
  }
  async function del() {
    if (!(await confirmDialog({ title: 'Delete this sample record?', message: 'The record is removed. Stock is not changed.', confirmLabel: 'Delete', danger: true }))) return;
    try { await db.remove('samples', sample.id); await audit('delete', 'sample', sample.id, ''); toast('Deleted'); onClose(); } catch (e: any) { toast('Could not delete: ' + (e?.message || e), 'bad'); }
  }
  return (
    <Modal open onClose={onClose} title="Edit sample given"
      footer={<>{can('samples', 'delete') && <Btn variant="ghost" className="mr-auto text-bad" onClick={del}>Delete</Btn>}<Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={save}>Save</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Customer" className="col-span-2"><Select className="w-full" value={f.customer_id} onChange={(e) => setF({ ...f, customer_id: e.target.value })}>{customers.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Type" className="col-span-2"><Kinds value={f.kind} onChange={(kind) => setF({ ...f, kind })} /></Field>
        <Field label="Collection" className="col-span-2"><Select className="w-full" value={f.collection_id || ''} onChange={(e) => setF({ ...f, collection_id: e.target.value, product_id: '' })}>{colOptions(collections)}</Select></Field>
        {f.kind === 'hanger' && designs.length > 0 && <Field label="Hanger shows" className="col-span-2"><Select className="w-full" value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}><option value="">The whole collection</option>{designs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>}
        <Field label="Given on"><Input type="date" value={f.given_on} onChange={(e) => setF({ ...f, given_on: e.target.value })} /></Field>
        <Field label="Quantity"><Input type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: Math.max(1, +e.target.value || 1) })} /></Field>
        <Field label="Return by (optional)"><Input type="date" value={f.return_by} onChange={(e) => setF({ ...f, return_by: e.target.value })} /></Field>
        <Field label="Status"><Select className="w-full" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Sample['status'], returned_on: e.target.value === 'returned' ? f.returned_on || today() : null })}><option value="out">With customer</option><option value="returned">Returned</option><option value="lost">Lost</option></Select></Field>
        <Field label="Note" className="col-span-2"><Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
      <p className="text-xs text-muted mt-3">Changing the status to Returned puts it back in stock, as the Returned button does. Other changes don’t change stock.</p>
    </Modal>
  );
}

/** Edit a stock line: fix the collection's name, move it to the right collection, set the count and status. */
export function EditStock({ st, onClose }: { st: SampleStock; onClose: () => void }) {
  const { audit, can } = useApp();
  const { collections, products } = useData(['collections', 'products']);
  const { samples, stock } = useSamples();
  const col = collections.find((c) => c.id === st.collection_id);
  const [f, setF] = useState({ brand: col?.brand || '', name: col?.name || '', move: '', kind: st.kind, in_stock: st.in_stock, low_at: st.low_at, disc: st.discontinued == null ? 'auto' : st.discontinued ? 'yes' : 'no', notes: st.notes || '' });
  const [busy, setBusy] = useState(false);
  const canRename = can('products', 'edit');
  const mine = samples.filter((s) => s.collection_id === st.collection_id && s.kind === st.kind && (s.product_id || null) === (st.product_id || null));
  const others = useMemo(() => collections.filter((c) => c.id !== st.collection_id), [collections, st.collection_id]);
  // a collection with the typed name already exists: offer to move there instead of renaming
  const same = !f.move && col && (norm(f.name) !== norm(col.name) || norm(f.brand) !== norm(col.brand)) ? others.find((c) => norm(c.name) === norm(f.name) && (!f.brand || norm(c.brand) === norm(f.brand))) : undefined;
  const sameName = !f.move && col && norm(f.name) !== norm(col.name) ? others.filter((c) => norm(c.name) === norm(f.name)) : [];

  async function save() {
    setBusy(true);
    try {
      const disc = f.disc === 'auto' ? null : f.disc === 'yes';
      const target = f.move || same?.id || '';
      if (target) {
        // move this stock line and its samples into the right collection
        const ex = stock.find((x) => x.id !== st.id && x.collection_id === target && x.kind === f.kind && (x.product_id || null) === null);
        const keep = ex || st;
        if (ex) { await db.update('sample_stock', ex.id, { in_stock: ex.in_stock + Number(f.in_stock || 0), low_at: f.low_at, ...(disc !== null ? { discontinued: disc } : {}) }); }
        else await db.update('sample_stock', st.id, { collection_id: target, product_id: null, kind: f.kind, in_stock: Number(f.in_stock || 0), low_at: f.low_at, notes: f.notes, ...(st.discontinued !== disc ? { discontinued: disc } : {}) });
        for (const s of mine) await db.update('samples', s.id, { collection_id: target, kind: f.kind, product_id: null, stock_id: keep.id });
        if (ex) await db.remove('sample_stock', st.id);
        // the old collection, if nothing uses it any more (made by the samples import), is removed
        const old = st.collection_id;
        const used = products.some((p) => p.collection_id === old) || stock.some((x) => x.id !== st.id && x.collection_id === old) || samples.some((s) => s.collection_id === old && !mine.includes(s));
        if (old && !used && can('products', 'delete')) await db.remove('collections', old).catch(() => {});
        await audit('edit', 'sample_stock', keep.id, `moved ${col?.name} → ${collections.find((c) => c.id === target)?.name}`);
        toast(`Moved to ${collections.find((c) => c.id === target)?.name}${mine.length ? ` with ${mine.length} samples given` : ''}`);
      } else {
        if (col && canRename && (f.name.trim() !== col.name || f.brand.trim() !== col.brand)) {
          if (!f.name.trim() || !f.brand.trim()) { toast('Brand and collection name can’t be empty.', 'bad'); setBusy(false); return; }
          await db.update('collections', col.id, { name: f.name.trim(), brand: f.brand.trim(), updated_at: new Date().toISOString() });
          await audit('edit', 'collection', col.id, `${col.brand} · ${col.name} → ${f.brand.trim()} · ${f.name.trim()}`);
        }
        const patch: Partial<SampleStock> = { kind: f.kind, in_stock: Math.max(0, Number(f.in_stock) || 0), low_at: Math.max(0, Number(f.low_at) || 0), notes: f.notes };
        if ((st.discontinued ?? null) !== disc) patch.discontinued = disc;
        await db.update('sample_stock', st.id, patch);
        if (f.kind !== st.kind) for (const s of mine) await db.update('samples', s.id, { kind: f.kind });
        await audit('edit', 'sample_stock', st.id, `${f.name} ${KIND[f.kind]}`);
        toast('Saved');
      }
      onClose();
    } catch (e: any) {
      toast(/discontinued/.test(e?.message || '') ? 'Discontinued needs a small database update: run supabase/migrations/014_samples_discontinued.sql.' : 'Could not save: ' + (e?.message || e), 'bad', { life: 8000 });
    } finally { setBusy(false); }
  }
  async function del() {
    if (!(await confirmDialog({ title: `Delete ${col?.name} ${KIND[st.kind].toLowerCase()} from stock?`, message: `The stock line is removed. ${mine.length ? `The ${mine.length} samples given stay with the customers.` : ''}`, confirmLabel: 'Delete', danger: true }))) return;
    try { await db.remove('sample_stock', st.id); await audit('delete', 'sample_stock', st.id, col?.name || ''); toast('Deleted'); onClose(); } catch (e: any) { toast('Could not delete: ' + (e?.message || e), 'bad'); }
  }
  return (
    <Modal open onClose={onClose} title={`Edit ${col?.name || 'sample'} · ${KIND[st.kind].toLowerCase()}`}
      footer={<>{can('samples', 'delete') && <Btn variant="ghost" className="mr-auto text-bad" onClick={del}>Delete</Btn>}<Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={save}>{f.move || same ? 'Move' : 'Save'}</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Collection name" className="col-span-2 sm:col-span-1"><Input value={f.name} disabled={!canRename || !!f.move} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Brand" className="col-span-2 sm:col-span-1"><Input value={f.brand} disabled={!canRename || !!f.move} onChange={(e) => setF({ ...f, brand: e.target.value })} /></Field>
        <p className="col-span-2 -mt-1 text-xs text-muted">{canRename ? 'Renaming changes the collection everywhere, Products included.' : 'Renaming needs the Products “edit” permission.'}</p>
        {same && <p className="col-span-2 rounded-lg bg-soft px-3 py-2 text-sm">“{same.brand} · {same.name}” already exists. Saving moves this {KIND[st.kind].toLowerCase()}{mine.length ? ` and its ${mine.length} samples given` : ''} into it.</p>}
        {!same && sameName.length > 0 && <p className="col-span-2 rounded-lg bg-soft px-3 py-2 text-sm">A collection called “{sameName[0].name}” already exists under {sameName.map((c) => c.brand).join(', ')}. To join it, pick it below.</p>}
        <Field label="Or move to an existing collection (to fix a wrong name)" className="col-span-2"><Select className="w-full" value={f.move} onChange={(e) => setF({ ...f, move: e.target.value })}><option value="">— keep in this collection —</option>{colOptions(others)}</Select></Field>
        <Field label="Type" className="col-span-2"><Kinds value={f.kind} onChange={(kind) => setF({ ...f, kind })} /></Field>
        <Field label="In stock"><Input type="number" min={0} value={f.in_stock} onChange={(e) => setF({ ...f, in_stock: Math.max(0, +e.target.value || 0) })} /></Field>
        <Field label="Warn when only this many left"><Input type="number" min={0} value={f.low_at} onChange={(e) => setF({ ...f, low_at: Math.max(0, +e.target.value || 0) })} /></Field>
        <Field label="Status" className="col-span-2"><Select className="w-full" value={f.disc} onChange={(e) => setF({ ...f, disc: e.target.value })}><option value="auto">Automatic (discontinued when not on the price list)</option><option value="no">Current</option><option value="yes">Discontinued</option></Select></Field>
        <Field label="Notes" className="col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
      {(f.move || same) && <p className="text-xs text-muted mt-3">When moving, the stock count is added to the collection’s count if it already has this type{mine.length ? `, and the ${mine.length} samples given move with it` : ''}. The old collection is removed if nothing else uses it.</p>}
    </Modal>
  );
}
