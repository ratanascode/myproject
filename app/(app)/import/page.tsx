'use client';
import Link from 'next/link';
import { confirmDialog } from '@/components/Confirm';
import { toast } from '@/components/Toast';
import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '@/lib/store';
import { db, uid } from '@/lib/db';
import { Badge, Btn, Card, Denied, Empty, Field, Input, PageHeader, Select, Tabs } from '@/components/ui';
import { MONTHS, cls, fmtUSD, rateOn } from '@/lib/utils';
import type { Collection, Customer, ImportRecord, ImportTemplate, Product, Profile, Sale } from '@/lib/types';
import { launchOf, useName } from '@/lib/catalog';

type Kind = 'sales' | 'customers' | 'products';
const FIELDS: Record<Kind, { k: string; label: string; req?: boolean; syn: string[] }[]> = {
  sales: [
    { k: 'invoice_no', label: 'Invoice No.', syn: ['invoice', 'inv', 'invoice no', 'bill', 'doc no', 'លេខវិក្កយបត្រ'] },
    { k: 'date', label: 'Date', req: true, syn: ['date', 'invoice date', 'txn date', 'កាលបរិច្ឆេទ'] },
    { k: 'customer', label: 'Customer', req: true, syn: ['customer', 'client', 'customer name', 'shop', 'អតិថិជន'] },
    { k: 'brand', label: 'Brand', req: true, syn: ['brand', 'supplier', 'principal', 'ម៉ាក'] },
    { k: 'product', label: 'Product', syn: ['product', 'item', 'description', 'product name', 'ផលិតផល'] },
    { k: 'sku', label: 'SKU / Code', syn: ['sku', 'code', 'item code', 'product code'] },
    { k: 'qty', label: 'Quantity', syn: ['qty', 'quantity', 'units', 'បរិមាណ'] },
    { k: 'unit_price', label: 'Unit Price', syn: ['unit price', 'price', 'rate', 'តម្លៃ'] },
    { k: 'amount', label: 'Amount (USD)', syn: ['amount', 'total', 'line total', 'value', 'sales', 'ចំនួនទឹកប្រាក់'] },
    { k: 'cost', label: 'Cost (USD)', syn: ['cost', 'cogs'] },
    { k: 'sales_person', label: 'Sales person (name/email)', syn: ['sales person', 'salesperson', 'rep', 'sales rep', 'staff'] },
  ],
  products: [
    { k: 'brand', label: 'Brand', req: true, syn: ['brand', 'supplier', 'mill', 'ម៉ាក'] },
    { k: 'collection', label: 'Collection', req: true, syn: ['collection', 'book', 'range', 'series', 'sample book'] },
    { k: 'design', label: 'Design', req: true, syn: ['design', 'design name', 'pattern', 'quality', 'article', 'item', 'name', 'product'] },
    { k: 'code', label: 'Design code', syn: ['design code', 'design id', 'material design id', 'sku', 'item code', 'article no', 'code', 'ref'] },
    { k: 'collection_code', label: 'Collection code', syn: ['collection code', 'collection id', 'material collection id', 'collection no'] },
    { k: 'launch', label: 'Launch', syn: ['launch', 'launched', 'launch date', 'introduced', 'release date'] },
    { k: 'colour', label: 'Colour', syn: ['colour', 'color', 'colourway', 'colorway', 'shade', 'ពណ៌'] },
    { k: 'colour_code', label: 'Colour code', syn: ['colour code', 'color code', 'colour no', 'color no', 'shade no'] },
    { k: 'image', label: 'Colour picture (link)', syn: ['image', 'image url', 'picture', 'photo', 'swatch', 'colour image', 'color image', 'image link'] },
    { k: 'use', label: 'Use', syn: ['use', 'usage', 'application', 'type', 'category'] },
    { k: 'width', label: 'Width (cm)', syn: ['width', 'width cm', 'usable width', 'useable width', 'usable width cm', 'width (cm)'] },
    { k: 'composition', label: 'Composition', syn: ['composition', 'content', 'fibre content', 'fiber content', 'material'] },
    { k: 'price', label: 'Price (USD)', syn: ['price', 'unit price', 'selling price', 'rate', 'តម្លៃ'] },
    { k: 'unit', label: 'Unit', syn: ['unit', 'uom'] },
    { k: 'cost', label: 'Cost (USD)', syn: ['cost', 'buying price'] },
  ],
  customers: [
    { k: 'name', label: 'Name', req: true, syn: ['name', 'customer', 'customer name', 'shop'] },
    { k: 'company', label: 'Company', syn: ['company', 'business'] },
    { k: 'contact_person', label: 'Contact person', syn: ['contact person', 'contact', 'contact name', 'attn', 'person in charge'] },
    { k: 'phone', label: 'Phone', syn: ['phone', 'tel', 'mobile'] },
    { k: 'telegram', label: 'Telegram', syn: ['telegram', 'tg'] },
    { k: 'email', label: 'Email', syn: ['email', 'e-mail'] },
    { k: 'address', label: 'Address', syn: ['address', 'location'] },
    { k: 'group_name', label: 'Group / Type', syn: ['group', 'type', 'category', 'segment'] },
    { k: 'payment_terms', label: 'Payment terms', syn: ['payment terms', 'terms'] },
    { k: 'credit_limit', label: 'Credit limit', syn: ['credit limit', 'credit'] },
    { k: 'sales_person', label: 'Sales person (name/email)', syn: ['sales person', 'salesperson', 'rep'] },
    { k: 'tags', label: 'Tags', syn: ['tags'] },
    { k: 'notes', label: 'Notes', syn: ['notes', 'remark', 'remarks'] },
  ],
};

const norm = (s: any) => String(s ?? '').trim().toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ');
const num = (v: any) => { if (v === '' || v == null) return null; if (typeof v === 'number') return v; const n = parseFloat(String(v).replace(/[$,៛\s]|usd/gi, '')); return isNaN(n) ? NaN : n; };

function parseDate(v: any, order: 'DMY' | 'MDY'): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(+v)) return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())).toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = XLSX.SSF.parse_date_code(v); return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`; }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return order === 'DMY' ? valid(y, +m[2], +m[1]) : valid(y, +m[1], +m[2]); }
  const d = new Date(s); return isNaN(+d) ? null : d.toISOString().slice(0, 10);
}
function valid(y: number, mo: number, d: number) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

type Row = { i: number; data: Record<string, any>; errors: string[]; dup?: string; action?: 'skip' | 'overwrite' | 'both'; include: boolean };

export default function ImportPage() {
  const { t, can, me, rates, audit } = useApp();
  const [tab, setTab] = useState('upload');
  const [kind, setKind] = useState<Kind>('sales');
  const [file, setFile] = useState<{ name: string; wb: XLSX.WorkBook } | null>(null);
  const [sheet, setSheet] = useState('');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [templates, setTemplates] = useState<ImportTemplate[]>([]);
  const [dateOrder, setDateOrder] = useState<'DMY' | 'MDY'>('DMY');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [dupAction, setDupAction] = useState<'skip' | 'overwrite' | 'both'>('skip');
  const [history, setHistory] = useState<ImportRecord[]>([]);
  const [busy, setBusy] = useState('');
  const [onlyErr, setOnlyErr] = useState(false);
  const [existing, setExisting] = useState<{ sales: Sale[]; customers: Customer[]; profiles: Profile[] }>({ sales: [], customers: [], profiles: [] });

  const loadMeta = async () => {
    setTemplates(await db.list('import_templates'));
    setHistory((await db.list<ImportRecord>('imports')).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)));
  };
  useEffect(() => { loadMeta(); const k = new URLSearchParams(location.search).get('kind'); if (k === 'products' || k === 'customers' || k === 'sales') setKind(k); }, []);

  const table: any[][] = useMemo(() => {
    if (!file || !sheet) return [];
    return XLSX.utils.sheet_to_json(file.wb.Sheets[sheet], { header: 1, raw: true, defval: '' }) as any[][];
  }, [file, sheet]);
  const headerIdx = useMemo(() => Math.max(0, table.findIndex((r) => r.filter((x) => String(x).trim()).length >= 2)), [table]);
  const headers: string[] = (table[headerIdx] || []).map((h, i) => String(h || `Column ${i + 1}`).trim());

  function autoMap(hs: string[], k: Kind) {
    const m: Record<string, string> = {};
    FIELDS[k].forEach((f) => {
      const hit = hs.find((h) => norm(h) === norm(f.label) || norm(h) === f.k.replace('_', ' ') || f.syn.includes(norm(h)))
        || hs.find((h) => f.syn.some((s) => norm(h).includes(s)));
      if (hit && !Object.values(m).includes(hit)) m[f.k] = hit;
    });
    setMapping(m);
  }

  async function onFile(f: File) {
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
    setFile({ name: f.name, wb }); setSheet(wb.SheetNames[0]); setRows(null);
    const t0 = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }) as any[][];
    const hi = Math.max(0, t0.findIndex((r) => r.filter((x) => String(x).trim()).length >= 2));
    const hs = (t0[hi] || []).map((h, i) => String(h || `Column ${i + 1}`).trim());
    const tpl = templates.find((x) => x.kind === kind && Object.values(x.mapping).every((c) => hs.includes(c)));
    if (tpl) setMapping(tpl.mapping); else autoMap(hs, kind);
  }

  async function preview() {
    const [sales, customers, profiles] = await Promise.all([db.list<Sale>('sales'), db.list<Customer>('customers'), db.list<Profile>('profiles')]);
    const pmeta = { cols: new Map<string, Collection>(), byName: new Map<string, Collection[]>(), designs: new Map<string, Product>(), skus: new Map<string, Product>() };
    if (kind === 'products') {
      const [cs, ps] = await Promise.all([db.list<Collection>('collections').catch(() => [] as Collection[]), db.list<Product>('products')]);
      cs.forEach((c) => { pmeta.cols.set(norm(c.brand) + '|' + norm(c.name), c); pmeta.byName.set(norm(c.name), [...(pmeta.byName.get(norm(c.name)) || []), c]); });
      ps.forEach((p) => { if (p.collection_id) pmeta.designs.set(p.collection_id + '|' + norm(p.name), p); if (p.sku) pmeta.skus.set(norm(p.sku), p); });
      setDupAction('overwrite');
    }
    setExisting({ sales, customers, profiles });
    const col = (f: string) => headers.indexOf(mapping[f]);
    const out: Row[] = [];
    const invKeys = new Set(sales.map((s) => `${norm(s.invoice_no)}|${norm(s.customer_name || customers.find((c) => c.id === s.customer_id)?.name)}|${s.date}`));
    const custKeys = new Map<string, string>();
    customers.forEach((c) => { custKeys.set('n:' + norm(c.name), c.id); if (c.phone) custKeys.set('p:' + c.phone.replace(/\D/g, ''), c.id); });
    const seen = new Set<string>();
    table.slice(headerIdx + 1).forEach((r, i) => {
      if (!r.some((x) => String(x).trim())) return;
      const d: Record<string, any> = {};
      FIELDS[kind].forEach((f) => { const c = col(f.k); d[f.k] = c >= 0 ? r[c] : ''; });
      const errors: string[] = [];
      FIELDS[kind].filter((f) => f.req).forEach((f) => { if (d[f.k] === '' || d[f.k] == null) errors.push(`Missing ${f.label}`); });
      let dup: string | undefined;
      if (kind === 'sales') {
        const pd = parseDate(d.date, dateOrder);
        if (d.date !== '' && !pd) errors.push(`Bad date “${d.date}”`);
        d.date = pd;
        for (const k of ['qty', 'unit_price', 'amount', 'cost']) { const n = num(d[k]); if (Number.isNaN(n)) errors.push(`Bad number in ${k}`); d[k] = Number.isNaN(n) ? null : n; }
        if (d.amount == null && d.qty != null && d.unit_price != null) d.amount = +(d.qty * d.unit_price).toFixed(2);
        if (d.amount == null) errors.push('Missing Amount (or Qty × Price)');
        d.customer = String(d.customer).trim(); d.brand = String(d.brand).trim();
        if (pd && d.invoice_no !== '' && invKeys.has(`${norm(d.invoice_no)}|${norm(d.customer)}|${pd}`)) dup = `Invoice ${d.invoice_no} already exists`;
      } else if (kind === 'products') {
        for (const k of ['brand', 'collection', 'design', 'code', 'collection_code', 'colour', 'colour_code', 'unit', 'image']) d[k] = String(d[k] ?? '').trim();
        d.launch = launchOf(d.launch);
        for (const k of ['price', 'cost']) { const n = num(d[k]); if (Number.isNaN(n)) errors.push(`Bad number in ${k}`); d[k] = Number.isNaN(n) ? null : n; }
        d.use = useName(d.use);
        const ck = norm(d.brand) + '|' + norm(d.collection);
        const col = pmeta.cols.get(ck) || (pmeta.byName.get(norm(d.collection))?.length === 1 ? pmeta.byName.get(norm(d.collection))![0] : undefined);
        if (col && pmeta.designs.has(col.id + '|' + norm(d.design))) dup = 'Design already exists: colours and price will be updated';
        else if (d.code && pmeta.skus.has(norm(d.code))) dup = `Code ${d.code} already exists: it will be updated and put in this collection`;
      } else {
        d.name = String(d.name).trim();
        const n = num(d.credit_limit); if (Number.isNaN(n)) errors.push('Bad credit limit'); d.credit_limit = Number.isNaN(n) ? null : n;
        const ph = String(d.phone || '').replace(/\D/g, '');
        if (custKeys.has('n:' + norm(d.name)) || (ph && custKeys.has('p:' + ph))) dup = 'Customer already exists';
        if (seen.has(norm(d.name))) dup = 'Duplicate inside file'; seen.add(norm(d.name));
      }
      out.push({ i: headerIdx + 2 + i, data: d, errors, dup, include: !errors.length });
    });
    setRows(out);
  }

  async function runImport() {
    if (!rows || !me) return;
    setBusy('Importing…');
    try {
      const { sales, customers, profiles } = existing;
      const importId = uid();
      const created: string[] = []; const backup: any[] = [];
      const findPerson = (v: any) => { const s = norm(v); return s ? profiles.find((p) => norm(p.name) === s || norm(p.email) === s)?.id || null : null; };
      const todo = rows.filter((r) => r.include && !r.errors.length && !(r.dup && (r.action || dupAction) === 'skip'));
      if (kind === 'products') {
        const res = await importCatalog(todo.map((r) => r.data), created, backup);
        await db.insert('imports', { id: importId, filename: file!.name, kind, uploaded_by: me.id, uploaded_by_name: me.name, row_count: todo.length, created_ids: created, backup, created_at: new Date().toISOString() });
        await audit('import', 'products', importId, `${file!.name}: ${res.newCols} new collections, ${res.newDesigns} new designs, ${res.updated} updated`);
        setRows(null); setFile(null); setTab('history'); loadMeta();
        toast(`Imported: ${res.newCols} new collections, ${res.newDesigns} new designs, ${res.updated} designs updated, ${res.colours} colours`, 'ok', { life: 8000 });
        return;
      }
      if (kind === 'customers') {
        const ins: any[] = [];
        for (const r of todo) {
          const d = r.data;
          const row = { name: d.name, company: d.company || '', contact_person: d.contact_person || '', phone: String(d.phone || ''), telegram: d.telegram || '', email: d.email || '', address: d.address || '', group_name: d.group_name || '', payment_terms: d.payment_terms || '', credit_limit: d.credit_limit || 0, assigned_to: findPerson(d.sales_person) || me.id, tags: d.tags ? String(d.tags).split(',').map((x) => x.trim()) : [], notes: d.notes || '' };
          const ex = r.dup && (r.action || dupAction) === 'overwrite' ? customers.find((c) => norm(c.name) === norm(d.name)) : null;
          if (ex) { backup.push({ table: 'customers', row: ex }); await db.update('customers', ex.id, row); }
          else ins.push(row);
        }
        const res = await db.insert('customers', ins); res.forEach((x) => created.push('customers:' + x.id));
      } else {
        const cmap = new Map(customers.map((c) => [norm(c.name), c]));
        const newCust: any[] = [];
        todo.forEach((r) => { const k = norm(r.data.customer); if (!cmap.has(k)) { const c = { id: uid(), name: r.data.customer, assigned_to: findPerson(r.data.sales_person) || me.id, tags: [] } as any; cmap.set(k, c); newCust.push(c); } });
        if (newCust.length) { await db.insert('customers', newCust); newCust.forEach((c) => created.push('customers:' + c.id)); }
        // overwrite: remove old rows of that invoice first
        const overwriteInv = new Set(todo.filter((r) => r.dup && (r.action || dupAction) === 'overwrite').map((r) => `${norm(r.data.invoice_no)}|${norm(r.data.customer)}|${r.data.date}`));
        if (overwriteInv.size) {
          const old = sales.filter((s) => overwriteInv.has(`${norm(s.invoice_no)}|${norm(s.customer_name || customers.find((c) => c.id === s.customer_id)?.name)}|${s.date}`));
          old.forEach((s) => backup.push({ table: 'sales', row: s }));
          await db.remove('sales', old.map((s) => s.id));
        }
        // use the existing spelling of a brand, so "Yarn Pro" and "YARN PRO" stay one brand
        const products = await db.list<any>('products');
        const brandKey = (b: string) => String(b || '').toLowerCase().replace(/[^a-z0-9\u1780-\u17ff]+/g, '');
        const known = new Map<string, string>();
        [...products.map((p) => p.brand), ...sales.map((x) => x.brand)].forEach((b) => { if (b && !known.has(brandKey(b))) known.set(brandKey(b), b); });
        todo.forEach((r) => { const k = brandKey(r.data.brand); if (known.has(k)) r.data.brand = known.get(k); else known.set(k, r.data.brand); });
        const ins = todo.map((r) => {
          const d = r.data; const c = cmap.get(norm(d.customer))!;
          return { invoice_no: String(d.invoice_no || ''), date: d.date, customer_id: c.id, customer_name: c.name, brand: d.brand, product: d.product || '', sku: String(d.sku || ''), qty: d.qty ?? 1, unit_price: d.unit_price ?? d.amount, amount: d.amount, cost: d.cost, sales_person: findPerson(d.sales_person) || c.assigned_to || null, rate: rateOn(rates, d.date), import_id: importId };
        });
        const res = await db.insert('sales', ins); res.forEach((x) => created.push('sales:' + x.id));
      }
      await db.insert('imports', { id: importId, filename: file!.name, kind, uploaded_by: me.id, uploaded_by_name: me.name, row_count: todo.length, created_ids: created, backup, created_at: new Date().toISOString() });
      await audit('import', kind, importId, `${file!.name}: ${todo.length} rows`);
      setRows(null); setFile(null); setTab('history'); loadMeta();
      toast(`Imported ${todo.length} rows`);
    } catch (e: any) { toast('Import failed: ' + (e.message || e), 'bad'); } finally { setBusy(''); }
  }

  async function undo(h: ImportRecord) {
    if (!(await confirmDialog({ title: `Undo import “${h.filename}”?`, message: `This removes the ${h.row_count} rows it added and puts back any rows it overwrote.`, confirmLabel: 'Undo import', danger: true }))) return;
    const by: Record<string, string[]> = {};
    h.created_ids.forEach((x) => { const [tb, id] = x.split(':'); (by[tb] ||= []).push(id); });
    for (const [tb, ids] of Object.entries(by)) await db.remove(tb, ids);
    for (const b of h.backup || []) await db.upsert(b.table, [b.row]);
    await db.update('imports', h.id, { undone: true });
    await audit('undo_import', h.kind, h.id, h.filename);
    loadMeta();
  }

  function sample(k: Kind) {
    const ws = k === 'products'
      ? XLSX.utils.aoa_to_sheet([['Brand', 'Collection', 'Design', 'Design code', 'Colour', 'Colour code', 'Use', 'Width (cm)', 'Composition', 'Price', 'Unit'], ['Acacia Home', 'Bouclé 2026', 'Bouclé Chunky', 'BC-210', 'Charcoal', '01', 'Upholstery', 140, '100% Polyester', 12.5, 'm'], ['Acacia Home', 'Bouclé 2026', 'Bouclé Chunky', 'BC-210', 'Taupe', '02', 'Upholstery', 140, '100% Polyester', 12.5, 'm'], ['Acacia Home', 'Bouclé 2026', 'Bouclé Fine', 'BC-300', 'Olive', '', 'Upholstery', 140, '80% Polyester, 20% Wool', 13.8, 'm'], ['Acacia Home', 'Linen Sheer', 'Linen Voile', '', 'Ivory', '', 'Sheers', 300, '100% Linen', 6.2, 'm']])
      : k === 'sales'
      ? XLSX.utils.aoa_to_sheet([['Invoice No.', 'Date', 'Customer', 'Brand', 'Product', 'SKU', 'Quantity', 'Unit Price', 'Amount', 'Sales Person'], ['INV-2001', '15/01/2026', 'Sokha Mini Mart', 'Angkor Foods', 'Fish Sauce 700ml', 'AF-101', 20, 1.1, 22, 'Dara'], ['INV-2001', '15/01/2026', 'Sokha Mini Mart', 'Sun Paper', 'Toilet Roll 10-pack', 'SP-602', 10, 3.9, 39, 'Dara']])
      : XLSX.utils.aoa_to_sheet([['Name', 'Company', 'Contact Person', 'Phone', 'Telegram', 'Email', 'Address', 'Group', 'Payment Terms', 'Credit Limit', 'Sales Person', 'Tags', 'Notes'], ['Sokha Mini Mart', 'Sokha Co., Ltd.', 'Ms. Sokha', '012 345 678', '@sokhamart', '', 'Phnom Penh', 'Mini Mart', 'Net 15', 1000, 'Dara', 'VIP', '']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, k); XLSX.writeFile(wb, `sample_${k}.xlsx`);
  }

  if (!can('import')) return <Denied />;
  const shown = rows ? rows.filter((r) => !onlyErr || r.errors.length || r.dup) : [];
  const nErr = rows?.filter((r) => r.errors.length).length || 0, nDup = rows?.filter((r) => r.dup).length || 0;

  return (
    <div>
      <PageHeader title={t('import')} subtitle="Excel (.xlsx) or CSV · sales records, customers and your price list" actions={<><Link href="/import/pdf"><Btn variant="primary">⤒ Quotes & invoices from PDF</Btn></Link><Btn onClick={() => sample('products')}>Sample: price list</Btn><Btn onClick={() => sample('sales')}>Sample: sales</Btn><Btn onClick={() => sample('customers')}>Sample: customers</Btn></>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'upload', label: 'Upload' }, { id: 'history', label: `Import history (${history.length})` }, { id: 'data', label: 'Sales by brand / month' }]} />

      {tab === 'upload' && (
        <div className="space-y-4">
          <Card title="1 · Choose file">
            <div className="flex flex-wrap gap-3 items-end">
              <Field label="Data type"><Select value={kind} onChange={(e) => { setKind(e.target.value as Kind); setRows(null); if (headers.length) autoMap(headers, e.target.value as Kind); }}><option value="sales">Sales records</option><option value="customers">Customers</option><option value="products">Price list (collections, designs, colours)</option></Select></Field>
              <Field label="File"><input type="file" accept=".xlsx,.xls,.csv" className="text-sm" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} /></Field>
              {file && file.wb.SheetNames.length > 1 && <Field label="Sheet"><Select value={sheet} onChange={(e) => setSheet(e.target.value)}>{file.wb.SheetNames.map((s) => <option key={s}>{s}</option>)}</Select></Field>}
              {kind === 'sales' && <Field label="Date format in file"><Select value={dateOrder} onChange={(e) => setDateOrder(e.target.value as any)}><option value="DMY">DD/MM/YYYY</option><option value="MDY">MM/DD/YYYY</option></Select></Field>}
            </div>
          </Card>

          {file && (
            <Card title="2 · Match columns" actions={<>
              <Select value="" onChange={(e) => { const tp = templates.find((x) => x.id === e.target.value); if (tp) setMapping(tp.mapping); }}>
                <option value="">Load template…</option>{templates.filter((x) => x.kind === kind).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
              <Btn onClick={async () => { const n = prompt('Template name'); if (!n) return; await db.insert('import_templates', { name: n, kind, mapping }); loadMeta(); }}>Save as template</Btn>
            </>}>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {FIELDS[kind].map((f) => (
                  <Field key={f.k} label={<span>{f.label}{f.req && <span className="text-bad"> *</span>}</span>}>
                    <Select className="w-full" value={mapping[f.k] || ''} onChange={(e) => setMapping({ ...mapping, [f.k]: e.target.value })}>
                      <option value="">— not in file —</option>{headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </Select>
                  </Field>
                ))}
              </div>
              <div className="mt-4 flex justify-between items-center gap-2">
                <span className="text-xs text-muted">{table.length - headerIdx - 1} data rows found · header on row {headerIdx + 1}</span>
                <Btn variant="primary" onClick={preview}>Preview →</Btn>
              </div>
            </Card>
          )}

          {rows && (
            <Card title={<span className="flex gap-2 items-center">3 · Preview <Badge>{rows.length} rows</Badge>{nErr > 0 && <Badge tone="bad">{nErr} errors</Badge>}{nDup > 0 && <Badge tone="warn">{nDup} duplicates</Badge>}</span>}
              actions={<label className="text-xs flex gap-1 items-center"><input type="checkbox" checked={onlyErr} onChange={(e) => setOnlyErr(e.target.checked)} />Only problems</label>}>
              {nDup > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2 text-sm rounded-md border border-warn/40 bg-warn/5 p-2">
                  Duplicates ({kind === 'sales' ? 'same invoice no. + customer + date' : kind === 'products' ? 'same design in the same collection; “overwrite” updates it' : 'same name or phone'}):
                  {(['skip', 'overwrite', 'both'] as const).map((a) => <label key={a} className="flex items-center gap-1"><input type="radio" checked={dupAction === a} onChange={() => setDupAction(a)} />{a === 'both' ? 'keep both' : a}</label>)}
                  <span className="text-xs text-muted">(can be changed per row)</span>
                </div>
              )}
              <div className="overflow-auto max-h-[60vh] rounded border border-line">
                <table className="tbl">
                  <thead><tr><th /><th>Row</th>{FIELDS[kind].filter((f) => mapping[f.k]).map((f) => <th key={f.k}>{f.label}</th>)}<th>Issues</th></tr></thead>
                  <tbody>
                    {shown.slice(0, 500).map((r) => (
                      <tr key={r.i} className={cls(r.errors.length && 'bg-bad/5', !r.errors.length && r.dup && 'bg-warn/5')}>
                        <td><input type="checkbox" disabled={!!r.errors.length} checked={r.include} onChange={(e) => setRows(rows.map((x) => x.i === r.i ? { ...x, include: e.target.checked } : x))} /></td>
                        <td className="text-muted">{r.i}</td>
                        {FIELDS[kind].filter((f) => mapping[f.k]).map((f) => <td key={f.k} className={['qty', 'unit_price', 'amount', 'cost', 'credit_limit'].includes(f.k) ? 'num' : ''}>{String(r.data[f.k] ?? '')}</td>)}
                        <td className="text-xs">
                          {r.errors.map((e) => <div key={e} className="text-bad">{e}</div>)}
                          {r.dup && <div className="text-warn flex items-center gap-1">{r.dup}
                            <select className="bg-bg border border-line rounded text-xs" value={r.action || dupAction} onChange={(e) => setRows(rows.map((x) => x.i === r.i ? { ...x, action: e.target.value as any } : x))}>
                              <option value="skip">skip</option><option value="overwrite">overwrite</option><option value="both">keep both</option>
                            </select></div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {shown.length > 500 && <p className="p-2 text-xs text-muted">Showing first 500 rows.</p>}
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <Btn onClick={() => setRows(null)}>{t('cancel')}</Btn>
                <Btn variant="primary" disabled={!!busy} onClick={runImport}>{busy || `Import ${rows.filter((r) => r.include && !r.errors.length && !(r.dup && (r.action || dupAction) === 'skip')).length} rows`}</Btn>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="overflow-x-auto surface">
          <table className="tbl">
            <thead><tr><th>{t('date')}</th><th>File</th><th>Type</th><th>Uploaded by</th><th className="num">Rows</th><th /></tr></thead>
            <tbody>{history.map((h) => (
              <tr key={h.id}>
                <td className="whitespace-nowrap">{new Date(h.created_at).toLocaleString()}</td><td>{h.filename}</td><td>{h.kind}</td><td>{h.uploaded_by_name}</td><td className="num">{h.row_count}</td>
                <td className="text-right">{h.undone ? <Badge>undone</Badge> : can('import', 'delete') && <Btn variant="danger" onClick={() => undo(h)}>Undo import</Btn>}</td>
              </tr>))}</tbody>
          </table>
          {!history.length && <Empty action={<Btn onClick={() => setTab('upload')}>Upload a file</Btn>}>No imports yet. Files you upload are listed here, and you can undo any of them.</Empty>}
        </div>
      )}

      {tab === 'data' && <BrandMonth />}
    </div>
  );
}

function BrandMonth() {
  const { money } = useApp();
  const [sales, setSales] = useState<Sale[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  useEffect(() => { db.list<Sale>('sales').then(setSales); }, []);
  const years = Array.from(new Set(sales.map((s) => +s.date.slice(0, 4)))).sort();
  const ys = sales.filter((s) => s.date.startsWith(String(year)));
  const brands = Array.from(new Set(ys.map((s) => s.brand))).sort();
  const cell = (b: string | null, m: number | null) => ys.filter((s) => (!b || s.brand === b) && (!m || +s.date.slice(5, 7) === m)).reduce((a, s) => a + s.amount, 0);
  return (
    <div>
      <Select value={year} onChange={(e) => setYear(+e.target.value)} className="mb-3">{years.map((y) => <option key={y}>{y}</option>)}</Select>
      <div className="overflow-x-auto surface">
        <table className="tbl"><thead><tr><th>Brand</th>{MONTHS.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">Total</th></tr></thead>
          <tbody>
            {brands.map((b) => <tr key={b}><td className="whitespace-nowrap">{b}</td>{MONTHS.map((_, i) => <td key={i} className="num">{cell(b, i + 1) ? fmtUSD(cell(b, i + 1)).replace('.00', '') : ''}</td>)}<td className="num font-medium">{money(cell(b, null))}</td></tr>)}
            <tr className="font-medium"><td>Total</td>{MONTHS.map((_, i) => <td key={i} className="num">{fmtUSD(cell(null, i + 1)).replace('.00', '')}</td>)}<td className="num">{money(cell(null, null))}</td></tr>
          </tbody></table>
      </div>
    </div>
  );
}


/**
 * Price list rows → collections and designs (colours collected inside each design).
 * A collection's price is the price most of its designs have; designs with another price keep their own.
 */
async function importCatalog(rows: Record<string, any>[], created: string[], backup: any[]) {
  const [cols, prods] = await Promise.all([db.list<Collection>('collections'), db.list<Product>('products')]);
  const colBy = new Map(cols.map((c) => [norm(c.brand) + '|' + norm(c.name), c]));
  // the same collection name under a differently spelled brand ("Fibre Guard" / "FibreGuard") counts as the same collection
  const byName = new Map<string, Collection[]>(); cols.forEach((c) => byName.set(norm(c.name), [...(byName.get(norm(c.name)) || []), c]));
  const desBy = new Map(prods.filter((p) => p.collection_id).map((p) => [p.collection_id + '|' + norm(p.name), p]));
  const bySku = new Map(prods.filter((p) => p.sku).map((p) => [norm(p.sku), p]));
  const first = (xs: string[]) => xs.filter(Boolean).sort()[0] || null;
  const mode = <T,>(xs: T[]) => { const m = new Map<T, number>(); xs.forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return Array.from(m).sort((a, b) => b[1] - a[1])[0]?.[0]; };
  // group rows: collection → design
  const groups = new Map<string, { brand: string; name: string; designs: Map<string, Record<string, any>[]> }>();
  rows.forEach((r) => {
    const ck = norm(r.brand) + '|' + norm(r.collection);
    const g = groups.get(ck) || { brand: r.brand, name: r.collection, designs: new Map() };
    const dk = norm(r.design); g.designs.set(dk, [...(g.designs.get(dk) || []), r]); groups.set(ck, g);
  });
  const now = new Date().toISOString();
  const newCols: any[] = [], newDesigns: any[] = [];
  let updated = 0, colours = 0;
  for (const [ck, g] of Array.from(groups)) {
    const all = Array.from(g.designs.values()).flat();
    let col = colBy.get(ck) || (byName.get(norm(g.name))?.length === 1 ? byName.get(norm(g.name))![0] : undefined);
    if (!col) {
      const designPrices = Array.from(g.designs.values()).map((rs) => mode(rs.map((r) => r.price).filter((x) => x != null)));
      col = { id: uid(), brand: g.brand, name: g.name, code: mode(all.map((r) => r.collection_code).filter(Boolean)) || null, launched: first(all.map((r) => r.launch)), price: mode(designPrices.filter((x) => x != null)) ?? null, use: mode(all.map((r) => r.use).filter(Boolean)) || null, unit: mode(all.map((r) => r.unit).filter(Boolean)) || 'm', active: true, created_at: now } as Collection;
      newCols.push(col); colBy.set(ck, col); created.push('collections:' + col.id);
    } else {
      // fill in the code and launch date if the collection didn't have them
      const code = mode(all.map((r) => r.collection_code).filter(Boolean)) as string | undefined, launched = first(all.map((r) => r.launch));
      const patch: any = {};
      if (code && !col.code) patch.code = code;
      if (launched && !col.launched) patch.launched = launched;
      if (Object.keys(patch).length) { backup.push({ table: 'collections', row: col }); await db.update('collections', col.id, patch); Object.assign(col, patch); }
    }
    for (const [dk, rs] of Array.from(g.designs)) {
      const cs = rs.filter((r) => r.colour).map((r) => ({ name: r.colour, ...(r.colour_code ? { code: String(r.colour_code) } : {}), ...(/^https?:\/\//i.test(r.image || '') ? { image: r.image } : {}) }));
      const price = mode(rs.map((r) => r.price).filter((x) => x != null)) as number | undefined;
      const use = mode(rs.map((r) => r.use).filter(Boolean)) as string | undefined;
      const code = rs.find((r) => r.code)?.code as string | undefined;
      const width = mode(rs.map((r) => (r.width === '' || r.width == null ? null : Number(String(r.width).replace(/[^0-9.]/g, '')))).filter((x) => x != null && !isNaN(x as number) && (x as number) > 0)) as number | undefined;
      const composition = mode(rs.map((r) => String(r.composition ?? '').trim()).filter(Boolean)) as string | undefined;
      // the same design already in this collection, or the same code anywhere (e.g. added before collections existed)
      const ex = desBy.get(col.id + '|' + dk) || (code ? bySku.get(norm(code)) : undefined);
      if (ex) {
        const have = new Set((ex.colours || []).map((c) => norm(c.name)));
        const add = cs.filter((c) => !have.has(norm(c.name)));
        // colours already there get the file's picture when they have none (or a different one)
        const pic = new Map(cs.filter((c) => c.image).map((c) => [norm(c.name), c.image!]));
        const kept = (ex.colours || []).map((c) => (pic.get(norm(c.name)) && pic.get(norm(c.name)) !== c.image ? { ...c, image: pic.get(norm(c.name)) } : c));
        const patch: any = { colours: [...kept, ...add], updated_at: now };
        if (price != null) { patch.price = price; patch.price_own = price !== col.price; }
        if (code && !ex.sku) patch.sku = code;
        if (width != null && width !== ex.width_cm) patch.width_cm = width;
        if (composition && composition !== ex.composition) patch.composition = composition;
        if (ex.collection_id !== col.id) { patch.collection_id = col.id; patch.name = rs[0].design; patch.brand = col.brand; if (use) patch.use = use !== col.use ? use : null; }
        backup.push({ table: 'products', row: ex });
        await db.update('products', ex.id, patch);
        if (price != null && price !== ex.price) await db.insert('price_history', { product_id: ex.id, sku: ex.sku, old_price: ex.price, new_price: price, changed_at: now }).catch(() => {});
        updated++; colours += add.length;
      } else {
        const seen = new Set<string>(); const uniq = cs.filter((c) => (seen.has(norm(c.name)) ? false : (seen.add(norm(c.name)), true)));
        const d = { id: uid(), brand: col.brand, collection_id: col.id, sku: rs.find((r) => r.code)?.code || '', name: rs[0].design, colours: uniq, use: use && use !== col.use ? use : null,
          unit: rs.find((r) => r.unit)?.unit || col.unit || '', price: price ?? col.price ?? 0, price_own: price != null && price !== col.price, cost: rs.find((r) => r.cost != null)?.cost ?? null, active: true, updated_at: now,
          ...(width != null ? { width_cm: width } : {}), ...(composition ? { composition } : {}) };
        newDesigns.push(d); desBy.set(col.id + '|' + dk, d as any); created.push('products:' + d.id); colours += uniq.length;
      }
    }
  }
  if (newCols.length) await db.insert('collections', newCols);
  if (newDesigns.length) await db.insert('products', newDesigns);
  return { newCols: newCols.length, newDesigns: newDesigns.length, updated, colours };
}
