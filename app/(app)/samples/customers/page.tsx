'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { outstandingByCustomer, useSamples } from '@/lib/samples';
import { Btn, Card, Denied, Empty, Input, Modal, PageHeader, PageSkeleton, Select } from '@/components/ui';
import { OfflineBar, SamplesTabs, Thumb } from '@/components/samples/parts';
import { MoveList } from '@/components/samples/MoveList';
import { RecordForm, type RecordDraft } from '@/components/samples/RecordForm';

export default function SampleCustomers() {
  const { can } = useApp();
  const s = useSamples();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'holding' | 'delivered' | 'recent' | 'name'>('holding');
  const [view, setView] = useState<string | null>(null);
  const [draft, setDraft] = useState<RecordDraft | null>(null);
  useEffect(() => { const c = new URLSearchParams(location.search).get('c'); if (c) setView(c); }, []);

  const outst = useMemo(() => outstandingByCustomer(s.moves), [s.moves]);
  const rows = useMemo(() => {
    const m = new Map<string, { id: string; delivered: number; returned: number; last: string; records: number }>();
    for (const x of s.moves) {
      if (!x.customer_id) continue;
      const r = m.get(x.customer_id) || { id: x.customer_id, delivered: 0, returned: 0, last: '', records: 0 };
      if (x.kind === 'delivered') r.delivered += Math.abs(x.qty);
      if (x.kind === 'returned') r.returned += Math.abs(x.qty);
      if (x.date > r.last) r.last = x.date;
      r.records++;
      m.set(x.customer_id, r);
    }
    const cmap = new Map(s.customers.map((c) => [c.id, c]));
    const ql = q.trim().toLowerCase();
    return Array.from(m.values())
      .map((r) => ({ ...r, customer: cmap.get(r.id), holding: Array.from(outst.get(r.id)?.values() || []).reduce((a, n) => a + Math.max(0, n), 0) }))
      .filter((r) => r.customer && (!ql || `${r.customer.name} ${r.customer.company || ''}`.toLowerCase().includes(ql)))
      .sort((a, b) => sort === 'name' ? a.customer!.name.localeCompare(b.customer!.name) : sort === 'recent' ? (a.last < b.last ? 1 : -1) : sort === 'delivered' ? b.delivered - a.delivered : b.holding - a.holding);
  }, [s.moves, s.customers, outst, q, sort]);

  async function exportXlsx() {
    const XLSX = await import('xlsx');
    const bmap = new Map(s.allBooks.map((b) => [b.id, b]));
    const summary = rows.map((r) => ({ Customer: r.customer!.name, Company: r.customer!.company || '', Phone: r.customer!.phone || '', Delivered: r.delivered, Returned: r.returned, 'Still holding': r.holding, 'Last record': r.last }));
    const detail = rows.flatMap((r) => Array.from(outst.get(r.id)?.entries() || []).filter(([, n]) => n > 0).map(([bid, n]) => ({ Customer: r.customer!.name, Code: bmap.get(bid)?.code || '', Book: bmap.get(bid)?.title || '', Holding: n })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Customers');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail), 'Books with customers');
    XLSX.writeFile(wb, 'samples-by-customer.xlsx');
  }

  if (!can('samples')) return <Denied />;
  if (s.loading) return <PageSkeleton />;
  const vc = view ? s.customers.find((c) => c.id === view) : null;
  const vMoves = vc ? s.moves.filter((m) => m.customer_id === vc.id) : [];
  const vHold = vc ? Array.from(outst.get(vc.id)?.entries() || []).filter(([, n]) => n > 0) : [];

  return (
    <div>
      <PageHeader title="Customer samples" subtitle="Which books each customer has received, returned and still holds"
        actions={can('samples', 'export') && <Btn onClick={exportXlsx} disabled={!rows.length}>Export Excel</Btn>} />
      <SamplesTabs />
      <OfflineBar online={s.online} pending={s.pending} fromCopy={s.fromCopy} />
      <div className="mb-3 flex flex-wrap gap-2">
        <Input className="h-10 flex-1 min-w-[200px]" placeholder="Search customer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
        <Select className="h-10" value={sort} onChange={(e) => setSort(e.target.value as any)} aria-label="Sort">
          <option value="holding">Most still holding</option><option value="delivered">Most delivered</option><option value="recent">Most recent</option><option value="name">A–Z</option>
        </Select>
      </div>
      <Card bodyClass="p-0">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted border-b border-line">
                <th className="px-4 py-2.5 font-medium">Customer</th><th className="px-3 py-2.5 font-medium text-right">Delivered</th><th className="px-3 py-2.5 font-medium text-right">Returned</th><th className="px-3 py-2.5 font-medium text-right">Still holding</th><th className="px-4 py-2.5 font-medium text-right hidden sm:table-cell">Last</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line/60 last:border-0 hover:bg-panel/60 cursor-pointer" onClick={() => setView(r.id)}>
                    <td className="px-4 py-2.5"><button className="text-left font-medium" onClick={() => setView(r.id)}>{r.customer!.name}</button>{r.customer!.company && <div className="text-xs text-muted">{r.customer!.company}</div>}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.delivered}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.returned}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{r.holding}</td>
                    <td className="px-4 py-2.5 text-right text-muted hidden sm:table-cell">{r.last}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon="search">{q ? 'No customers match.' : 'No customer has received samples yet.'}</Empty>}
      </Card>

      <Modal open={!!vc} onClose={() => { setView(null); history.replaceState(null, '', '/samples/customers'); }} title={vc?.name || ''} wide
        footer={vc && <>
          <Link href={`/customers/${vc.id}`} className="mr-auto text-sm text-brand self-center">Open customer profile</Link>
          {can('samples', 'create') && <><Btn onClick={() => setDraft({ kind: 'returned', customer_id: vc.id })}>Return</Btn><Btn variant="primary" onClick={() => setDraft({ kind: 'delivered', customer_id: vc.id })}>Deliver</Btn></>}
        </>}>
        {vc && (
          <div className="grid gap-5 md:grid-cols-[1fr_1.3fr]">
            <div>
              <h4 className="text-sm font-medium mb-2">Still holding ({vHold.reduce((a, [, n]) => a + n, 0)})</h4>
              {vHold.length ? <ul className="flex flex-col gap-2">{vHold.map(([bid, n]) => { const b = s.allBooks.find((x) => x.id === bid); return (
                <li key={bid} className="flex items-center gap-3"><Thumb src={b?.photo} alt="" size={30} /><span className="flex-1 min-w-0 truncate text-sm">{b?.title || 'Unknown book'}</span><span className="font-semibold tabular-nums">{n}</span></li>); })}</ul>
                : <p className="text-sm text-muted">Nothing outstanding.</p>}
            </div>
            <div>
              <h4 className="text-sm font-medium mb-1">History ({vMoves.length})</h4>
              <MoveList moves={vMoves.slice(0, 150)} books={s.allBooks} customers={s.customers} onEdit={(m) => { setView(null); setDraft(m); }} compact />
            </div>
          </div>
        )}
      </Modal>
      <RecordForm open={!!draft} onClose={() => setDraft(null)} draft={draft} books={s.books} customers={s.customers} bal={s.bal} />
    </div>
  );
}
