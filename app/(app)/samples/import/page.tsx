'use client';
import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '@/lib/store';
import { db, uid } from '@/lib/db';
import { extractPdfRows } from '@/lib/pdfTable';
import { KIND_LABEL, useSamples } from '@/lib/samples';
import { cls, today } from '@/lib/utils';
import type { ImportRecord, SampleBook, SampleCustomer, SampleKind, SampleMove } from '@/lib/types';
import { Badge, Btn, Card, Denied, Field, Input, PageHeader, Select, Tabs, Textarea } from '@/components/ui';
import { toast } from '@/components/Toast';
import { confirmDialog } from '@/components/Confirm';
import { SamplesTabs } from '@/components/samples/parts';

type Mode = 'records' | 'books';
type F = { k: string; label: string; syn: string[] };
const FIELDS: Record<Mode, F[]> = {
  records: [
    { k: 'date', label: 'Date', syn: ['date', 'day', 'delivery date', 'កាលបរិច្ឆេទ'] },
    { k: 'kind', label: 'Type (delivered / returned / in)', syn: ['type', 'kind', 'status', 'movement', 'action', 'in/out'] },
    { k: 'code', label: 'ISBN / code', syn: ['isbn', 'code', 'book code', 'item code', 'barcode', 'sku'] },
    { k: 'title', label: 'Book title', syn: ['title', 'book', 'book title', 'collection', 'collection name', 'item', 'description', 'name of book', 'សៀវភៅ'] },
    { k: 'customer', label: 'Customer', syn: ['customer', 'school', 'client', 'customer name', 'company', 'company name', 'to', 'អតិថិជន'] },
    { k: 'qty', label: 'Quantity', syn: ['qty', 'quantity', 'copies', 'pcs', 'units', 'បរិមាណ'] },
    { k: 'qty_delivered', label: 'Delivered qty (own column)', syn: ['delivered', 'out', 'issued', 'given', 'qty delivered'] },
    { k: 'qty_returned', label: 'Returned qty (own column)', syn: ['returned', 'return', 'qty returned'] },
    { k: 'qty_in', label: 'New in qty (own column)', syn: ['new in', 'received', 'stock in', 'in'] },
    { k: 'received_by', label: 'Received by', syn: ['received by', 'receiver', 'signed by'] },
    { k: 'by', label: 'Recorded by (team member)', syn: ['by', 'staff', 'sales person', 'rep', 'recorded by'] },
    { k: 'note', label: 'Note', syn: ['note', 'notes', 'remark', 'remarks', 'comment'] },
  ],
  books: [
    { k: 'code', label: 'ISBN / code', syn: ['isbn', 'code', 'book code', 'barcode', 'sku'] },
    { k: 'title', label: 'Title', syn: ['title', 'book', 'book title', 'name', 'description', 'collection', 'collection name'] },
    { k: 'subject', label: 'Category / subject', syn: ['category', 'subject', 'type'] },
    { k: 'grade', label: 'Grade / level', syn: ['grade', 'level', 'class'] },
    { k: 'publisher', label: 'Brand / publisher', syn: ['brand', 'publisher', 'supplier', 'brand name'] },
    { k: 'opening', label: 'Stock on hand now', syn: ['stock', 'balance', 'qty', 'quantity', 'on hand', 'opening'] },
    { k: 'low_stock', label: 'Warn at', syn: ['min', 'minimum', 'reorder', 'low stock', 'warn'] },
    { k: 'notes', label: 'Notes', syn: ['note', 'notes', 'remark'] },
  ],
};

const norm = (s: any) => String(s ?? '').trim().toLowerCase().replace(/[_\-.:]+/g, ' ').replace(/\s+/g, ' ');
const num = (v: any) => { if (v === '' || v == null) return null; if (typeof v === 'number') return v; const n = parseFloat(String(v).replace(/[,\s]/g, '')); return isNaN(n) ? NaN : n; };
function parseDate(v: any, order: 'DMY' | 'MDY'): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(+v)) return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())).toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = XLSX.SSF.parse_date_code(v); return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`; }
  const s = String(v).trim();
  const ok = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 1990 && y < 2100 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); if (m) return ok(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return order === 'DMY' ? ok(y, +m[2], +m[1]) : ok(y, +m[1], +m[2]); }
  const d = new Date(s); return isNaN(+d) ? null : d.toISOString().slice(0, 10);
}
function parseKind(v: any): SampleKind | null {
  const s = norm(v); if (!s) return null;
  if (/^(deliver|out|issue|give|sent|send|dispatch)/.test(s) || s === 'd' || s === 'do') return 'delivered';
  if (/^(return|back|ret)/.test(s) || s === 'r') return 'returned';
  if (/^(in|new|receiv|stock in|purchase|arriv)/.test(s)) return 'in';
  if (/^(adj|correct|count|stock check)/.test(s)) return 'adjust';
  return null;
}

/** Plain text → table. Understands tab, comma, semicolon, pipe or 2+ spaces between columns. */
function textToTable(txt: string): string[][] {
  const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const seps = ['\t', '|', ';', ','];
  const sep = seps.find((s) => lines.filter((l) => l.includes(s)).length >= Math.max(1, lines.length * 0.6));
  return lines.map((l) => (sep ? l.split(sep) : l.split(/\s{2,}| - /)).map((c) => c.trim()));
}

type Row = { i: number; data: Record<string, any>; errors: string[]; warn: string[]; include: boolean };

export default function SamplesImport() {
  const { can, me, audit } = useApp();
  const s = useSamples();
  const [mode, setMode] = useState<Mode>('records');
  const [source, setSource] = useState('excel');
  const [table, setTable] = useState<any[][]>([]);
  const [fname, setFname] = useState('');
  const [wb, setWb] = useState<XLSX.WorkBook | null>(null);
  const [sheet, setSheet] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [defKind, setDefKind] = useState<SampleKind>('delivered');
  const [defDate, setDefDate] = useState(today());
  const [dateOrder, setDateOrder] = useState<'DMY' | 'MDY'>('DMY');
  const [addCust, setAddCust] = useState(true);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [history, setHistory] = useState<ImportRecord[]>([]);

  const loadHistory = () => db.list<ImportRecord>('imports', { kind: 'samples' }).then((h) => setHistory(h.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)))).catch(() => {});
  useEffect(() => { loadHistory(); }, []);

  const headerIdx = useMemo(() => hasHeader ? Math.max(0, table.findIndex((r) => r.filter((x) => String(x).trim()).length >= 2)) : -1, [table, hasHeader]);
  const width = useMemo(() => table.reduce((a, r) => Math.max(a, r.length), 0), [table]);
  const headers: string[] = useMemo(() => Array.from({ length: width }, (_, i) => (headerIdx >= 0 ? String(table[headerIdx]?.[i] ?? '').trim() : '') || `Column ${i + 1}`), [table, headerIdx, width]);

  useEffect(() => {
    // guess which column is which
    const m: Record<string, string> = {};
    FIELDS[mode].forEach((f) => {
      const hit = headers.find((h) => norm(h) === norm(f.label) || f.syn.includes(norm(h))) || headers.find((h) => f.syn.some((x) => x.length > 3 && norm(h).includes(x)));
      if (hit && !Object.values(m).includes(hit)) m[f.k] = hit;
    });
    if (!hasHeader && mode === 'records' && width >= 2 && !Object.keys(m).length) {
      // "Math 5, Sunrise School, 12" style lines: book, customer, qty
      const numericCol = headers.findIndex((_, i) => table.every((r) => r[i] === undefined || r[i] === '' || !isNaN(Number(String(r[i]).replace(/,/g, '')))));
      const others = headers.filter((_, i) => i !== numericCol);
      if (others[0]) m.title = others[0];
      if (others[1]) m.customer = others[1];
      if (numericCol >= 0) m.qty = headers[numericCol];
    }
    setMapping(m); setRows(null);
  }, [headers, mode, hasHeader, table, width]);

  async function onFile(f: File) {
    setFname(f.name); setRows(null);
    try {
      if (/\.pdf$/i.test(f.name)) {
        setBusy('Reading PDF…');
        const { rows } = await extractPdfRows(f, { ocr: 'auto', ocrLang: 'eng' }, setBusy);
        setWb(null); setTable(rows.filter((r) => !r.heading || r.cells.filter(Boolean).length > 1).map((r) => r.cells)); setHasHeader(true);
      } else if (/\.(txt|text)$/i.test(f.name)) {
        const t = await f.text(); setText(t); setWb(null); setTable(textToTable(t));
      } else {
        const w = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
        setWb(w); setSheet(w.SheetNames[0]); setTable(XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, raw: true, defval: '' }) as any[][]); setHasHeader(true);
      }
    } catch (e: any) { toast('Could not read the file: ' + (e.message || e), 'bad'); }
    finally { setBusy(''); }
  }

  function preview() {
    const col = (k: string) => headers.indexOf(mapping[k]);
    const get = (r: any[], k: string) => (mapping[k] ? r[col(k)] : undefined);
    const body = table.slice(headerIdx + 1).filter((r) => r.some((x) => String(x ?? '').trim()));
    const byCode = new Map(s.allBooks.filter((b) => b.code).map((b) => [norm(b.code), b]));
    const byTitle = new Map(s.allBooks.map((b) => [norm(b.title), b]));
    const byCust = new Map(s.allCustomers.map((c) => [norm(c.name), c]));
    const out: Row[] = [];
    body.forEach((r, i) => {
      const errors: string[] = []; const warn: string[] = [];
      const code = String(get(r, 'code') ?? '').trim(); const title = String(get(r, 'title') ?? '').trim();
      if (!code && !title) errors.push('No book title or code');
      const book = (code && byCode.get(norm(code))) || (title && byTitle.get(norm(title))) || null;
      if (mode === 'books') {
        const opening = num(get(r, 'opening')); if (Number.isNaN(opening)) errors.push('Stock is not a number');
        if (book) warn.push('Already in Books: details will be updated');
        out.push({ i, include: !errors.length, errors, warn, data: { code, title: title || book?.title, book, subject: get(r, 'subject'), grade: get(r, 'grade'), publisher: get(r, 'publisher'), opening, low_stock: num(get(r, 'low_stock')), notes: get(r, 'notes') } });
        return;
      }
      if (!book && (title || code)) warn.push('New book will be added');
      const date = mapping.date ? parseDate(get(r, 'date'), dateOrder) : defDate;
      if (!date) errors.push('Date not understood');
      const cname = String(get(r, 'customer') ?? '').trim();
      const cust = cname ? byCust.get(norm(cname)) || null : null;
      if (cname && !cust) { if (addCust) warn.push('New customer will be added'); else errors.push(`Customer “${cname}” not in the Samples customers list`); }
      const parts: { kind: SampleKind; qty: number }[] = [];
      const kinded = mapping.kind ? parseKind(get(r, 'kind')) : null;
      if (mapping.kind && get(r, 'kind') && !kinded) errors.push(`Type “${get(r, 'kind')}” not understood`);
      const q = num(get(r, 'qty'));
      if (mapping.qty) { if (q === null || Number.isNaN(q)) errors.push('Quantity missing'); else if (q) parts.push({ kind: kinded || defKind, qty: q }); }
      ([['qty_delivered', 'delivered'], ['qty_returned', 'returned'], ['qty_in', 'in']] as const).forEach(([k, kind]) => { const n = num(get(r, k)); if (Number.isNaN(n)) errors.push(`${KIND_LABEL[kind]} is not a number`); else if (n) parts.push({ kind, qty: n }); });
      if (!mapping.qty && !mapping.qty_delivered && !mapping.qty_returned && !mapping.qty_in) errors.push('Choose the quantity column');
      if (parts.some((p) => (p.kind === 'delivered' || p.kind === 'returned')) && !cname) errors.push('Customer missing');
      const by = String(get(r, 'by') ?? '').trim();
      const prof = by ? s.profiles.find((p) => norm(p.name) === norm(by) || norm(p.email) === norm(by)) : null;
      out.push({ i, include: !errors.length && parts.length > 0, errors, warn, data: { date, code, title: title || book?.title, book, cname, cust, parts, note: get(r, 'note') || '', received_by: get(r, 'received_by') || '', by_name: prof?.name || by || me?.name, by: prof?.id || (by ? null : me?.id) } });
    });
    setRows(out);
  }

  async function run() {
    if (!rows) return;
    const use = rows.filter((r) => r.include && !r.errors.length);
    if (!use.length) return toast('Nothing to import', 'bad');
    setBusy('Importing…');
    try {
      const newBooks: SampleBook[] = []; const updBooks: SampleBook[] = []; const newCust: SampleCustomer[] = []; const moves: SampleMove[] = [];
      const bookKey = new Map<string, SampleBook>(); const custKey = new Map<string, SampleCustomer>();
      const importId = uid();
      const bookFor = (d: any): SampleBook => {
        if (d.book) return d.book;
        const key = norm(d.code) || norm(d.title);
        if (!bookKey.has(key)) { const b: SampleBook = { id: uid(), title: d.title || d.code, code: d.code || '', active: true }; bookKey.set(key, b); newBooks.push(b); }
        return bookKey.get(key)!;
      };
      for (const r of use) {
        const d = r.data;
        if (mode === 'books') {
          const patch = { title: d.title, code: d.code || d.book?.code || '', subject: String(d.subject ?? d.book?.subject ?? ''), grade: String(d.grade ?? d.book?.grade ?? ''), publisher: String(d.publisher ?? d.book?.publisher ?? ''), notes: String(d.notes ?? d.book?.notes ?? ''), ...(d.low_stock != null && !Number.isNaN(d.low_stock) ? { low_stock: d.low_stock } : {}) };
          let b: SampleBook;
          if (d.book) { b = { ...d.book, ...patch }; updBooks.push(b); } else { b = bookFor(d); Object.assign(b, patch); }
          if (d.opening != null && !Number.isNaN(d.opening)) {
            const cur = s.bal.get(b.id) || 0; const diff = d.opening - cur;
            if (diff) moves.push({ id: uid(), date: defDate, kind: d.book ? 'adjust' : 'in', book_id: b.id, qty: diff, note: d.book ? 'Stock count from import' : 'Opening stock', by: me?.id, by_name: me?.name, import_id: importId });
          }
          continue;
        }
        const b = bookFor(d);
        let c: SampleCustomer | null = d.cust;
        if (!c && d.cname) {
          const k = norm(d.cname);
          if (!custKey.has(k)) { const nc: SampleCustomer = { id: uid(), name: d.cname, active: true }; custKey.set(k, nc); newCust.push(nc); }
          c = custKey.get(k)!;
        }
        for (const p of d.parts) moves.push({ id: uid(), date: d.date, kind: p.kind, book_id: b.id, customer_id: c?.id || null, qty: p.kind === 'adjust' ? p.qty : Math.abs(p.qty), note: String(d.note || ''), received_by: String(d.received_by || ''), by: d.by, by_name: d.by_name, import_id: importId });
      }
      if (newCust.length) await db.insert('sample_customers', newCust);
      if (newBooks.length) await db.insert('sample_books', newBooks);
      if (updBooks.length) await db.upsert('sample_books', updBooks);
      if (moves.length) await db.insert('sample_moves', moves);
      await db.insert('imports', { id: importId, filename: fname || 'Pasted text', kind: 'samples', uploaded_by: me?.id, uploaded_by_name: me?.name, row_count: moves.length,
        created_ids: moves.map((m) => m.id), backup: [{ table: 'sample_books', ids: newBooks.map((b) => b.id) }, { table: 'sample_customers', ids: newCust.map((c) => c.id) }] }).catch(() => {});
      audit('import', 'sample_moves', importId, `${moves.length} sample records, ${newBooks.length} new books, ${newCust.length} new customers from ${fname || 'pasted text'}`);
      toast(`Imported ${moves.length} records${newBooks.length ? `, ${newBooks.length} new books` : ''}${updBooks.length ? `, ${updBooks.length} books updated` : ''}${newCust.length ? `, ${newCust.length} new customers` : ''}`);
      setRows(null); setTable([]); setText(''); setFname(''); loadHistory(); s.reload();
    } catch (e: any) { toast('Import stopped: ' + (e.message || e), 'bad'); }
    finally { setBusy(''); }
  }

  async function undo(h: ImportRecord) {
    if (!(await confirmDialog({ title: `Undo import of ${h.filename}?`, message: `Removes the ${h.row_count} records it added, and the books and customers it created (if nothing else uses them).`, danger: true, confirmLabel: 'Undo import' }))) return;
    try {
      await db.remove('sample_moves', h.created_ids);
      const left = (await db.list<SampleMove>('sample_moves'));
      for (const part of (h.backup || []) as { table: string; ids: string[] }[]) {
        const ids = part.ids.filter((id) => !left.some((m) => m.book_id === id || m.customer_id === id));
        if (ids.length) await db.remove(part.table, ids).catch(() => {});
      }
      await db.update('imports', h.id, { undone: true });
      audit('undo', 'import', h.id, h.filename); toast('Import undone'); loadHistory(); s.reload();
    } catch (e: any) { toast('Could not undo: ' + (e.message || e), 'bad'); }
  }

  if (!can('samples', 'create')) return <Denied />;
  const good = rows?.filter((r) => r.include && !r.errors.length).length || 0;
  const fields = FIELDS[mode];

  return (
    <div>
      <PageHeader title="Import samples" subtitle="From Excel / CSV, PDF (typed or scanned) or plain text" />
      <SamplesTabs />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <Card title="1 · What are you importing?">
            <div className="grid sm:grid-cols-2 gap-2">
              {([['records', 'Sample records', 'Deliveries, returns and new samples in'], ['books', 'Books list', 'Titles, codes and the stock you have now']] as const).map(([k, l, d]) => (
                <button key={k} onClick={() => setMode(k)} aria-pressed={mode === k} className={cls('text-left rounded-xl border p-3', mode === k ? 'border-brand bg-soft' : 'border-line')}>
                  <span className="block font-medium text-sm">{l}</span><span className="block text-xs text-muted">{d}</span>
                </button>
              ))}
            </div>
          </Card>

          <Card title="2 · Add your data">
            <Tabs value={source} onChange={setSource} tabs={[{ id: 'excel', label: 'Excel / CSV' }, { id: 'pdf', label: 'PDF' }, { id: 'text', label: 'Plain text' }]} />
            <div className="mt-4">
              {source === 'text' ? (
                <div className="flex flex-col gap-2">
                  <Textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={mode === 'records' ? 'One record per line, for example:\nMath Grade 5, Sunrise School, 12\nEnglish Reader B2, Hope Academy, 8\n\nOr paste straight from Excel or a chat message.' : 'Title, code, stock\nMath Grade 5, 9786040001, 420'} aria-label="Paste text" />
                  <div className="flex flex-wrap items-center gap-3">
                    <Btn variant="primary" onClick={() => { setFname('Pasted text'); setWb(null); const t = textToTable(text); setTable(t); setHasHeader(t.length > 1 && t[0].every((c) => isNaN(Number(String(c).replace(/,/g, ''))))); }} disabled={!text.trim()}>Read text</Btn>
                    <label className="text-sm flex items-center gap-2"><input type="file" accept=".txt,text/plain" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} className="text-sm" aria-label="Or open a text file" /></label>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <input type="file" accept={source === 'pdf' ? 'application/pdf,.pdf' : '.xlsx,.xls,.csv,.ods'} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} className="text-sm" aria-label="Choose file" />
                  <p className="text-xs text-muted">{source === 'pdf' ? 'Works best with PDFs that contain a table. Scanned PDFs are read with text recognition (OCR), which is slower: check the preview.' : 'The first row with column names is found automatically.'}</p>
                  {wb && wb.SheetNames.length > 1 && <Field label="Sheet"><Select value={sheet} onChange={(e) => { setSheet(e.target.value); setTable(XLSX.utils.sheet_to_json(wb.Sheets[e.target.value], { header: 1, raw: true, defval: '' }) as any[][]); }}>{wb.SheetNames.map((n) => <option key={n}>{n}</option>)}</Select></Field>}
                </div>
              )}
              {busy && <p role="status" className="mt-3 text-sm text-muted">{busy}</p>}
            </div>
          </Card>

          {table.length > 0 && (
            <Card title="3 · Match the columns" actions={<label className="text-xs flex items-center gap-1.5"><input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />First row has column names</label>}>
              <div className="grid sm:grid-cols-2 gap-3">
                {fields.map((f) => (
                  <Field key={f.k} label={f.label}>
                    <Select className="w-full" value={mapping[f.k] || ''} onChange={(e) => setMapping({ ...mapping, [f.k]: e.target.value })}>
                      <option value="">— not in file —</option>{headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </Select>
                  </Field>
                ))}
              </div>
              <div className="mt-4 grid sm:grid-cols-3 gap-3 border-t border-line pt-4">
                {mode === 'records' && <Field label="Type when the file has none"><Select className="w-full" value={defKind} onChange={(e) => setDefKind(e.target.value as SampleKind)}>{(Object.keys(KIND_LABEL) as SampleKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select></Field>}
                <Field label={mode === 'records' ? 'Date when the file has none' : 'Stock count date'}><Input type="date" value={defDate} onChange={(e) => setDefDate(e.target.value)} /></Field>
                {mode === 'records' && <Field label="Dates are written"><Select className="w-full" value={dateOrder} onChange={(e) => setDateOrder(e.target.value as any)}><option value="DMY">Day/Month/Year</option><option value="MDY">Month/Day/Year</option></Select></Field>}
                {mode === 'records' && <label className="text-sm flex items-center gap-2 sm:col-span-3"><input type="checkbox" checked={addCust} onChange={(e) => setAddCust(e.target.checked)} />Add customers that are not in the Samples customers list yet</label>}
              </div>
              <div className="mt-4"><Btn variant="primary" onClick={preview}>Check rows</Btn></div>
            </Card>
          )}

          {rows && (
            <Card title={`4 · Check and import (${good} of ${rows.length} rows ready)`} actions={<Btn variant="primary" onClick={run} disabled={!good || !!busy}>{busy || `Import ${good} rows`}</Btn>} bodyClass="p-0">
              <div className="overflow-x-auto max-h-[60vh]">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-bg"><tr className="text-left text-xs text-muted border-b border-line">
                    <th className="px-3 py-2"><span className="sr-only">Include</span></th><th className="px-3 py-2 font-medium">Book</th>
                    {mode === 'records' ? <><th className="px-3 py-2 font-medium">Customer</th><th className="px-3 py-2 font-medium">Date</th><th className="px-3 py-2 font-medium">Movement</th></> : <th className="px-3 py-2 font-medium text-right">Stock</th>}
                    <th className="px-3 py-2 font-medium">Check</th>
                  </tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.i} className={cls('border-b border-line/60', r.errors.length && 'bg-bad/5')}>
                        <td className="px-3 py-1.5"><input type="checkbox" checked={r.include && !r.errors.length} disabled={!!r.errors.length} onChange={(e) => setRows(rows.map((x) => (x.i === r.i ? { ...x, include: e.target.checked } : x)))} aria-label={`Include row ${r.i + 1}`} /></td>
                        <td className="px-3 py-1.5">{r.data.title || r.data.code}</td>
                        {mode === 'records' ? <>
                          <td className="px-3 py-1.5">{r.data.cname}</td><td className="px-3 py-1.5 whitespace-nowrap">{r.data.date}</td>
                          <td className="px-3 py-1.5 whitespace-nowrap">{(r.data.parts || []).map((p: any) => `${KIND_LABEL[p.kind as SampleKind]} ${p.qty}`).join(', ')}</td>
                        </> : <td className="px-3 py-1.5 text-right">{r.data.opening ?? ''}</td>}
                        <td className="px-3 py-1.5">{r.errors.map((e) => <Badge key={e} tone="bad">{e}</Badge>)}{!r.errors.length && r.warn.map((w) => <Badge key={w} tone="warn">{w}</Badge>)}{!r.errors.length && !r.warn.length && <Badge tone="ok">OK</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Card title="Tips">
            <ul className="text-sm text-muted list-disc pl-4 flex flex-col gap-1.5">
              <li>A sheet with separate <b>Delivered</b> and <b>Returned</b> columns works: each becomes its own record.</li>
              <li>Books are matched by ISBN/code first, then by title. New titles are added to Books.</li>
              <li>Photos can’t come from Excel or PDF. Add them later on the phone from the record or the book.</li>
              <li>Every import can be undone below.</li>
            </ul>
          </Card>
          <Card title="Past imports" bodyClass="px-4 py-2">
            {history.length ? history.slice(0, 15).map((h) => (
              <div key={h.id} className="flex items-center gap-2 py-2 text-sm border-b border-line/60 last:border-0">
                <span className="flex-1 min-w-0"><span className="block truncate">{h.filename}</span><span className="block text-xs text-muted">{h.row_count} records · {h.uploaded_by_name} · {h.created_at?.slice(0, 10)}</span></span>
                {h.undone ? <Badge>Undone</Badge> : can('samples', 'delete') && <Btn variant="ghost" onClick={() => undo(h)}>Undo</Btn>}
              </div>
            )) : <p className="py-2 text-sm text-muted">No imports yet.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}
