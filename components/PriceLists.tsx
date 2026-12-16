'use client';
import { useState } from 'react';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { toast } from '@/components/Toast';
import { confirmDialog } from '@/components/Confirm';
import { Badge, Btn, Card, Field, Input, Modal, Select } from '@/components/ui';
import { FIELDS, SYMBOLS, findHeader, fmtPrice, toItems, type Field as Col } from '@/lib/priceLists';
import type { PriceList } from '@/lib/types';

type Counts = Record<string, { n: number; at?: string }>;

/**
 * Stock & Price → Price lists: one list per country, in its own currency. Each branch uploads its own
 * (Excel, CSV or PDF); Cambodia can use the product list prices instead.
 */
export function PriceLists({ lists, counts, manage, canUpload, onChanged }: {
  lists: PriceList[]; counts: Counts;
  /** add countries and change their details (Admin, or may edit products) */
  manage: boolean;
  /** may upload this country's list */
  canUpload: (l: PriceList) => boolean;
  onChanged: () => void;
}) {
  const [edit, setEdit] = useState<Partial<PriceList> | null>(null);
  const [upload, setUpload] = useState<PriceList | null>(null);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted max-w-3xl">Each country has its own price list, in its own currency. Upload the list from Excel, CSV or PDF; it replaces that country&apos;s old prices. A design is matched by its collection and design name (or design code). Stock is the same for every country: it comes live from the Acacia website.</p>
      <div className="surface divide-y divide-line">
        {lists.map((l) => (
          <div key={l.id} className="px-4 py-3 flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium flex items-center gap-2">{l.name} <Badge>{l.currency} · {l.symbol || l.currency}</Badge>{l.active === false && <Badge tone="warn">hidden</Badge>}</div>
              <div className="text-xs text-muted mt-0.5">
                {l.source === 'products' ? 'Uses the prices in Products' : counts[l.id]?.n ? `${counts[l.id].n.toLocaleString()} prices${counts[l.id].at ? ` · updated ${new Date(counts[l.id].at!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}` : 'No prices yet: upload the price list'}
                {(l.company || l.contact) && <> · on pictures: {[l.company, l.contact].filter(Boolean).join(' · ')}</>}
              </div>
            </div>
            {canUpload(l) && l.source !== 'products' && <Btn variant={counts[l.id]?.n ? 'default' : 'primary'} onClick={() => setUpload(l)}>Upload price list</Btn>}
            {manage && <Btn variant="ghost" onClick={() => setEdit(l)}>Edit</Btn>}
          </div>
        ))}
      </div>
      {manage && <Btn onClick={() => setEdit({ name: '', currency: 'USD', symbol: '$', source: 'upload', active: true })}>+ Country</Btn>}
      {edit && <EditList value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); onChanged(); }} />}
      {upload && <Upload list={upload} had={counts[upload.id]?.n || 0} onClose={() => setUpload(null)} onSaved={() => { setUpload(null); onChanged(); }} />}
    </div>
  );
}

function EditList({ value, onClose, onSaved }: { value: Partial<PriceList>; onClose: () => void; onSaved: () => void }) {
  const { audit } = useApp();
  const [v, setV] = useState(value);
  const set = (p: Partial<PriceList>) => setV((x) => ({ ...x, ...p }));
  async function save() {
    if (!v.name?.trim() || !v.currency?.trim()) return toast('Give the country and its currency.', 'bad');
    const row = { name: v.name.trim(), currency: v.currency.trim().toUpperCase(), symbol: v.symbol?.trim() || null, source: v.source || 'upload', company: v.company?.trim() || null, contact: v.contact?.trim() || null, active: v.active !== false, updated_at: new Date().toISOString() };
    try {
      if (v.id) await db.update('price_lists', v.id, row); else await db.insert('price_lists', row);
      await audit(v.id ? 'edit' : 'create', 'price_list', v.id, row.name);
      toast('Saved'); onSaved();
    } catch (e: any) { toast(e.message || String(e), 'bad'); }
  }
  return (
    <Modal open onClose={onClose} title={v.id ? `${value.name} price list` : 'New country'}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" onClick={save}>Save</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Country" className="col-span-2"><Input value={v.name || ''} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Singapore" /></Field>
        <Field label="Currency code"><Input value={v.currency || ''} onChange={(e) => { const c = e.target.value.toUpperCase().slice(0, 3); set({ currency: c, ...(SYMBOLS[c] ? { symbol: SYMBOLS[c] } : {}) }); }} placeholder="SGD" /></Field>
        <Field label="Shown as"><Input value={v.symbol || ''} onChange={(e) => set({ symbol: e.target.value })} placeholder="S$" /></Field>
        <Field label="Prices come from" className="col-span-2">
          <Select value={v.source || 'upload'} onChange={(e) => set({ source: e.target.value as PriceList['source'] })}>
            <option value="upload">Its own uploaded price list</option>
            <option value="products">The prices in Products (Cambodia)</option>
          </Select>
        </Field>
        <Field label="Company name on customer pictures"><Input value={v.company || ''} onChange={(e) => set({ company: e.target.value })} placeholder="the branch's company (empty: yours)" /></Field>
        <Field label="Phone on customer pictures"><Input value={v.contact || ''} onChange={(e) => set({ contact: e.target.value })} placeholder="+60 …" /></Field>
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={v.active !== false} onChange={(e) => set({ active: e.target.checked })} />Show this country</label>
        <p className="col-span-2 text-xs text-muted">Example: {fmtPrice({ currency: v.currency || 'USD', symbol: v.symbol }, 1234.5, 'm')}</p>
      </div>
    </Modal>
  );
}

/** Pick a file, check the columns, see the first rows, then replace the country's prices. */
function Upload({ list, had, onClose, onSaved }: { list: PriceList; had: number; onClose: () => void; onSaved: () => void }) {
  const { audit } = useApp();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [header, setHeader] = useState(-1);
  const [map, setMap] = useState<Col[]>([]);
  const [busy, setBusy] = useState('');
  const [name, setName] = useState('');

  async function read(f: File) {
    setName(f.name); setRows(null); setBusy('Reading the file…');
    try {
      let r: string[][];
      if (/\.pdf$/i.test(f.name)) {
        const { extractPdfRows } = await import('@/lib/pdfTable');
        r = (await extractPdfRows(f, { ocr: 'auto', ocrLang: 'eng' }, setBusy)).rows.map((x) => x.cells);
      } else {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await f.arrayBuffer());
        // the sheet with the most rows that has a price column
        const sheets = wb.SheetNames.map((n) => XLSX.utils.sheet_to_json<string[]>(wb.Sheets[n], { header: 1, raw: false, defval: '' }) as string[][]);
        r = sheets.find((s) => findHeader(s).at >= 0) || sheets.sort((a, b) => b.length - a.length)[0] || [];
      }
      r = r.map((x) => x.map((c) => String(c ?? '').trim())).filter((x) => x.some(Boolean));
      const h = findHeader(r);
      setRows(r); setHeader(h.at >= 0 ? h.at : 0); setMap(h.map);
      if (h.at < 0) toast('Could not find the Price and Design columns by their names: choose them below.', 'info');
    } catch (e: any) { toast(`Could not read this file (${e.message || e}).`, 'bad'); }
    setBusy('');
  }
  const ncols = Math.max(0, ...(rows || []).slice(0, 50).map((r) => r.length));
  const items = rows ? toItems(rows, header, map) : [];

  async function save() {
    if (!items.length) return;
    if (!(await confirmDialog({ title: `Replace the ${list.name} price list?`, message: `${had ? `Its ${had.toLocaleString()} prices are replaced by` : 'It gets'} ${items.length.toLocaleString()} prices from ${name}.`, confirmLabel: 'Replace prices' }))) return;
    setBusy('Saving…');
    try {
      const old = await db.list<{ id: string }>('price_list_items', { price_list_id: list.id });
      await db.insert('price_list_items', items.map((it) => ({ ...it, price_list_id: list.id })));
      await db.remove('price_list_items', old.map((o) => o.id));
      await db.update('price_lists', list.id, { updated_at: new Date().toISOString() }).catch(() => {});
      await audit('import', 'price_list', list.id, `${list.name}: ${items.length} prices from ${name}`);
      toast(`${list.name}: ${items.length.toLocaleString()} prices saved`); onSaved();
    } catch (e: any) { toast(e.message || String(e), 'bad'); setBusy(''); }
  }

  return (
    <Modal open onClose={onClose} wide title={`Upload the ${list.name} price list`}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={!items.length || !!busy} onClick={save}>{busy === 'Saving…' ? 'Saving…' : `Replace with ${items.length.toLocaleString()} prices`}</Btn></>}>
      <div className="space-y-3">
        <Field label="Price list file (Excel, CSV or PDF)" className="min-w-0 max-w-full">
          <input type="file" accept=".xlsx,.xls,.csv,.pdf" className="text-sm w-full max-w-full" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
        </Field>
        <p className="text-xs text-muted">Columns it looks for: Collection, Design, Design code, Price (in {list.currency}), Unit. A row with a collection but no design sets the price for the whole collection.</p>
        {busy && busy !== 'Saving…' && <p className="text-sm text-muted">{busy}</p>}
        {rows && (
          <>
            <Card title="Which column is which" bodyClass="p-0">
              <div className="overflow-x-auto"><table className="tbl">
                <thead><tr>{Array.from({ length: ncols }, (_, i) => (
                  <th key={i}><Select aria-label={`Column ${i + 1}`} value={map[i] || ''} onChange={(e) => { const m = [...map]; for (let k = 0; k < ncols; k++) if (m[k] === e.target.value && e.target.value) m[k] = ''; m[i] = e.target.value as Col; setMap(m); }}>
                    {FIELDS.map((f) => <option key={f.k} value={f.k}>{f.label}</option>)}
                  </Select></th>))}</tr></thead>
                <tbody>{rows.slice(header, header + 8).map((r, i) => <tr key={i} className={i === 0 ? 'text-muted' : ''}>{Array.from({ length: ncols }, (_, k) => <td key={k} className="whitespace-nowrap text-xs">{r[k]}</td>)}</tr>)}</tbody>
              </table></div>
            </Card>
            <label className="text-sm flex items-center gap-2">Headings are in row
              <Input type="number" min={1} style={{ width: '5rem' }} value={header + 1} onChange={(e) => setHeader(Math.max(0, (+e.target.value || 1) - 1))} />
            </label>
            <Card title={`${items.length.toLocaleString()} prices found`} bodyClass="p-0">
              {items.length ? <div className="overflow-x-auto"><table className="tbl">
                <thead><tr><th>Collection</th><th>Design</th><th>Code</th><th className="num">Price</th></tr></thead>
                <tbody>{items.slice(0, 12).map((it, i) => <tr key={i}><td>{it.collection}</td><td>{it.design || <span className="text-muted">whole collection</span>}</td><td className="font-mono text-xs">{it.code}</td><td className="num whitespace-nowrap">{fmtPrice(list, it.price, it.unit)}</td></tr>)}</tbody>
              </table></div> : <p className="p-4 text-sm text-muted">No prices yet: choose the Price column and the Design or Collection column above.</p>}
            </Card>
          </>
        )}
      </div>
    </Modal>
  );
}
