'use client';
import { toast } from '@/components/Toast';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { db, uid } from '@/lib/db';
import { importPriceList, norm, type PriceRow } from '@/lib/priceList';
import { launchOf, useName } from '@/lib/catalog';
import { extractPdfRows, parsePrice, PdfRow } from '@/lib/pdfTable';
import { Badge, Btn, Card, Field, Input, Select } from '@/components/ui';
import { cls } from '@/lib/utils';
import type { ImportTemplate, Product } from '@/lib/types';

const PFIELDS = [
  { k: '', label: '— ignore —' }, { k: 'brand', label: 'Brand' }, { k: 'collection', label: 'Collection' }, { k: 'collection_code', label: 'Collection code' },
  { k: 'sku', label: 'Design code / SKU' }, { k: 'name', label: 'Design / product name' }, { k: 'use', label: 'Use / category' }, { k: 'launch', label: 'Launch' },
  { k: 'description', label: 'Description' }, { k: 'unit', label: 'Unit' }, { k: 'price', label: 'Price' }, { k: 'cost', label: 'Cost' },
];
const SYN: Record<string, string[]> = {
  sku: ['sku', 'code', 'item code', 'item no', 'ref', 'barcode', 'design id', 'material design id', 'design code', 'លេខកូដ'], name: ['product', 'name', 'item', 'product name', 'description', 'design', 'design name', 'ឈ្មោះ'],
  unit: ['unit', 'uom', 'pack', 'ឯកតា'], price: ['price', 'unit price', 'selling price', 'wholesale', 'retail price', 'retail', 'តម្លៃ'], cost: ['cost', 'buying'], brand: ['brand', 'ម៉ាក'],
  collection: ['collection', 'sample book', 'range'], collection_code: ['collection id', 'material collection id', 'collection code'], use: ['category', 'use', 'usage', 'type'], launch: ['launch', 'launch date', 'launched'],
};

type R = PdfRow & { skip: boolean };

export function PdfImport({ existing, onDone }: { existing: Product[]; onDone: () => void }) {
  const { me, audit } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [ocr, setOcr] = useState<'auto' | 'always' | 'never'>('auto');
  const [ocrLang, setOcrLang] = useState('eng');
  const [progress, setProgress] = useState('');
  const [rows, setRows] = useState<R[] | null>(null);
  const [ncols, setNcols] = useState(0);
  const [map, setMap] = useState<string[]>([]);
  const [headingBrand, setHeadingBrand] = useState(true);
  const [defaultBrand, setDefaultBrand] = useState('');
  const [markRemoved, setMarkRemoved] = useState(true);
  const [tpls, setTpls] = useState<ImportTemplate[]>([]);
  const [usedOcr, setUsedOcr] = useState(false);
  const [unit, setUnit] = useState('m');
  const [busy, setBusy] = useState(false);
  useEffect(() => { db.list<ImportTemplate>('import_templates', { kind: 'products_pdf' }).then(setTpls); }, []);

  async function read() {
    if (!file) return;
    try {
      const res = await extractPdfRows(file, { ocr, ocrLang }, setProgress);
      setUsedOcr(res.usedOcr);
      // detect header row to guess mapping
      let m: string[] = Array(res.ncols).fill('');
      const hdr = res.rows.find((r) => !r.heading && r.cells.filter((c) => Object.values(SYN).flat().includes(c.toLowerCase().trim())).length >= 2);
      if (hdr) hdr.cells.forEach((c, i) => { const k = Object.entries(SYN).find(([, s]) => s.includes(c.toLowerCase().trim()))?.[0]; if (k && !m.includes(k)) m[i] = k; });
      const saved = tpls.find((t) => (t.mapping as any).cols?.length === res.ncols);
      if (!hdr && saved) m = (saved.mapping as any).cols;
      if (!m.some(Boolean)) {
        // guess: code-like col, longest text col, last numeric col
        const body = res.rows.filter((r) => !r.heading);
        const score = (i: number, f: (s: string) => boolean) => body.filter((r) => f(r.cells[i] || '')).length;
        const idx = Array.from({ length: res.ncols }, (_, i) => i);
        const priceCol = [...idx].reverse().find((i) => score(i, (s) => /^\$?\s?\d[\d,]*(\.\d+)?$/.test(s.trim())) > body.length * 0.4);
        const skuCol = idx.find((i) => score(i, (s) => /^[A-Z0-9][A-Z0-9\-_/.]{2,}$/i.test(s.trim()) && /\d/.test(s)) > body.length * 0.4);
        const nameCol = idx.filter((i) => i !== skuCol && i !== priceCol).sort((a, b) => body.reduce((x, r) => x + (r.cells[b] || '').length, 0) - body.reduce((x, r) => x + (r.cells[a] || '').length, 0))[0];
        if (priceCol !== undefined) m[priceCol] = 'price'; if (skuCol !== undefined) m[skuCol] = 'sku'; if (nameCol !== undefined) m[nameCol] = 'name';
      }
      if (m.includes('collection') && (!m.includes('sku') || !m.includes('collection_code'))) {
        const body = res.rows.filter((r) => !r.heading);
        const codeCols = Array.from({ length: res.ncols }, (_, i) => i).filter((i) => !m[i] && body.filter((r) => /^[A-Z]{0,3}\d{3,}[A-Z0-9-]*$/i.test((r.cells[i] || '').trim())).length > body.length * 0.4)
          .map((i) => ({ i, distinct: new Set(body.map((r) => (r.cells[i] || '').trim())).size })).sort((a, b) => b.distinct - a.distinct);
        if (!m.includes('sku') && codeCols[0]) m[codeCols.shift()!.i] = 'sku';
        if (!m.includes('collection_code') && codeCols[0]) m[codeCols[0].i] = 'collection_code';
      }
      setNcols(res.ncols); setMap(m);
      setRows(res.rows.map((r) => ({ ...r, skip: false })));
      setProgress('');
    } catch (e: any) { setProgress('Failed: ' + (e.message || e)); }
  }

  // auto-skip: headings, header rows, rows without price or name, page numbers
  const priceCol = map.indexOf('price'), skuCol = map.indexOf('sku'), nameCol = map.indexOf('name'), brandCol = map.indexOf('brand');
  const autoSkip = (r: R) => {
    if (r.heading) return true;
    const p = priceCol >= 0 ? parsePrice(r.cells[priceCol]) : null;
    if (p === null) return true;
    if (nameCol >= 0 && !r.cells[nameCol]?.trim() && skuCol >= 0 && !r.cells[skuCol]?.trim()) return true;
    if (r.cells.filter((c) => Object.values(SYN).flat().includes(c.toLowerCase().trim())).length >= 2) return true;
    return false;
  };

  const parsed = useMemo(() => {
    if (!rows) return [];
    let brand = defaultBrand;
    const out: { idx: number; p: Partial<Product>; skip: boolean }[] = [];
    rows.forEach((r, idx) => {
      if (r.heading && headingBrand) { const h = r.cells[0].trim(); if (h.length > 1 && h.length < 40 && !/page|\d+\s*\/\s*\d+|^\d+$/i.test(h)) brand = h; }
      const get = (k: string) => { const i = map.indexOf(k); return i >= 0 ? (r.cells[i] || '').trim() : ''; };
      const p: Partial<Product> = { brand: get('brand') || brand || 'Unbranded', sku: get('sku'), name: get('name'), description: get('description'), unit: get('unit'), price: parsePrice(get('price')) ?? 0, cost: map.includes('cost') ? parsePrice(get('cost')) : undefined };
      if (!p.sku && !map.includes('collection')) p.sku = (p.brand!.slice(0, 3).toUpperCase() + '-' + p.name!.replace(/\W+/g, '').slice(0, 10)).toUpperCase();
      (p as any).collection = get('collection'); (p as any).collection_code = get('collection_code'); (p as any).use = get('use'); (p as any).launch = get('launch');
      out.push({ idx, p, skip: r.skip || autoSkip(r) });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, map, headingBrand, defaultBrand]);

  const good = parsed.filter((x) => !x.skip);
  const bySku = new Map(existing.map((p) => [p.sku.toLowerCase(), p]));
  const diff = useMemo(() => {
    const newP: Partial<Product>[] = [], changed: { old: Product; p: Partial<Product> }[] = [], same: Partial<Product>[] = [];
    const seen = new Set<string>();
    good.forEach(({ p }) => {
      const ex = p.sku ? bySku.get(p.sku.toLowerCase()) : undefined; seen.add((p.sku || '').toLowerCase());
      if (!ex) newP.push(p); else if (Math.abs(ex.price - (p.price || 0)) > 0.0001 || (p.cost != null && ex.cost !== p.cost) || ex.name !== p.name || ex.active === false) changed.push({ old: ex, p }); else same.push(p);
    });
    const brandsIn = new Set(good.map((g) => g.p.brand));
    const removed = existing.filter((p) => p.active !== false && brandsIn.has(p.brand) && !seen.has(p.sku.toLowerCase()));
    return { newP, changed, same, removed };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [good, existing]);

  async function apply() {
    const now = new Date().toISOString();
    if (diff.newP.length) await db.insert('products', diff.newP.map((p) => ({ ...p, cost: p.cost ?? null, active: true, updated_at: now })));
    for (const { old, p } of diff.changed) {
      await db.update('products', old.id, { name: p.name || old.name, description: p.description || old.description, unit: p.unit || old.unit, price: p.price, ...(p.cost != null ? { cost: p.cost } : {}), brand: p.brand, active: true, updated_at: now });
      if (old.price !== p.price) await db.insert('price_history', { product_id: old.id, sku: old.sku, old_price: old.price, new_price: p.price, changed_at: now });
    }
    if (markRemoved) for (const r of diff.removed) await db.update('products', r.id, { active: false, updated_at: now });
    await db.insert('imports', { filename: file!.name, kind: 'products', uploaded_by: me!.id, uploaded_by_name: me!.name, row_count: good.length, created_ids: [], backup: [], created_at: now, undone: true });
    await audit('import', 'products_pdf', undefined, `${file!.name}: ${diff.newP.length} new, ${diff.changed.length} changed, ${markRemoved ? diff.removed.length : 0} removed`);
    toast('Product list updated');
    onDone();
  }

  // a price list with a Collection column goes into Brand → Collection → Design, like the Excel price list import
  const catalogue = map.includes('collection');
  const cat = useMemo(() => {
    if (!catalogue) return null;
    const list: PriceRow[] = good.map(({ p }) => {
      const x = p as any;
      return { brand: String(p.brand || '').trim(), collection: String(x.collection || p.name || '').trim(), design: String(p.name || '').trim(), code: p.sku || '', collection_code: x.collection_code || '',
        use: useName(x.use), price: p.price ?? null, unit: p.unit || unit, cost: p.cost ?? null, launch: launchOf(x.launch) };
    }).filter((r) => r.design && r.brand);
    const looseN = new Map<string, number>();
    existing.filter((p) => !p.collection_id).forEach((p) => looseN.set(norm(p.name), (looseN.get(norm(p.name)) || 0) + 1));
    let adopt = 0, copies = 0;
    new Set(list.map((r) => norm(r.design))).forEach((n) => { const c = looseN.get(n) || 0; if (c) { adopt++; copies += c - 1; } });
    return { list, cols: new Set(list.map((r) => norm(r.brand) + '|' + norm(r.collection))).size, designs: new Set(list.map((r) => norm(r.brand) + '|' + norm(r.collection) + '|' + norm(r.design))).size,
      brands: new Set(list.map((r) => norm(r.brand))).size, adopt, copies, loose: existing.filter((p) => !p.collection_id).length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogue, good, existing, unit]);

  async function applyCatalogue() {
    if (!cat || busy) return;
    setBusy(true);
    const created: string[] = [], backup: any[] = [], id = uid();
    try {
      const res = await importPriceList(cat.list, created, backup);
      await db.insert('imports', { id, filename: file!.name, kind: 'products', uploaded_by: me!.id, uploaded_by_name: me!.name, row_count: cat.list.length, created_ids: created, backup, created_at: new Date().toISOString() });
      await audit('import', 'products_pdf', id, `${file!.name}: ${res.newCols} new collections, ${res.newDesigns} new designs, ${res.updated} updated, ${res.adopted} moved into collections, ${res.merged} copies merged`);
      toast(`Price list imported: ${res.newCols} new collections, ${res.newDesigns} new designs, ${res.updated} updated${res.adopted ? ` (${res.adopted} moved into their collection${res.merged ? `, ${res.merged} copies merged` : ''})` : ''}. Undo it in Data Import → Import history.`, 'ok', { life: 12000 });
      onDone();
    } catch (e: any) { toast('Import stopped: ' + (e?.message || e) + '. Anything already saved can be undone in Data Import → Import history.', 'bad', { life: 12000 }); }
    finally { setBusy(false); }
  }

  const editCell = (ri: number, ci: number, v: string) => setRows((rs) => rs!.map((r, i) => i === ri ? { ...r, cells: r.cells.map((c, j) => (j === ci ? v : c)) } : r));

  return (
    <div className="space-y-4">
      <Card title="1 · Upload PDF price list">
        <div className="flex flex-wrap gap-3 items-end">
          <Field label="PDF file (multi-page, multi-brand OK)"><input type="file" accept="application/pdf" className="text-sm" onChange={(e) => { setFile(e.target.files?.[0] || null); setRows(null); }} /></Field>
          <Field label="Scanned PDF / OCR"><Select value={ocr} onChange={(e) => setOcr(e.target.value as any)}><option value="auto">Auto-detect scanned pages</option><option value="always">Always OCR</option><option value="never">Never OCR</option></Select></Field>
          <Field label="OCR language"><Select value={ocrLang} onChange={(e) => setOcrLang(e.target.value)}><option value="eng">English</option><option value="eng+khm">English + Khmer</option></Select></Field>
          <Btn variant="primary" disabled={!file || !!progress && !progress.startsWith('Failed')} onClick={read}>Read PDF</Btn>
          {progress && <span className="text-sm text-muted">{progress}</span>}
        </div>
      </Card>

      {rows && (
        <Card title={<span className="flex gap-2 items-center">2 · Check rows & match columns {usedOcr && <Badge tone="warn">OCR used — please double-check</Badge>}</span>}
          actions={<Btn onClick={async () => { await db.insert('import_templates', { name: file?.name || 'PDF mapping', kind: 'products_pdf', mapping: { cols: map } }); setTpls(await db.list('import_templates', { kind: 'products_pdf' })); }}>Save mapping</Btn>}>
          <div className="flex flex-wrap gap-4 mb-3 text-sm items-center">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={headingBrand} onChange={(e) => setHeadingBrand(e.target.checked)} />Single-text lines are brand headings</label>
            <span className="flex items-center gap-1.5">Default brand <Input className="w-40" value={defaultBrand} onChange={(e) => setDefaultBrand(e.target.value)} /></span>
            {catalogue && <span className="flex items-center gap-1.5">Unit (when the PDF has none) <Input className="w-20" value={unit} onChange={(e) => setUnit(e.target.value)} /></span>}
            <span className="text-muted">{good.length} product rows · {parsed.length - good.length} skipped</span>
          </div>
          <div className="overflow-auto max-h-[60vh] rounded border border-line">
            <table className="tbl">
              <thead><tr><th>Use</th><th>Pg</th>{Array.from({ length: ncols }, (_, i) => (
                <th key={i}><Select className="h-7 text-xs" value={map[i] || ''} onChange={(e) => setMap(map.map((m, j) => (j === i ? e.target.value : m === e.target.value && e.target.value ? '' : m)))}>{PFIELDS.map((f) => <option key={f.k} value={f.k}>{f.label}</option>)}</Select></th>
              ))}<th>→ Brand</th><th className="num">Price</th></tr></thead>
              <tbody>{rows.map((r, ri) => {
                const pr = parsed[ri];
                return (
                  <tr key={ri} className={cls(pr.skip && 'opacity-40', r.heading && 'font-semibold')}>
                    <td><input type="checkbox" checked={!pr.skip} onChange={(e) => setRows(rows.map((x, i) => i === ri ? { ...x, skip: !e.target.checked, heading: e.target.checked ? false : x.heading } : x))} /></td>
                    <td className="text-muted text-xs">{r.page}</td>
                    {r.cells.map((c, ci) => <td key={ci} className="p-0"><input className="w-full min-w-[60px] bg-transparent px-2 py-1 outline-none focus:bg-panel" value={c} onChange={(e) => editCell(ri, ci, e.target.value)} /></td>)}
                    <td className="text-xs text-muted whitespace-nowrap">{!pr.skip && pr.p.brand}</td>
                    <td className="num text-xs">{!pr.skip && pr.p.price}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </Card>
      )}

      {rows && good.length > 0 && cat && (
        <Card title="3 · Collections in this price list">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-sm">
            <div className="rounded border border-line p-2"><div className="text-muted text-xs">Brands</div><div className="text-lg font-semibold">{cat.brands}</div></div>
            <div className="rounded border border-line p-2"><div className="text-muted text-xs">Collections</div><div className="text-lg font-semibold">{cat.cols.toLocaleString()}</div></div>
            <div className="rounded border border-line p-2"><div className="text-muted text-xs">Designs</div><div className="text-lg font-semibold">{cat.designs.toLocaleString()}</div></div>
            <div className="rounded border border-line p-2"><div className="text-muted text-xs">Already on your list without a collection</div><div className="text-lg font-semibold">{cat.adopt.toLocaleString()}</div></div>
          </div>
          <ul className="text-sm space-y-1 text-muted list-disc pl-5">
            <li>New collections and designs are added; designs already in a collection get the new price.</li>
            {cat.adopt > 0 && <li><b className="text-fg">{cat.adopt.toLocaleString()} designs</b> already on your list without a collection are moved into their collection and get their real design code{cat.copies > 0 && <>; <b className="text-fg">{cat.copies.toLocaleString()} copies</b> of them are merged</>}.</li>}
            <li>Nothing is removed. You can undo the whole import in Data Import → Import history.</li>
          </ul>
          <div className="flex justify-end mt-4"><Btn variant="primary" disabled={busy || !cat.list.length} onClick={applyCatalogue}>{busy ? 'Importing…' : `Import ${cat.list.length.toLocaleString()} rows`}</Btn></div>
        </Card>
      )}

      {rows && good.length > 0 && !cat && (
        <Card title="3 · Changes compared to current product list">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-sm">
            <div className="rounded border border-line p-2"><div className="text-muted text-xs">New products</div><div className="text-lg font-semibold">{diff.newP.length}</div></div>
            <div className="rounded border border-line p-2"><div className="text-muted text-xs">Price / info changes</div><div className="text-lg font-semibold">{diff.changed.length}</div></div>
            <div className="rounded border border-line p-2"><div className="text-muted text-xs">Unchanged</div><div className="text-lg font-semibold">{diff.same.length}</div></div>
            <div className="rounded border border-line p-2"><div className="text-muted text-xs">Missing from new PDF</div><div className="text-lg font-semibold">{diff.removed.length}</div></div>
          </div>
          <div className="grid lg:grid-cols-3 gap-4 text-sm">
            <div><div className="font-medium mb-1">New</div><ul className="space-y-0.5 max-h-60 overflow-auto">{diff.newP.map((p) => <li key={p.sku}><span className="font-mono text-xs">{p.sku}</span> {p.name} · ${p.price}</li>)}</ul></div>
            <div><div className="font-medium mb-1">Price changes</div><ul className="space-y-0.5 max-h-60 overflow-auto">{diff.changed.map(({ old, p }) => <li key={old.id}><span className="font-mono text-xs">{old.sku}</span> ${old.price} → <b>${p.price}</b> {p.price! > old.price ? <span className="text-bad">▲</span> : p.price! < old.price ? <span className="text-ok">▼</span> : ''}</li>)}</ul></div>
            <div><div className="font-medium mb-1">Removed</div><ul className="space-y-0.5 max-h-60 overflow-auto">{diff.removed.map((p) => <li key={p.id}><span className="font-mono text-xs">{p.sku}</span> {p.name}</li>)}</ul>
              <label className="flex items-center gap-1.5 mt-2"><input type="checkbox" checked={markRemoved} onChange={(e) => setMarkRemoved(e.target.checked)} />Mark these as removed</label></div>
          </div>
          <div className="flex justify-end mt-4"><Btn variant="primary" onClick={apply}>Apply changes</Btn></div>
        </Card>
      )}
    </div>
  );
}
