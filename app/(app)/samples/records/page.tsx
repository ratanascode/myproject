'use client';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { KIND_LABEL, useSamples, ymLabel } from '@/lib/samples';
import type { SampleKind } from '@/lib/types';
import { Btn, Card, Denied, Empty, Input, PageHeader, PageSkeleton, Select } from '@/components/ui';
import { OfflineBar, SamplesTabs } from '@/components/samples/parts';
import { RecordForm, type RecordDraft } from '@/components/samples/RecordForm';
import { MoveList } from '@/components/samples/MoveList';

export default function SampleRecords() {
  const { can } = useApp();
  const s = useSamples();
  const [draft, setDraft] = useState<RecordDraft | null>(null);
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('');
  const [kind, setKind] = useState<'' | SampleKind>('');
  const [who, setWho] = useState('');
  const [limit, setLimit] = useState(100);

  const months = useMemo(() => Array.from(new Set(s.moves.map((m) => m.date.slice(0, 7)))).sort().reverse(), [s.moves]);
  const people = useMemo(() => Array.from(new Set(s.moves.map((m) => m.by_name).filter(Boolean) as string[])).sort(), [s.moves]);
  const list = useMemo(() => {
    const bmap = new Map(s.allBooks.map((b) => [b.id, b]));
    const cmap = new Map(s.allCustomers.map((c) => [c.id, c]));
    const ql = q.trim().toLowerCase();
    return s.moves.filter((m) => (!month || m.date.startsWith(month)) && (!kind || m.kind === kind) && (!who || m.by_name === who)
      && (!ql || `${bmap.get(m.book_id)?.title} ${bmap.get(m.book_id)?.code} ${m.customer_id ? cmap.get(m.customer_id)?.name : ''} ${m.note}`.toLowerCase().includes(ql)));
  }, [s.moves, s.allBooks, s.allCustomers, q, month, kind, who]);

  async function exportXlsx() {
    const XLSX = await import('xlsx');
    const bmap = new Map(s.allBooks.map((b) => [b.id, b]));
    const cmap = new Map(s.allCustomers.map((c) => [c.id, c]));
    const rows = list.map((m) => ({
      Date: m.date, Type: KIND_LABEL[m.kind], Code: bmap.get(m.book_id)?.code || '', Book: bmap.get(m.book_id)?.title || '', Qty: m.qty,
      Customer: m.customer_id ? cmap.get(m.customer_id)?.name || '' : '', 'Received by': m.received_by || '', Note: m.note || '', 'Recorded by': m.by_name || '',
      Photo: m.photo && !m.photo.startsWith('data:') ? m.photo : m.photo ? '(photo in app)' : '',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Records');
    XLSX.writeFile(wb, `samples-records${month ? '-' + month : ''}.xlsx`);
  }

  if (!can('samples')) return <Denied />;
  if (s.loading) return <PageSkeleton />;
  return (
    <div>
      <PageHeader title="Sample records" subtitle={`${list.length.toLocaleString('en-US')} records`}
        actions={<>
          {can('samples', 'export') && <Btn onClick={exportXlsx} disabled={!list.length}>Export Excel</Btn>}
          {can('samples', 'create') && <Btn variant="primary" onClick={() => setDraft({ kind: 'delivered' })}>+ New record</Btn>}
        </>} />
      <SamplesTabs />
      <OfflineBar online={s.online} pending={s.pending} fromCopy={s.fromCopy} />
      <div className="mb-3 grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr] gap-2">
        <Input className="col-span-2 md:col-span-1 h-10" placeholder="Search book, code, customer, note" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search records" />
        <Select className="h-10" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month"><option value="">All months</option>{months.map((m) => <option key={m} value={m}>{ymLabel(m)}</option>)}</Select>
        <Select className="h-10" value={kind} onChange={(e) => setKind(e.target.value as any)} aria-label="Type"><option value="">All types</option>{(Object.keys(KIND_LABEL) as SampleKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select>
        <Select className="h-10" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Recorded by"><option value="">Everyone</option>{people.map((p) => <option key={p}>{p}</option>)}</Select>
      </div>
      <Card bodyClass="px-4 py-2">
        {list.length ? <MoveList moves={list.slice(0, limit)} books={s.allBooks} customers={s.allCustomers} onEdit={(m) => setDraft(m)} />
          : <Empty icon="search">No records match.</Empty>}
        {list.length > limit && <div className="py-3 text-center"><Btn onClick={() => setLimit((n) => n + 200)}>Show more</Btn></div>}
      </Card>
      <RecordForm open={!!draft} onClose={() => setDraft(null)} draft={draft} books={s.books} customers={s.customers} bal={s.bal} />
    </div>
  );
}
