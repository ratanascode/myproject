'use client';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { uid } from '@/lib/db';
import { sw, useSamples } from '@/lib/samples';
import type { SampleBook } from '@/lib/types';
import { Badge, Btn, Denied, Empty, Field, Input, Modal, PageHeader, PageSkeleton, Select, Textarea } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { toast } from '@/components/Toast';
import { OfflineBar, PhotoInput, SamplesTabs, ScanDialog, Thumb } from '@/components/samples/parts';
import { MoveList } from '@/components/samples/MoveList';
import { RecordForm, type RecordDraft } from '@/components/samples/RecordForm';

export default function SampleBooks() {
  const { can, audit } = useApp();
  const s = useSamples();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'title' | 'low' | 'high'>('title');
  const [edit, setEdit] = useState<Partial<SampleBook> | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [scan, setScan] = useState<'search' | 'edit' | null>(null);
  const [draft, setDraft] = useState<RecordDraft | null>(null);
  const [showOld, setShowOld] = useState(false);

  useEffect(() => { const b = new URLSearchParams(location.search).get('b'); if (b) setView(b); }, []);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return (showOld ? s.allBooks : s.books)
      .filter((b) => !ql || `${b.title} ${b.code} ${b.subject || ""} ${b.grade || ""} ${b.publisher || ""}`.toLowerCase().includes(ql))
      .sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : ((s.bal.get(a.id) || 0) - (s.bal.get(b.id) || 0)) * (sort === 'low' ? 1 : -1));
  }, [s.books, s.allBooks, s.bal, q, sort, showOld]);

  async function save() {
    if (!edit?.title?.trim()) return toast('Enter the book title', 'bad');
    const code = edit.code?.trim();
    if (code && s.allBooks.some((b) => b.id !== edit.id && (b.code || '').trim() === code)) return toast(`Another book already has the code ${code}`, 'bad');
    const row = { title: edit.title.trim(), code: code || '', subject: edit.subject || '', grade: edit.grade || '', publisher: edit.publisher || '', photo: edit.photo || null,
      low_stock: edit.low_stock === null || edit.low_stock === undefined || (edit.low_stock as any) === '' ? null : Number(edit.low_stock), notes: edit.notes || '', active: edit.active !== false };
    try {
      if (edit.id) { await sw.update('sample_books', edit.id, row); audit('edit', 'sample_book', edit.id, row.title); }
      else { const id = uid(); await sw.insert('sample_books', { ...row, id }); audit('create', 'sample_book', id, row.title); }
      toast('Book saved'); setEdit(null);
    } catch (e: any) { toast('Could not save: ' + (e.message || e), 'bad'); }
  }

  if (!can('samples')) return <Denied />;
  if (s.loading) return <PageSkeleton />;
  const vb = view ? s.allBooks.find((b) => b.id === view) : null;
  const vMoves = vb ? s.moves.filter((m) => m.book_id === vb.id) : [];

  return (
    <div>
      <PageHeader title="Sample books" subtitle={`${s.books.length} titles · ${s.books.reduce((a, b) => a + (s.bal.get(b.id) || 0), 0).toLocaleString('en-US')} books in stock`}
        actions={can('samples', 'create') && <Btn variant="primary" onClick={() => setEdit({ active: true })}>+ Add book</Btn>} />
      <SamplesTabs />
      <OfflineBar online={s.online} pending={s.pending} fromCopy={s.fromCopy} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="flex flex-1 min-w-[220px] gap-2">
          <Input className="h-10" placeholder="Search title, code, brand, category" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search books" />
          <Btn className="h-10 w-10 px-0" onClick={() => setScan('search')} aria-label="Scan barcode to find a book" title="Scan barcode"><Icon name="barcode_scanner" size={20} /></Btn>
        </div>
        <Select className="h-10" value={sort} onChange={(e) => setSort(e.target.value as any)} aria-label="Sort">
          <option value="title">A–Z</option><option value="low">Lowest stock first</option><option value="high">Highest stock first</option>
        </Select>
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} />Show archived</label>
      </div>

      {list.length ? (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {list.map((b) => {
            const n = s.bal.get(b.id) || 0; const low = b.low_stock != null && n <= (b.low_stock as number);
            return (
              <li key={b.id}>
                <button onClick={() => setView(b.id)} className="surface w-full text-left overflow-hidden flex flex-col h-full">
                  {b.photo ? <img src={b.photo} alt="" loading="lazy" className="w-full aspect-[3/4] object-cover bg-panel" />
                    : <span className="w-full aspect-[3/4] bg-soft grid place-items-center text-muted"><Icon name="menu_book" size={40} /></span>}
                  <span className="p-3 flex flex-col gap-1">
                    <span className="text-sm font-medium line-clamp-2">{b.title}</span>
                    <span className="text-xs text-muted truncate">{[b.code, b.grade, b.subject].filter(Boolean).join(' · ') || '—'}</span>
                    <span className="flex items-center justify-between gap-2 mt-1">
                      <span className={`text-lg font-semibold tabular-nums ${low ? 'text-bad' : ''}`}>{n.toLocaleString('en-US')}</span>
                      {low ? <Badge tone="bad">Low</Badge> : b.active === false ? <Badge>Archived</Badge> : <span className="text-xs text-muted">in stock</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <Empty icon="box" action={can('samples', 'create') && <Btn variant="primary" onClick={() => setEdit({ active: true })}>+ Add book</Btn>}>{q ? 'No books match.' : 'No sample books yet. Add them one by one, or import a list from Excel.'}</Empty>}

      <Modal open={!!vb} onClose={() => { setView(null); history.replaceState(null, '', '/samples/books'); }} title={vb?.title || ''} wide
        footer={vb && <>
          {can('samples', 'edit') && <Btn onClick={() => { setEdit(vb); setView(null); }} className="mr-auto">Edit book</Btn>}
          {can('samples', 'create') && <><Btn onClick={() => setDraft({ kind: 'in', book_id: vb.id })}>+ New in</Btn><Btn variant="primary" onClick={() => setDraft({ kind: 'delivered', book_id: vb.id })}>Deliver</Btn></>}
        </>}>
        {vb && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[200px_1fr]">
            <div className="flex flex-col gap-2 text-sm">
              <Thumb src={vb.photo} alt={vb.title} size={200} className="w-full h-auto" />
              <dl className="grid grid-cols-[90px_1fr] gap-y-1 mt-2">
                <dt className="text-muted">In stock</dt><dd className="font-semibold">{(s.bal.get(vb.id) || 0).toLocaleString('en-US')}</dd>
                {vb.code && <><dt className="text-muted">Code</dt><dd>{vb.code}</dd></>}
                {vb.subject && <><dt className="text-muted">Category</dt><dd>{vb.subject}</dd></>}
                {vb.grade && <><dt className="text-muted">Grade</dt><dd>{vb.grade}</dd></>}
                {vb.publisher && <><dt className="text-muted">Brand</dt><dd>{vb.publisher}</dd></>}
                {vb.low_stock != null && <><dt className="text-muted">Warn at</dt><dd>{vb.low_stock}</dd></>}
              </dl>
              {vb.notes && <p className="text-muted">{vb.notes}</p>}
            </div>
            <div>
              <h4 className="text-sm font-medium mb-1">History ({vMoves.length})</h4>
              {vMoves.length ? <MoveList moves={vMoves.slice(0, 150)} books={s.allBooks} customers={s.allCustomers} onEdit={(m) => { setView(null); setDraft(m); }} compact />
                : <p className="text-sm text-muted py-4">No records for this book yet.</p>}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit book' : 'Add book'}
        footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn variant="primary" onClick={save}>Save</Btn></>}>
        {edit && (
          <div className="flex flex-col gap-3">
            <Field label="Cover photo"><PhotoInput value={edit.photo} onChange={(photo) => setEdit({ ...edit, photo })} label="Cover photo" /></Field>
            <Field label="Title"><Input className="h-11" value={edit.title || ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} autoFocus /></Field>
            <Field label="ISBN / code (barcode)">
              <div className="flex gap-2"><Input className="h-11" value={edit.code || ''} onChange={(e) => setEdit({ ...edit, code: e.target.value })} inputMode="numeric" />
                <Btn type="button" className="h-11 w-11 px-0" onClick={() => setScan('edit')} aria-label="Scan the code"><Icon name="barcode_scanner" size={20} /></Btn></div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Category"><Input className="h-11" value={edit.subject || ''} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} /></Field>
              <Field label="Grade / level"><Input className="h-11" value={edit.grade || ''} onChange={(e) => setEdit({ ...edit, grade: e.target.value })} /></Field>
              <Field label="Brand"><Input className="h-11" value={edit.publisher || ''} onChange={(e) => setEdit({ ...edit, publisher: e.target.value })} /></Field>
              <Field label="Warn when stock is at or below"><Input className="h-11" type="number" inputMode="numeric" value={edit.low_stock ?? ''} onChange={(e) => setEdit({ ...edit, low_stock: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
            </div>
            <Field label="Notes"><Textarea rows={2} value={edit.notes || ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
            {edit.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active === false} onChange={(e) => setEdit({ ...edit, active: !e.target.checked })} />Archive this book (hide it from lists; its history stays)</label>}
          </div>
        )}
      </Modal>

      <ScanDialog open={!!scan} onClose={() => setScan(null)} onCode={(code) => {
        if (scan === 'edit') setEdit((e) => (e ? { ...e, code } : e));
        else { const b = s.allBooks.find((x) => (x.code || '').replace(/[\s-]/g, '') === code.replace(/[\s-]/g, '')); if (b) setView(b.id); else { setQ(code); toast(`No book with code ${code}`, 'info'); } }
      }} />
      <RecordForm open={!!draft} onClose={() => setDraft(null)} draft={draft} books={s.books} customers={s.customers} bal={s.bal} />
    </div>
  );
}
