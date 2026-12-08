'use client';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { db } from '@/lib/db';
import { Badge, Btn, Card, Crumbs, Denied, Empty, Field, Input, NotFound, PageSkeleton } from '@/components/ui';
import { GridEditor } from '@/components/GridEditor';
import { toast } from '@/components/Toast';
import { DOC_INFO } from '@/lib/documents';
import type { Layout } from '@/lib/types';

const TOKENS: [string, string][] = [
  ['{{number}}', 'Document number'], ['{{date}}', 'Date'], ['{{ref1}}', 'Valid until / Due date / Order No.'], ['{{ref2}}', 'Order No. / Delivery date'],
  ['{{customer.name}}', 'Customer name'], ['{{customer.company}}', 'Company'], ['{{customer.phone}}', 'Phone'], ['{{customer.address}}', 'Address'],
  ['{{sales_person}}', 'Sales person'], ['{{discount}}', 'Discount (USD)'], ['{{paid}}', 'Amount paid (invoices)'],
];

export default function LayoutEditor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can, audit, currentRate } = useApp();
  const [l, setL] = useState<Layout | null | undefined>(undefined);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { db.get<Layout>('layouts', id).then(setL); }, [id]);
  const canEdit = can('quotations', 'edit') || can('settings', 'edit');
  if (!canEdit) return <Denied />;
  if (l === undefined) return <PageSkeleton rows={12} />;
  if (!l) return <NotFound title="Layout not found" href="/settings?tab=layouts" back="Document layouts" />;
  async function save() {
    await db.update('layouts', l!.id, { name: l!.name, grid: l!.grid });
    await audit('edit', 'layout', l!.id, l!.name); setDirty(false); toast('Layout saved');
  }
  return (
    <div className="space-y-3">
      <Crumbs items={[{ label: 'Settings', href: '/settings?tab=layouts' }, { label: 'Layouts', href: '/settings?tab=layouts' }, { label: l.name }]} />
      <div className="no-print flex flex-wrap items-end gap-2">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold flex items-center gap-2">Edit layout <Badge>{DOC_INFO[l.kind].label}</Badge>{dirty && <span className="text-xs text-warn">unsaved</span>}</h1>
          <p className="text-sm text-muted">Words in {'{{double braces}}'} are filled in automatically on each new document.</p>
        </div>
        <Btn onClick={() => router.push('/settings?tab=layouts')}>Back</Btn>
        <Btn variant="primary" onClick={save}>Save layout</Btn>
      </div>
      <div className="no-print grid lg:grid-cols-[1fr_320px] gap-3 items-start">
        <Field label="Layout name"><Input value={l.name} onChange={(e) => { setL({ ...l, name: e.target.value }); setDirty(true); }} /></Field>
      </div>
      <Card title="Fill-in words you can type into any cell" className="no-print" bodyClass="p-4">
        <div className="flex flex-wrap gap-2 text-xs">{TOKENS.map(([k, v]) => <button key={k} className="btn-fx border border-line rounded-lg px-2 py-1 bg-bg" title="Copy" onClick={() => { navigator.clipboard?.writeText(k).then(() => toast(`Copied ${k}`)).catch(() => {}); }}><span className="font-mono">{k}</span> <span className="text-muted">{v}</span></button>)}</div>
      </Card>
      <GridEditor value={l.grid} rate={currentRate} onChange={(g) => { setL({ ...l, grid: g }); setDirty(true); }} />
    </div>
  );
}
