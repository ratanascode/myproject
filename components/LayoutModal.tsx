'use client';
import { useState } from 'react';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { Grid, LayoutValues, toLayout } from '@/lib/grid';
import { DOC_INFO } from '@/lib/documents';
import type { DocKind, Layout } from '@/lib/types';
import { Btn, Field, Input, Modal } from './ui';
import { toast } from './Toast';

/** Save the current page design as a reusable layout. */
export function SaveLayoutModal({ kind, grid, values, onClose }: { kind: DocKind; grid: Grid; values: LayoutValues; onClose: () => void }) {
  const { me, audit } = useApp();
  const [name, setName] = useState('');
  const [def, setDef] = useState(true);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!name.trim()) { toast('Give the layout a name.', 'bad'); return; }
    setBusy(true);
    try {
      if (def) for (const l of await db.list<Layout>('layouts', { kind })) if (l.is_default) await db.update('layouts', l.id, { is_default: false });
      const [l] = await db.insert<Layout>('layouts', { name: name.trim(), kind, grid: toLayout(grid, values), is_default: def, created_by: me?.id });
      await audit('create', 'layout', l.id, `${DOC_INFO[kind].label}: ${l.name}`);
      toast(`Layout “${l.name}” saved`);
      onClose();
    } catch (e: any) { toast('Could not save layout: ' + (e.message || e), 'bad'); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={`Save ${DOC_INFO[kind].label.toLowerCase()} layout`}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={save}>Save layout</Btn></>}>
      <div className="space-y-3 text-sm">
        <p className="text-muted">Saves this page’s design: columns, fonts, borders, shading, terms and footer. The customer, number, date and item lines are left blank so each new document fills them in.</p>
        <Field label="Layout name"><Input autoFocus placeholder="e.g. Hotel projects, Curtain orders" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <label className="flex items-center gap-2"><input type="checkbox" checked={def} onChange={(e) => setDef(e.target.checked)} />Use for every new {DOC_INFO[kind].label.toLowerCase()}</label>
        <p className="text-xs text-muted">Manage layouts in Settings → Layouts.</p>
      </div>
    </Modal>
  );
}
