'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { monthReport, shortMonth, useSamples, ymShift } from '@/lib/samples';
import { today } from '@/lib/utils';
import type { SampleKind } from '@/lib/types';
import { Btn, Card, Denied, Empty, PageHeader, PageSkeleton } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { OfflineBar, SamplesTabs, Thumb } from '@/components/samples/parts';
import { RecordForm, type RecordDraft } from '@/components/samples/RecordForm';
import { MoveList } from '@/components/samples/MoveList';

export default function SamplesHome() {
  const { can, me } = useApp();
  const s = useSamples();
  const [draft, setDraft] = useState<RecordDraft | null>(null);
  const ym = today().slice(0, 7);
  const r = useMemo(() => monthReport(ym, s.allBooks, s.moves, s.allCustomers), [ym, s.allBooks, s.moves, s.allCustomers]);
  const totalBal = useMemo(() => s.books.reduce((a, b) => a + (s.bal.get(b.id) || 0), 0), [s.books, s.bal]);
  const low = s.books.filter((b) => b.low_stock != null && (s.bal.get(b.id) || 0) <= (b.low_stock as number));
  const lastYm = ymShift(ym, -1);
  const remind = +today().slice(8, 10) <= 7 && me?.prefs?.samples_report_sent !== lastYm && s.moves.some((m) => m.date.startsWith(lastYm));

  if (!can('samples')) return <Denied />;
  if (s.loading) return <PageSkeleton kpis />;
  const open = (kind: SampleKind) => setDraft({ kind });

  return (
    <div>
      <PageHeader title="Samples books" subtitle={`${shortMonth(ym)} · balance updates the moment anyone on the team records`}
        actions={can('samples', 'create') && <Btn variant="primary" onClick={() => open('delivered')} className="hidden md:inline-flex">+ New record</Btn>} />
      <SamplesTabs />
      <OfflineBar online={s.online} pending={s.pending} fromCopy={s.fromCopy} />

      {remind && (
        <Link href={`/samples/report?m=${lastYm}`} className="mb-4 flex items-center gap-3 rounded-xl bg-soft px-4 py-3 text-sm">
          <Icon name="mail" size={20} className="text-brand" />
          <span className="flex-1">The {shortMonth(lastYm)} samples report is ready. Open the email draft.</span>
          <span className="font-medium text-brand">Open</span>
        </Link>
      )}

      <section aria-label="This month" className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {[
          { label: 'Delivered this month', v: r.totals.delivered },
          { label: 'New in this month', v: r.totals.in },
          { label: 'Returned this month', v: r.totals.returned },
          { label: 'Balance remaining', v: totalBal, strong: true },
        ].map((k) => (
          <div key={k.label} className={k.strong ? 'rounded-2xl p-4 bg-brand text-brandfg' : 'surface p-4'}>
            <div className={k.strong ? 'text-xs opacity-85' : 'text-xs text-muted'}>{k.label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{k.v.toLocaleString('en-US')}</div>
          </div>
        ))}
      </section>

      {can('samples', 'create') && (
        <section aria-label="Quick record" className="grid grid-cols-3 gap-2 mb-5">
          <button onClick={() => open('delivered')} className="btn-fx h-14 rounded-xl bg-brand text-brandfg font-semibold">Deliver</button>
          <button onClick={() => open('returned')} className="btn-fx h-14 rounded-xl surface font-semibold">Return</button>
          <button onClick={() => open('in')} className="btn-fx h-14 rounded-xl surface font-semibold">New in</button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Recent records" actions={<Link href="/samples/records" className="text-sm text-brand">See all</Link>} bodyClass="px-4 py-2">
          {s.moves.length ? <MoveList moves={s.moves.slice(0, 12)} books={s.allBooks} customers={s.allCustomers} onEdit={(m) => setDraft(m)} compact />
            : <Empty icon="box" action={<Link href="/samples/import" className="text-brand text-sm">Import from Excel, PDF or text</Link>}>No sample records yet. Tap Deliver, Return or New in to add the first one.</Empty>}
        </Card>
        <div className="flex flex-col gap-4">
          <Card title={low.length ? `Low stock (${low.length})` : 'Stock'} bodyClass="px-4 py-2">
            {(low.length ? low : s.books.slice().sort((a, b) => (s.bal.get(a.id) || 0) - (s.bal.get(b.id) || 0)).slice(0, 6)).map((b) => (
              <Link key={b.id} href={`/samples/books?b=${b.id}`} className="flex items-center gap-3 py-2">
                <Thumb src={b.photo} alt="" size={30} />
                <span className="flex-1 min-w-0 truncate text-sm">{b.title}</span>
                <span className={`text-sm font-semibold tabular-nums ${low.includes(b) ? 'text-bad' : ''}`}>{(s.bal.get(b.id) || 0).toLocaleString('en-US')}</span>
              </Link>
            ))}
            {!s.books.length && <p className="py-3 text-sm text-muted">Add your sample books in <Link href="/samples/books" className="text-brand">Books</Link>.</p>}
          </Card>
          <Card title="Top customers this month" bodyClass="px-4 py-2">
            {r.customers.slice(0, 5).map((c) => (
              <Link key={c.id} href={`/samples/customers?c=${c.id}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate">{c.customer?.name || 'Unknown'}</span><span className="text-muted tabular-nums">{c.delivered} delivered</span>
              </Link>
            ))}
            {!r.customers.length && <p className="py-3 text-sm text-muted">No deliveries yet this month.</p>}
          </Card>
        </div>
      </div>

      {can('samples', 'create') && (
        <button onClick={() => open('delivered')} aria-label="New sample record"
          className="md:hidden fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom,0px))] z-30 h-14 w-14 rounded-full bg-brand text-brandfg text-3xl shadow-xl">+</button>
      )}
      <RecordForm open={!!draft} onClose={() => setDraft(null)} draft={draft} books={s.books} customers={s.customers} bal={s.bal} />
    </div>
  );
}
