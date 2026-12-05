'use client';
import { useState } from 'react';
import { useApp } from '@/lib/store';
import { db } from '@/lib/db';
import { USES } from '@/lib/catalog';
import { Btn, Field, Input, Modal, Select } from './ui';
import { toast } from './Toast';
import type { Collection } from '@/lib/types';

export function NewCollection({ brands, onClose, onSaved, initial }: { brands: string[]; onClose: () => void; onSaved: (c: Collection) => void; initial?: Partial<Collection> }) {
  const { audit } = useApp();
  const [c, setC] = useState<Partial<Collection>>({ brand: brands[0] || '', name: '', use: '', price: null, unit: 'm', ...initial });
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!c.brand?.trim() || !c.name?.trim()) { toast('Enter the brand and the collection name.', 'bad'); return; }
    setBusy(true);
    try {
      const [saved] = await db.insert<Collection>('collections', { brand: c.brand.trim(), name: c.name.trim(), use: c.use || null, price: c.price === null || (c.price as any) === '' ? null : +c.price!, unit: c.unit || null, active: true });
      await audit('create', 'collection', saved.id, `${saved.brand} · ${saved.name}`);
      toast(`Collection ${saved.name} created`); onSaved(saved);
    } catch (e: any) { toast('Could not save: ' + (e?.message || e), 'bad'); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title="New collection" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={save}>Create collection</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Brand" className="col-span-2"><Input list="brand-list" value={c.brand || ''} onChange={(e) => setC({ ...c, brand: e.target.value })} /><datalist id="brand-list">{brands.map((b) => <option key={b} value={b} />)}</datalist></Field>
        <Field label="Collection name" className="col-span-2"><Input autoFocus value={c.name || ''} onChange={(e) => setC({ ...c, name: e.target.value })} placeholder="e.g. Bouclé 2026" /></Field>
        <Field label="Use"><Select className="w-full" value={c.use || ''} onChange={(e) => setC({ ...c, use: e.target.value })}><option value="">—</option>{USES.map((u) => <option key={u}>{u}</option>)}</Select></Field>
        <Field label="Unit"><Input value={c.unit || ''} onChange={(e) => setC({ ...c, unit: e.target.value })} placeholder="m, yard, roll" /></Field>
        <Field label="Collection price (USD)" className="col-span-2"><Input type="number" step="0.01" value={c.price ?? ''} onChange={(e) => setC({ ...c, price: e.target.value as any })} placeholder="Designs use this unless they have their own" /></Field>
      </div>
    </Modal>
  );
}

