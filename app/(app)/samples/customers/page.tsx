'use client';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { uid } from '@/lib/db';
import { outstandingByCustomer, sw, useSamples } from '@/lib/samples';
import type { SampleCustomer } from '@/lib/types';
import { Btn, Card, Denied, Empty, Field, Input, Modal, PageHeader, PageSkeleton, Select, Textarea } from '@/components/ui';
import { toast } from '@/components/Toast';
import { OfflineBar, SamplesTabs, Thumb } from '@/components/samples/parts';
import { MoveList } from '@/components/samples/MoveList';
import { RecordForm, type RecordDraft } from '@/components/samples/RecordForm';

/** Samples customers: their own list, separate from the CRM customers. */
export default function SampleCustomers() {
  const { can, audit } = useApp();
  const s = useSamples();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'holding' | 'delivered' | 'recent' | 'name'>('holding');
  const [view, setView] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<SampleCustomer> | null>(null);
  const [draft, setDraft] = useState<RecordDraft | null>(null);
  const [showOld, setShowOld] = useState(false);
  useEffect(() => { const c = new URLSearchParams(location.search).get('c'); if (c) setView(c); }, []);

  const outst = useMemo(() => outstandingByCustomer(s.moves), [s.moves]);
  const rows = useMemo(() => {
    const m = new Map<string, { delivered: number; returned: number; last: string; records: number }>();
    for (const x of s.moves) {
      if (!x.customer_id) continue;
      const r = m.get(x.customer_id) || { delivered: 0, returned: 0, last: '', records: 0 };
      if (x.kind === 'delivered') r.delivered += Math.abs(x.qty);
      if (x.kind === 'returned') r.returned += Math.abs(x.qty);
      if (x.date > r.last) r.last = x.date;
      r.records++;
      m.set(x.customer_id, r);
    }
    const ql = q.trim().toLowerCase();
    return (showOld ? s.allCustomers : s.customers)
      .filter((c) => !ql || `${c.name} ${c.company || ''} ${c.contact_person || ''} ${c.phone || ''}`.toLowerCase().includes(ql))
      .map((c) => ({ customer: c, id: c.id, ...(m.get(c.id) || { delivered: 0, returned: 0, last: '', records: 0 }), holding: Array.from(outst.get(c.id)?.values() || []).reduce((a, n) => a + Math.max(0, n), 0) }))
      .sort((a, b) => sort === 'name' ? a.customer.name.localeCompare(b.customer.name) : sort === 'recent' ? (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) : sort === 'delivered' ? b.delivered - a.delivered : b.holding - a.holding);
  }, [s.moves, s.customers, s.allCustomers, outst, q, sort, showOld]);

  async function save() {
    if (!edit?.name?.trim()) return toast('Enter the customer name', 'bad');
    const name = edit.name.trim();
    if (s.allCustomers.some((c) => c.id !== edit.id && c.name.trim().toLowerCase() === name.toLowerCase())) return toast(`“${name}” is already in the list`, 'bad');
    const row = { name, company: edit.company || '', contact_person: edit.contact_person || '', phone: edit.phone || '', email: edit.email || '', address: edit.address || '', notes: edit.notes || '', active: edit.active !== false };
    try {
      if (edit.id) { await sw.update('sample_customers', edit.id, row); audit('edit', 'sample_customer', edit.id, name); }
      else { const id = uid(); await sw.insert('sample_customers', { ...row, id }); audit('create', 'sample_customer', id, name); }
      toast('Customer saved'); setEdit(null);
    } catch (e: any) { toast('Could not save: ' + (e.message || e), 'bad'); }
  }

  async function exportXlsx() {
    const XLSX = await import('xlsx');
    const bmap = new Map(s.allBooks.map((b) => [b.id, b]));
    const summary = rows.map((r) => ({ Customer: r.customer.name, 'School / company': r.customer.company || '', Contact: r.customer.contact_person || '', Phone: r.customer.phone || '', Delivered: r.delivered, Returned: r.returned, 'Still holding': r.holding, 'Last record': r.last }));
    const detail = rows.flatMap((r) => Array.from(outst.get(r.id)?.entries() || []).filter(([, n]) => n > 0).map(([bid, n]) => ({ Customer: r.customer.name, Code: bmap.get(bid)?.code || '', Book: bmap.get(bid)?.title || '', Holding: n })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Customers');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail), 'Books with customers');
    XLSX.writeFile(wb, 'samples-customers.xlsx');
  }

  if (!can('samples')) return <Denied />;
  if (s.loading) return <PageSkeleton />;
  const vc = view ? s.allCustomers.find((c) => c.id === view) : null;
  const vMoves = vc ? s.moves.filter((m) => m.customer_id === vc.id) : [];
  const vHold = vc ? Array.from(outst.get(vc.id)?.entries() || []).filter(([, n]) => n > 0) : [];

  return (
    <div>
      <PageHeader title="Samples customers" subtitle="Your own list for samples, separate from the CRM customers"
        actions={<>
          {can('samples', 'export') && <Btn onClick={exportXlsx} disabled={!rows.length}>Export Excel</Btn>}
          {can('samples', 'create') && <Btn variant="primary" onClick={() => setEdit({ active: true })}>+ Add customer</Btn>}
        </>} />
      <SamplesTabs />
      <OfflineBar online={s.online} pending={s.pending} fromCopy={s.fromCopy} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input className="h-10 flex-1 min-w-[200px]" placeholder="Search name, school, contact, phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
        <Select className="h-10" value={sort} onChange={(e) => setSort(e.target.value as any)} aria-label="Sort">
          <option value="holding">Most still holding</option><option value="delivered">Most delivered</option><option value="recent">Most recent</option><option value="name">A–Z</option>
        </Select>
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} />Show archived</label>
      </div>
      <Card bodyClass="p-0">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted border-b border-line">
                <th className="px-4 py-2.5 font-medium">Customer</th><th className="px-3 py-2.5 font-medium text-right">Delivered</th><th className="px-3 py-2.5 font-medium text-right hidden sm:table-cell">Returned</th><th className="px-3 py-2.5 font-medium text-right">Holding</th><th className="px-4 py-2.5 font-medium text-right hidden sm:table-cell">Last</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line/60 last:border-0 hover:bg-panel/60 cursor-pointer" onClick={() => setView(r.id)}>
                    <td className="px-4 py-2.5"><button className="text-left font-medium" onClick={() => setView(r.id)}>{r.customer.name}</button>{(r.customer.company || r.customer.contact_person) && <div className="text-xs text-muted">{[r.customer.company, r.customer.contact_person].filter(Boolean).join(' · ')}</div>}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.delivered}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums hidden sm:table-cell">{r.returned}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{r.holding}</td>
                    <td className="px-4 py-2.5 text-right text-muted hidden sm:table-cell">{r.last || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon="search" action={!q && can('samples', 'create') && <Btn variant="primary" onClick={() => setEdit({ active: true })}>+ Add customer</Btn>}>{q ? 'No customers match.' : 'No samples customers yet. Add them here, while recording, or by import.'}</Empty>}
      </Card>

      <Modal open={!!vc} onClose={() => { setView(null); history.replaceState(null, '', '/samples/customers'); }} title={vc?.name || ''} wide
        footer={vc && <div className="flex w-full flex-wrap justify-end gap-2">
          {can('samples', 'edit') && <Btn onClick={() => { setEdit(vc); setView(null); }} className="sm:mr-auto h-10">Edit customer</Btn>}
          {can('samples', 'create') && <><Btn onClick={() => setDraft({ kind: 'returned', customer_id: vc.id })} className="h-10">Return</Btn><Btn variant="primary" onClick={() => setDraft({ kind: 'delivered', customer_id: vc.id })} className="h-10">Deliver</Btn></>}
        </div>}>
        {vc && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[1fr_1.3fr]">
            <div className="flex flex-col gap-4">
              {(vc.company || vc.contact_person || vc.phone || vc.email || vc.address || vc.notes) && (
                <dl className="grid grid-cols-[90px_1fr] gap-y-1 text-sm">
                  {vc.company && <><dt className="text-muted">School / co.</dt><dd>{vc.company}</dd></>}
                  {vc.contact_person && <><dt className="text-muted">Contact</dt><dd>{vc.contact_person}</dd></>}
                  {vc.phone && <><dt className="text-muted">Phone</dt><dd><a href={`tel:${vc.phone}`} className="text-brand">{vc.phone}</a></dd></>}
                  {vc.email && <><dt className="text-muted">Email</dt><dd>{vc.email}</dd></>}
                  {vc.address && <><dt className="text-muted">Address</dt><dd>{vc.address}</dd></>}
                  {vc.notes && <><dt className="text-muted">Notes</dt><dd>{vc.notes}</dd></>}
                </dl>
              )}
              <div>
                <h4 className="text-sm font-medium mb-2">Still holding ({vHold.reduce((a, [, n]) => a + n, 0)})</h4>
                {vHold.length ? <ul className="flex flex-col gap-2">{vHold.map(([bid, n]) => { const b = s.allBooks.find((x) => x.id === bid); return (
                  <li key={bid} className="flex items-center gap-3"><Thumb src={b?.photo} alt="" size={30} /><span className="flex-1 min-w-0 truncate text-sm">{b?.title || 'Unknown book'}</span><span className="font-semibold tabular-nums">{n}</span></li>); })}</ul>
                  : <p className="text-sm text-muted">Nothing outstanding.</p>}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-medium mb-1">History ({vMoves.length})</h4>
              {vMoves.length ? <MoveList moves={vMoves.slice(0, 150)} books={s.allBooks} customers={s.allCustomers} onEdit={(m) => { setView(null); setDraft(m); }} compact />
                : <p className="text-sm text-muted py-4">No sample records for this customer yet.</p>}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit customer' : 'Add customer'}
        footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn variant="primary" onClick={save}>Save</Btn></>}>
        {edit && (
          <div className="flex flex-col gap-3">
            <Field label="Name"><Input className="h-11" value={edit.name || ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="School / company"><Input className="h-11" value={edit.company || ''} onChange={(e) => setEdit({ ...edit, company: e.target.value })} /></Field>
              <Field label="Contact person"><Input className="h-11" value={edit.contact_person || ''} onChange={(e) => setEdit({ ...edit, contact_person: e.target.value })} /></Field>
              <Field label="Phone"><Input className="h-11" type="tel" value={edit.phone || ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
              <Field label="Email"><Input className="h-11" type="email" value={edit.email || ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            </div>
            <Field label="Address"><Input className="h-11" value={edit.address || ''} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>
            <Field label="Notes"><Textarea rows={2} value={edit.notes || ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
            {edit.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active === false} onChange={(e) => setEdit({ ...edit, active: !e.target.checked })} />Archive this customer (hide from lists; history stays)</label>}
          </div>
        )}
      </Modal>
      <RecordForm open={!!draft} onClose={() => setDraft(null)} draft={draft} books={s.books} customers={s.customers} bal={s.bal} />
    </div>
  );
}
