'use client';
import { useEffect, useMemo, useState } from 'react';
import type * as XLSXNS from 'xlsx';
// the Excel reader loads only when a file is read or made
let XLSX: typeof XLSXNS;
const loadXLSX = async () => { if (!XLSX) { const m: any = await import('xlsx'); XLSX = m.default?.utils ? m.default : m; } return XLSX; };
import { db, uid } from '@/lib/db';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Badge, Btn, Modal } from './ui';
import { toast } from './Toast';
import { KIND, useSamples } from './Samples';
import type { Collection, Customer, Profile, Sample, SampleKind, SampleStock } from '@/lib/types';
import { customerKey, customerResolver, loadMerges, type CustomerMerge } from '@/lib/customers';

/**
 * Import sample stock and samples given, from Excel or CSV.
 * Every sheet is read; a sheet with a Customer column is "samples given", a sheet with a stock column is "stock".
 *   Stock:  Brand · Collection · Type (book / hanger) · In stock · Warn at
 *   Given:  Date · Customer · Brand · Collection · Type · Quantity · Return by · Status · Note · Given by
 * Collections and customers that don't exist yet are added. Stock counts are set to the file's numbers
 * (samples given do not take anything out of stock: the file's stock is what is left now).
 * The import can be undone in Data Import → Import history.
 */

const norm = (s: any) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
const SYN: Record<string, string[]> = {
  date: ['date', 'given on', 'given', 'delivered on', 'date delivered'],
  customer: ['customer', 'customer name', 'company', 'company name', 'client', 'shop'],
  brand: ['brand', 'supplier', 'brand name'],
  collection: ['collection', 'collection name', 'book', 'book title', 'sample book', 'title', 'item'],
  kind: ['type', 'kind', 'sample type', 'book or hanger'],
  stock: ['in stock', 'stock', 'remaining', 'balance', 'on hand', 'stock remaining', 'remain'],
  low: ['warn at', 'low at', 'low stock', 'minimum', 'min'],
  qty: ['quantity', 'qty', 'pcs', 'copies'],
  return_by: ['return by', 'return date', 'due'],
  status: ['status'],
  note: ['note', 'notes', 'remark', 'remarks'],
  by: ['given by', 'by', 'recorded by', 'staff', 'sales person'],
};
function mapHeaders(head: any[]) {
  const m: Record<string, number> = {};
  const h = head.map(norm);
  for (const [k, syn] of Object.entries(SYN)) {
    const i = syn.map(norm).map((s) => h.indexOf(s)).find((i) => i >= 0);
    if (i != null && !Object.values(m).includes(i)) m[k] = i;
  }
  return m;
}
const kindOf = (v: any, name = ''): SampleKind => (/hanger/i.test(String(v ?? '')) || (!v && /hanger/i.test(name)) ? 'hanger' : 'book');
const cleanName = (s: string) => s.replace(/\s*\((sample )?(book|hanger)s?\)\s*$/i, '').trim();
function toDate(v: any): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null; }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s); return isNaN(+d) ? null : d.toISOString().slice(0, 10);
}

type StockRow = { brand: string; collection: string; kind: SampleKind; stock: number; low?: number };
type GivenRow = { date: string; customer: string; brand: string; collection: string; kind: SampleKind; qty: number; return_by: string | null; status: Sample['status']; note: string; by: string };
type Parsed = { stock: StockRow[]; given: GivenRow[]; skipped: string[]; sheets: string[] };

function parse(wb: XLSXNS.WorkBook): Parsed {
  const out: Parsed = { stock: [], given: [], skipped: [], sheets: [] };
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    const hi = rows.findIndex((r) => { const m = mapHeaders(r); return m.collection != null && (m.customer != null || m.stock != null); });
    if (hi < 0) continue;
    const m = mapHeaders(rows[hi]);
    const isGiven = m.customer != null;
    out.sheets.push(`${name} (${isGiven ? 'samples given' : 'stock'})`);
    const g = (r: any[], k: string) => (m[k] == null ? '' : r[m[k]]);
    rows.slice(hi + 1).forEach((r, i) => {
      const raw = String(g(r, 'collection') ?? '').trim();
      if (!raw || r.every((c) => c === '' || c == null)) return;
      const kind = kindOf(g(r, 'kind'), raw), collection = cleanName(raw), brand = String(g(r, 'brand') ?? '').trim();
      const line = `${name} row ${hi + i + 2}`;
      if (!isGiven) {
        const n = Number(String(g(r, 'stock')).replace(/,/g, ''));
        if (String(g(r, 'stock')).trim() === '' || isNaN(n)) { out.skipped.push(`${line}: no stock number`); return; }
        const low = Number(g(r, 'low'));
        out.stock.push({ brand, collection, kind, stock: Math.max(0, Math.round(n)), low: String(g(r, 'low')).trim() !== '' && !isNaN(low) ? low : undefined });
      } else {
        const customer = String(g(r, 'customer') ?? '').trim();
        if (!customer) { out.skipped.push(`${line}: no customer`); return; }
        const st = String(g(r, 'status') ?? '').toLowerCase();
        out.given.push({ date: toDate(g(r, 'date')) || new Date().toISOString().slice(0, 10), customer, brand, collection, kind,
          qty: Math.max(1, Math.round(Number(g(r, 'qty')) || 1)), return_by: toDate(g(r, 'return_by')),
          status: /return/.test(st) ? 'returned' : /lost/.test(st) ? 'lost' : 'out', note: String(g(r, 'note') ?? '').trim(), by: String(g(r, 'by') ?? '').trim() });
      }
    });
  }
  return out;
}

export function SampleImport({ onClose }: { onClose: () => void }) {
  const { me, audit, can } = useApp();
  const { customers, collections, profiles } = useData(['customers', 'collections', 'profiles']) as { customers: Customer[]; collections: Collection[]; profiles: Profile[] };
  const { samples, stock } = useSamples();
  const [file, setFile] = useState<File | null>(null);
  const [p, setP] = useState<Parsed | null>(null);
  const [addCust, setAddCust] = useState(true);
  const [merges, setMerges] = useState<CustomerMerge[]>([]);
  useEffect(() => { loadMerges().then(setMerges).catch(() => {}); }, []);
  const [busy, setBusy] = useState('');

  async function open(f: File) {
    setFile(f);
    try { await loadXLSX(); setP(parse(XLSX.read(await f.arrayBuffer(), { cellDates: true }))); } catch (e: any) { toast('Could not read the file: ' + (e?.message || e), 'bad'); }
  }

  // match collections by brand + name, then by name alone when only one collection has that name
  const plan = useMemo(() => {
    if (!p) return null;
    const byBN = new Map(collections.map((c) => [norm(c.brand) + '|' + norm(c.name), c]));
    const byN = new Map<string, Collection[]>(); collections.forEach((c) => byN.set(norm(c.name), [...(byN.get(norm(c.name)) || []), c]));
    const brandOf = new Map<string, string>(); p.stock.forEach((s) => s.brand && !brandOf.has(norm(s.collection)) && brandOf.set(norm(s.collection), s.brand));
    const newCols = new Map<string, { brand: string; name: string }>();
    const colKey = (brand: string, name: string) => {
      const b = brand || brandOf.get(norm(name)) || '';
      const ex = (b && byBN.get(norm(b) + '|' + norm(name))) || (byN.get(norm(name))?.length === 1 ? byN.get(norm(name))![0] : undefined);
      if (ex) return 'id:' + ex.id;
      const k = norm(b || 'No brand') + '|' + norm(name);
      if (!newCols.has(k)) newCols.set(k, { brand: b || 'No brand', name });
      return 'new:' + k;
    };
    // same name rules as every import: case, spaces, "Co., Ltd." and merged-away names all find the existing customer
    const R = customerResolver(customers, merges);
    const newCust = new Map<string, string>();
    p.given.forEach((g) => { if (!R.find(g.customer) && !newCust.has(customerKey(g.customer))) newCust.set(customerKey(g.customer), g.customer.trim().replace(/\s+/g, ' ')); });
    const stockRows = p.stock.map((s) => ({ ...s, col: colKey(s.brand, s.collection) }));
    const givenRows = p.given.map((g) => ({ ...g, col: colKey(g.brand, g.collection), cust: R.find(g.customer)?.id || (addCust ? 'new:' + customerKey(g.customer) : '') }));
    return { stockRows, givenRows, newCols, newCust, skippedNoCust: givenRows.filter((g) => !g.cust).length };
  }, [p, collections, customers, addCust, merges]);

  async function run() {
    if (!plan || !me) return;
    if (plan.newCols.size && !can('products', 'create')) { toast(`${plan.newCols.size} collections are new, and adding collections needs the Products “create” permission. Ask the admin to import this file.`, 'bad', { life: 8000 }); return; }
    if (addCust && plan.newCust.size && !can('customers', 'create')) { toast('Adding new customers needs the Customers “create” permission. Untick “Add customers” or ask the admin.', 'bad', { life: 8000 }); return; }
    const created: string[] = []; const backup: any[] = [];
    try {
      setBusy('Adding collections…');
      const colId = new Map<string, string>();
      const cRows = [...plan.newCols].map(([k, c]) => { const id = uid(); colId.set('new:' + k, id); created.push('collections:' + id); return { id, brand: c.brand, name: c.name, active: true }; });
      if (cRows.length) await db.insert('collections', cRows);
      const col = (k: string) => (k.startsWith('id:') ? k.slice(3) : colId.get(k)!);

      setBusy('Adding customers…');
      const custId = new Map<string, string>();
      const nRows = addCust ? [...plan.newCust].map(([k, name]) => { const id = uid(); custId.set('new:' + k, id); created.push('customers:' + id); return { id, name, notes: 'Added by the samples import' }; }) : [];
      if (nRows.length) await db.insert('customers', nRows);
      const cust = (k: string) => (k.startsWith('new:') ? custId.get(k) : k);

      setBusy('Setting stock…');
      const stockId = new Map<string, string>(); const sNew: any[] = [];
      const find = (kind: SampleKind, c: string) => stock.find((x) => x.kind === kind && x.collection_id === c && !x.product_id);
      const merged = new Map<string, StockRow & { col: string }>();
      plan.stockRows.forEach((s) => { const k = s.kind + '|' + col(s.col); const ex = merged.get(k); merged.set(k, ex ? { ...ex, stock: ex.stock + s.stock } : s); });
      for (const s of merged.values()) {
        const c = col(s.col), ex = find(s.kind, c);
        if (ex) {
          stockId.set(s.kind + '|' + c, ex.id);
          if (ex.in_stock !== s.stock || (s.low != null && s.low !== ex.low_at)) { backup.push({ table: 'sample_stock', row: ex }); await db.update('sample_stock', ex.id, { in_stock: s.stock, ...(s.low != null ? { low_at: s.low } : {}) }); }
        } else { const id = uid(); stockId.set(s.kind + '|' + c, id); created.push('sample_stock:' + id); sNew.push({ id, kind: s.kind, collection_id: c, product_id: null, in_stock: s.stock, low_at: s.low ?? 1 }); }
      }
      if (sNew.length) await db.insert('sample_stock', sNew);

      setBusy('Adding samples given…');
      const staff = new Map<string, string>(); profiles.forEach((x) => { if (x.name) staff.set(norm(x.name), x.id); if (x.name) staff.set(norm(x.name.split(' ')[0]), x.id); if (x.email) staff.set(norm(x.email.split('@')[0]), x.id); });
      const seen = new Set(samples.map((s) => [s.customer_id, s.collection_id, s.kind, s.given_on, s.qty].join('|')));
      const gRows: any[] = []; let dup = 0;
      for (const g of plan.givenRows) {
        const c = col(g.col), cu = g.cust && cust(g.cust);
        if (!cu) continue;
        const sig = [cu, c, g.kind, g.date, g.qty].join('|');
        if (seen.has(sig)) { dup++; continue; }
        const id = uid(); created.push('samples:' + id);
        const by = g.by ? staff.get(norm(g.by)) : undefined;
        gRows.push({ id, stock_id: stockId.get(g.kind + '|' + c) || find(g.kind, c)?.id || null, kind: g.kind, collection_id: c, product_id: null, customer_id: cu, qty: g.qty, given_on: g.date,
          given_by: by || null, return_by: g.return_by, status: g.status, returned_on: null, note: [g.note, g.by && !by && !g.note.toLowerCase().includes(g.by.toLowerCase()) ? `by ${g.by}` : ''].filter(Boolean).join(' · ') });
      }
      if (gRows.length) await db.insert('samples', gRows);

      const importId = uid();
      await db.insert('imports', { id: importId, filename: file!.name, kind: 'samples', uploaded_by: me.id, uploaded_by_name: me.name, row_count: gRows.length + merged.size, created_ids: created, backup, created_at: new Date().toISOString() })
        .catch(() => toast('Imported, but this account can’t save import history, so it can’t be undone from Data Import.', 'info', { life: 8000 }));
      await audit('import', 'samples', importId, `${file!.name}: ${merged.size} stock lines, ${gRows.length} samples given, ${cRows.length} new collections, ${nRows.length} new customers`);
      toast(`Imported: ${merged.size} stock lines · ${gRows.length} samples given${dup ? ` (${dup} already there, skipped)` : ''} · ${cRows.length} new collections · ${nRows.length} new customers`, 'ok', { life: 10000 });
      onClose();
    } catch (e: any) {
      toast(`Import stopped: ${e?.message || e}. ${created.length ? 'Undo what was added in Data Import → Import history, or ask the admin.' : ''}`, 'bad', { life: 10000 });
    } finally { setBusy(''); }
  }

  async function template() {
    await loadXLSX();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Brand', 'Collection', 'Type', 'In stock', 'Warn at'], ['Acacia', 'Capsule', 'Sample book', 12, 2], ['Acacia', 'Festival', 'Hanger', 4, 1]]), 'Stock');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Date', 'Customer', 'Brand', 'Collection', 'Type', 'Quantity', 'Return by', 'Note', 'Given by'], ['2026-11-03', 'TCH Curtain', 'Acacia', 'Capsule', 'Sample book', 1, '', 'Visit', 'Ratana']]), 'Samples given');
    XLSX.writeFile(wb, 'samples_import_template.xlsx');
  }

  const g = plan?.givenRows || [];
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Import samples" wide
      footer={<><Btn onClick={onClose} disabled={!!busy}>Cancel</Btn><Btn variant="primary" onClick={run} disabled={!plan || !!busy || (!plan.stockRows.length && !g.length)}>{busy || 'Import'}</Btn></>}>
      <div className="space-y-4 text-sm">
        <p className="text-muted">An Excel file with a <b>Stock</b> sheet (Brand, Collection, Type, In stock) and/or a <b>Samples given</b> sheet (Date, Customer, Brand, Collection, Type, Quantity, Note). Stock is set to the numbers in the file. <button type="button" className="underline" onClick={template}>Download a template</button></p>
        <input type="file" accept=".xlsx,.xls,.csv,.ods" aria-label="Choose file" onChange={(e) => e.target.files?.[0] && open(e.target.files[0])} />
        {p && plan && <>
          <p className="text-muted">Read: {p.sheets.join(' · ') || 'no sheet with a Collection column and a Customer or Stock column'}</p>
          {!p.stock.length && <p className="rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-bad">This file has no <b>Stock</b> sheet (Brand, Collection, Type, In stock), so stock counts won’t change.{p.skipped.some((x) => x.endsWith('no customer')) ? ' It looks like the earlier file made for the old Samples page: use Samples_Nov_2026_for_fabric_samples.xlsx instead.' : ''}</p>}
          <ul className="grid sm:grid-cols-2 gap-2">
            <li className="surface px-3 py-2"><b className="display text-lg">{plan.stockRows.length}</b> stock lines <span className="text-muted">({plan.stockRows.filter((s) => s.kind === 'book').length} books, {plan.stockRows.filter((s) => s.kind === 'hanger').length} hangers · {plan.stockRows.reduce((a, s) => a + s.stock, 0)} pieces)</span></li>
            <li className="surface px-3 py-2"><b className="display text-lg">{g.length - plan.skippedNoCust}</b> samples given <span className="text-muted">to {new Set(g.map((x) => norm(x.customer))).size} customers</span></li>
            <li className="surface px-3 py-2"><b className="display text-lg">{plan.newCols.size}</b> new collections <span className="text-muted">({collections.length ? 'the rest match your collections' : 'you have no collections yet'})</span></li>
            <li className="surface px-3 py-2"><b className="display text-lg">{plan.newCust.size}</b> customers not in Customers yet</li>
          </ul>
          {plan.newCust.size > 0 && <label className="flex items-center gap-2"><input type="checkbox" checked={addCust} onChange={(e) => setAddCust(e.target.checked)} />Add them to Customers {!addCust && plan.skippedNoCust > 0 && <Badge tone="warn">{plan.skippedNoCust} samples will be skipped</Badge>}</label>}
          {plan.newCols.size > 0 && <details><summary className="cursor-pointer">New collections ({plan.newCols.size})</summary><p className="mt-1 text-muted">{[...plan.newCols.values()].map((c) => `${c.brand} · ${c.name}`).join(', ')}</p></details>}
          {plan.newCust.size > 0 && <details><summary className="cursor-pointer">New customers ({plan.newCust.size})</summary><p className="mt-1 text-muted">{[...plan.newCust.values()].join(', ')}</p></details>}
          {p.skipped.length > 0 && <details><summary className="cursor-pointer">Rows skipped ({p.skipped.length})</summary><p className="mt-1 text-muted">{p.skipped.slice(0, 50).join(' · ')}</p></details>}
          <p className="text-xs text-muted">Samples given don’t take anything out of stock here: the stock numbers are what is left now. Samples already recorded (same customer, collection, type, date and quantity) are skipped. You can undo this import in Data Import → Import history. {KIND.book}s and {KIND.hanger.toLowerCase()}s are told apart by the Type column.</p>
        </>}
      </div>
    </Modal>
  );
}
