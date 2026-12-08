'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Badge, Btn, Denied, Empty, Input, PageHeader, Select, StatusPill } from '@/components/ui';
import { QUOTE_TONE } from '@/lib/status';
import { DataList, FilterChips, SavedViews } from '@/components/DataList';
import { Board, ViewToggle, useViewMode } from '@/components/Board';
import { Blocks } from '@/components/Rearrange';
import { PipelineStrip } from '@/components/ListSummaries';
import { Avatar, Person } from '@/components/Avatar';
import { toast } from '@/components/Toast';
import { celebrate } from '@/components/Celebrate';
import { deleteWithUndo } from '@/lib/undo';
import { download, toCSV, today } from '@/lib/utils';
import type { Quotation } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';


export default function Quotations() {
  const { t, can, money, me, audit } = useApp();
  const { quotations, customers, profiles, loading } = useData(['quotations', 'customers', 'profiles']);
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const [status, setStatus] = useState('');
  const [person, setPerson] = useState('');
  const [view, setView] = useViewMode('quotations');
  if (!can('quotations')) return <Denied />;
  const cname = new Map(customers.map((c) => [c.id, c.name]));
  const pname = new Map(profiles.map((p) => [p.id, p.name]));
  const td = today();
  const rows = quotations
    .filter((x) => (me?.role === 'admin' || !me?.visibility?.only_assigned || x.sales_person === me?.id || x.created_by === me?.id))
    .filter((x) => (!status || (status === 'expired' ? x.valid_until && x.valid_until < td && ['draft', 'sent'].includes(x.status) : x.status === status))
      && (!person || x.sales_person === person)
      && (!q || `${x.number} ${cname.get(x.customer_id || '')}`.toLowerCase().includes(q.toLowerCase())));
  const exportCsv = async (list: Quotation[]) => {
    download('quotations.csv', toCSV(list.map((x) => ({ number: x.number, date: x.date, customer: cname.get(x.customer_id || ''), sales_person: pname.get(x.sales_person || ''), status: x.status, valid_until: x.valid_until, total: x.total }))), 'text/csv');
    await audit('export', 'quotations', undefined, `${list.length} rows`);
  };
  return (
    <div>
      <PageHeader title={t('quotations')} subtitle={`${rows.length} quotations`}
        actions={<>
          <ViewToggle value={view} onChange={setView} />
          {can('quotations', 'export') && <Btn onClick={() => exportCsv(rows)}>{t('export')} CSV</Btn>}
          {can('quotations', 'create') && <Link href="/import/pdf"><Btn title="Turn quotation PDFs you made by hand into records">⤒ From PDF</Btn></Link>}
          {can('quotations', 'create') && <Link href="/quotations/quick"><Btn>⚡ Quick quote</Btn></Link>}
          {can('quotations', 'create') && <Link href="/quotations/new"><Btn variant="primary">+ {t('new')} {t('quotation')}</Btn></Link>}
        </>} />
      <Blocks page="quotations" label="Quotations" blocks={[
        { id: 'pipeline', label: 'Pipeline', size: 'full', node: <PipelineStrip quotations={quotations} onPick={(st) => { setStatus(st); setView('list'); }} /> },
        { id: 'filters', label: 'Search and filters', size: 'full', node: (<div>
      <div className="flex flex-wrap gap-2 mb-3 items-center">
        <Input placeholder={t('search') + '…'} value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">{t('status')}: {t('all')}</option>{['draft', 'sent', 'accepted', 'rejected', 'converted', 'expired'].map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        {me?.role === 'admin' && <Select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Sales person"><option value="">{t('sales_person')}: {t('all')}</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}
        <div className="md:ml-auto"><SavedViews page="quotations" state={{ q, status, person }} apply={(v) => { setQ(v.q); setStatus(v.status); setPerson(v.person); }} /></div>
      </div>
      <FilterChips onClearAll={() => { setQ(''); setStatus(''); setPerson(''); }} chips={[
        ...(status ? [{ label: `Status: ${status}`, onRemove: () => setStatus('') }] : []),
        ...(person ? [{ label: pname.get(person) || 'Sales person', onRemove: () => setPerson('') }] : []),
        ...(q ? [{ label: `“${q}”`, onRemove: () => setQ('') }] : []),
      ]} />
        </div>) },
        { id: 'list', label: 'Quotation list', size: 'full', node: (<div>
      {view === 'board' ? <Board columns={[
          { id: 'draft', label: 'Draft' }, { id: 'sent', label: 'Sent' }, { id: 'accepted', label: 'Accepted', hint: 'Open it and click “Convert to order”' },
          { id: 'rejected', label: 'Lost' }, { id: 'converted', label: 'Won · ordered', locked: true },
        ]} items={rows.filter((x) => status !== 'expired' || true)} column={(x) => x.status} rowKey={(x) => x.id} href={(x) => `/quotations/${x.id}`}
        canMove={(x) => can('quotations', 'edit') && x.status !== 'converted'}
        total={(xs) => money(xs.reduce((a, x) => a + x.total, 0))}
        onMove={async (x, to) => { await db.update('quotations', x.id, { status: to, updated_at: new Date().toISOString() }); if (to === 'accepted') celebrate({ title: '🤝 Quotation accepted!', sub: `${x.number} · ${money(x.total, x.rate)}`, big: true }); await audit('edit', 'quotation', x.id, `${x.number} → ${to}`); toast(`${x.number} moved to ${to === 'rejected' ? 'Lost' : to}`); }}
        card={(x) => <>
          <div className="flex justify-between gap-2"><span className="font-medium">{x.number}</span><span className="tabular-nums">{money(x.total, x.rate)}</span></div>
          <div className="text-xs text-muted truncate">{cname.get(x.customer_id || '') || '—'}</div>
          <div className="text-[11px] text-muted mt-1 flex justify-between"><span>{x.date}</span>{x.valid_until && x.valid_until < td && ['draft', 'sent'].includes(x.status) ? <span className="text-bad">expired</span> : <Avatar p={profiles.find((p) => p.id === x.sales_person)} size={18} />}</div>
        </>} /> :
      <DataList rows={rows} rowKey={(x) => x.id} loading={loading} href={(x) => `/quotations/${x.id}`} initialSort={{ key: 'date', dir: -1 }}
        columns={[
          { key: 'number', label: 'No.', sort: (x) => x.number, render: (x) => <span className="font-medium">{x.number}</span> },
          { key: 'date', label: t('date'), sort: (x) => x.date, render: (x) => <span className="whitespace-nowrap">{x.date}</span> },
          { key: 'customer', label: t('customer'), sort: (x) => cname.get(x.customer_id || '') || '', render: (x) => x.customer_id ? <Link href={`/customers/${x.customer_id}`} className="hover:underline">{cname.get(x.customer_id)}</Link> : '—' },
          { key: 'person', label: t('sales_person'), sort: (x) => pname.get(x.sales_person || '') || '', render: (x) => <Person p={profiles.find((p) => p.id === x.sales_person)} fallback="" /> },
          { key: 'status', label: t('status'), sort: (x) => x.status, render: (x) => <span className="inline-flex gap-1"><StatusPill status={x.status} tone={QUOTE_TONE[x.status]} />{x.valid_until && x.valid_until < td && ['draft', 'sent'].includes(x.status) && <Badge tone="bad">Expired</Badge>}</span> },
          { key: 'valid', label: 'Valid until', sort: (x) => x.valid_until || '', render: (x) => <span className="whitespace-nowrap">{x.valid_until}</span> },
          { key: 'total', label: t('total'), num: true, sort: (x) => x.total, render: (x) => money(x.total, x.rate) },
        ]}
        bulk={can('quotations', 'edit') || can('quotations', 'export') ? (sel, clear) => <>
          {can('quotations', 'edit') && <Btn onClick={async () => { const n = sel.filter((x) => x.status === 'draft'); for (const x of n) await db.update('quotations', x.id, { status: 'sent' }); await audit('edit', 'quotation', undefined, `${n.length} → sent`); toast(`${n.length} quotations marked as sent`); clear(); }}>Mark as sent</Btn>}
          {can('quotations', 'export') && <Btn onClick={() => exportCsv(sel)}>Export selected</Btn>}
          {can('quotations', 'delete') && <Btn variant="danger" onClick={async () => { const n = sel.filter((x) => x.status !== 'converted'); await deleteWithUndo({ table: 'quotations', rows: n, label: `${n.length} quotation${n.length === 1 ? '' : 's'}`, audit }); clear(); }}>Delete</Btn>}
        </> : undefined}
        empty={<Empty icon={quotations.length ? 'search' : 'list'} action={quotations.length ? <Btn variant="primary" onClick={() => { setQ(''); setStatus(''); }}>Clear search</Btn> : can('quotations', 'create') ? <Link href="/quotations/new"><Btn variant="primary">+ New quotation</Btn></Link> : null}
          secondary={!quotations.length && can('quotations', 'create') ? <Link href="/quotations/quick"><Btn>Quick quotation</Btn></Link> : null}>
          {quotations.length ? 'No quotations match your search. Try another name or number, or clear the search.' : 'No quotations yet. Make your first one: pick a customer, add fabrics and send it as a PDF.'}
        </Empty>} />}
        </div>) },
      ]} />
    </div>
  );
}
