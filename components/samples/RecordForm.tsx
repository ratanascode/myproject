'use client';
import React, { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { uid } from '@/lib/db';
import { today, cls } from '@/lib/utils';
import { sw, findBook, KIND_LABEL } from '@/lib/samples';
import type { SampleCustomer, SampleBook, SampleKind, SampleMove } from '@/lib/types';
import { Btn, Field, Input, Modal } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { toast } from '@/components/Toast';
import { Picker, PhotoInput, QtyInput, ScanDialog, SignaturePad, Thumb } from './parts';

export type RecordDraft = Partial<SampleMove>;

const KINDS: { k: SampleKind; label: string; hint: string }[] = [
  { k: 'delivered', label: 'Deliver', hint: 'Samples given to a customer' },
  { k: 'returned', label: 'Return', hint: 'A customer gave samples back' },
  { k: 'in', label: 'New in', hint: 'New samples received from the publisher' },
  { k: 'adjust', label: 'Correction', hint: 'Fix the count after a stock check (use − to take away)' },
];

/** Add or edit one sample movement. Built for one-hand use on a phone. */
export function RecordForm({ open, onClose, draft, books, customers, bal }: {
  open: boolean; onClose: () => void; draft: RecordDraft | null;
  books: SampleBook[]; customers: SampleCustomer[]; bal: Map<string, number>;
}) {
  const { me, can, audit } = useApp();
  const [f, setF] = useState<RecordDraft>({});
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [extra, setExtra] = useState<{ books: SampleBook[]; customers: SampleCustomer[] }>({ books: [], customers: [] });
  const editing = !!draft?.id;

  useEffect(() => {
    if (open) setF({ kind: 'delivered', qty: 1, date: today(), ...(draft || {}) });
  }, [open, draft]);

  const allBooks = [...books, ...extra.books.filter((b) => !books.some((x) => x.id === b.id))];
  const allCust = [...customers, ...extra.customers.filter((c) => !customers.some((x) => x.id === c.id))];
  const set = (p: RecordDraft) => setF((x) => ({ ...x, ...p }));
  const needsCustomer = f.kind === 'delivered' || f.kind === 'returned';
  const book = allBooks.find((b) => b.id === f.book_id);
  const left = book ? (bal.get(book.id) || 0) : null;

  async function addBook(title: string) {
    const b: SampleBook = { id: uid(), title, active: true };
    const how = await sw.insert('sample_books', b);
    setExtra((x) => ({ ...x, books: [...x.books, b] })); set({ book_id: b.id });
    toast(how === 'queued' ? `Book “${title}” saved on this phone` : `Book “${title}” added. Add its photo and code in Books later.`);
  }
  async function addCustomer(name: string) {
    const c: SampleCustomer = { id: uid(), name, active: true };
    await sw.insert('sample_customers', c);
    setExtra((x) => ({ ...x, customers: [...x.customers, c] })); set({ customer_id: c.id });
    toast(`Customer “${name}” added`);
  }

  async function save(again: boolean) {
    if (!f.book_id) return toast('Choose a book', 'bad');
    if (needsCustomer && !f.customer_id) return toast('Choose the customer', 'bad');
    const qty = Number(f.qty);
    if (!qty || (f.kind !== 'adjust' && qty < 0)) return toast('Enter how many books', 'bad');
    if (f.kind === 'delivered' && left !== null && qty > left && !editing) {
      if (!window.confirm(`Only ${left} left of this book. Record ${qty} delivered anyway?`)) return;
    }
    setBusy(true);
    try {
      const row: Partial<SampleMove> = {
        date: f.date || today(), kind: f.kind as SampleKind, book_id: f.book_id, customer_id: f.customer_id || null, qty,
        photo: f.photo || null, signature: f.kind === 'delivered' ? f.signature || null : null, received_by: f.received_by || '', note: f.note || '',
      };
      let how: 'saved' | 'queued';
      if (editing) { how = await sw.update('sample_moves', draft!.id!, row); audit('edit', 'sample_move', draft!.id!, `${KIND_LABEL[row.kind!]} ${qty} × ${book?.title}`); }
      else {
        const id = uid();
        how = await sw.insert('sample_moves', { ...row, id, by: me?.id, by_name: me?.name });
        audit('create', 'sample_move', id, `${KIND_LABEL[row.kind!]} ${qty} × ${book?.title}`);
      }
      toast(how === 'queued' ? 'Saved on this phone — will send when online' : 'Saved');
      navigator.vibrate?.(30);
      if (again) setF({ kind: f.kind, date: f.date, customer_id: f.customer_id, qty: 1 });
      else onClose();
    } catch (e: any) { toast('Could not save: ' + (e.message || e), 'bad'); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Modal open={open} onClose={onClose} title={editing ? 'Edit record' : 'New sample record'}
        footer={<>
          {!editing && <Btn onClick={() => save(true)} disabled={busy} className="h-10">Save & add another</Btn>}
          <Btn variant="primary" onClick={() => save(false)} disabled={busy} className="h-10 px-5">{busy ? 'Saving…' : 'Save'}</Btn>
        </>}>
        <div className="flex flex-col gap-4">
          <div role="radiogroup" aria-label="Type of record" className="grid grid-cols-4 gap-1.5">
            {KINDS.map((k) => (
              <button key={k.k} type="button" role="radio" aria-checked={f.kind === k.k} title={k.hint} onClick={() => set({ kind: k.k })}
                className={cls('btn-fx h-11 rounded-lg text-sm font-medium border', f.kind === k.k ? 'bg-brand text-brandfg border-brand' : 'border-line bg-bg')}>{k.label}</button>
            ))}
          </div>
          <p className="-mt-2 text-xs text-muted">{KINDS.find((k) => k.k === f.kind)?.hint}</p>

          <Field label="Book">
            <div className="flex gap-2">
              <div className="flex-1 min-w-0">
                <Picker items={allBooks} value={f.book_id || null} onChange={(id) => set({ book_id: id || undefined })} label="Book"
                  placeholder="Search title or code" render={(b) => b.title} sub={(b) => [b.code, b.grade, `${bal.get(b.id) || 0} in stock`].filter(Boolean).join(' · ')}
                  search={(b) => `${b.title} ${b.code || ''} ${b.subject || ''} ${b.grade || ''}`} thumb={(b) => <Thumb src={b.photo} alt="" size={28} />}
                  onAdd={can('samples', 'create') ? addBook : undefined} addLabel="New book" />
              </div>
              <Btn type="button" onClick={() => setScan(true)} className="h-11 w-11 px-0" aria-label="Scan barcode" title="Scan barcode"><Icon name="barcode_scanner" size={22} /></Btn>
            </div>
            {book && <span className="mt-1 block text-xs text-muted">{left} in stock now</span>}
          </Field>

          <Field label={needsCustomer ? 'Customer' : 'Customer (optional)'}>
            <Picker items={allCust} value={f.customer_id || null} onChange={(id) => set({ customer_id: id })} label="Customer"
              placeholder="Search customer" render={(c) => c.name} sub={(c) => c.company || c.contact_person || c.phone} search={(c) => `${c.name} ${c.company || ''} ${c.contact_person || ''} ${c.phone || ''}`}
              onAdd={can('samples', 'create') ? addCustomer : undefined} addLabel="New customer" />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-4">
            <Field label="How many"><QtyInput value={Number(f.qty) || 0} onChange={(n) => set({ qty: n })} allowNegative={f.kind === 'adjust'} /></Field>
            <Field label="Date"><Input type="date" value={f.date || ''} onChange={(e) => set({ date: e.target.value })} className="h-11" /></Field>
          </div>

          <Field label="Photo for reference (book, boxes, delivery)"><PhotoInput value={f.photo} onChange={(photo) => set({ photo })} /></Field>

          {f.kind === 'delivered' && (
            <details className="rounded-xl border border-line p-3" open={!!f.signature}>
              <summary className="text-sm cursor-pointer">Signature on delivery (optional)</summary>
              <div className="mt-3 flex flex-col gap-3">
                <Field label="Received by"><Input value={f.received_by || ''} onChange={(e) => set({ received_by: e.target.value })} placeholder="Name of the person who received" className="h-11" /></Field>
                <SignaturePad value={f.signature} onChange={(signature) => set({ signature })} />
              </div>
            </details>
          )}
          <Field label="Note"><Input value={f.note || ''} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. for Grade 5 teachers" className="h-11" /></Field>
        </div>
      </Modal>
      <ScanDialog open={scan} onClose={() => setScan(false)} onCode={(code) => {
        const b = findBook(allBooks, code);
        if (b) { set({ book_id: b.id }); toast(`Found: ${b.title}`); }
        else toast(`No book with code ${code}. Add it in Books first, or pick the book and save the code there.`, 'info', { life: 6000 });
      }} />
    </>
  );
}
