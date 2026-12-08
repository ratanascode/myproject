'use client';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { parseDocPdf, ParsedDoc, ParsedItem } from '@/lib/docParse';
import { buildTemplate, fillItems, readItems } from '@/lib/grid';
import { addDays, cls, rateOn, today } from '@/lib/utils';
import { Badge, Btn, Card, Crumbs, Denied, Field, Input, PageHeader, Select } from '@/components/ui';
import { CustomerForm } from '@/components/CustomerForm';
import { toast } from '@/components/Toast';
import type { Customer } from '@/lib/types';

type Entry = { id: string; file: File; status: 'reading' | 'ready' | 'saved' | 'skipped' | 'error'; msg?: string; doc?: ParsedDoc; customerId?: string; salesPerson?: string; qStatus?: string; spreadDiscount?: boolean; savedHref?: string };
const money2 = (n: number) => '$' + (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PdfDocsImport() {
  const { can, me, settings, rates, audit, t } = useApp();
  const { customers, products, profiles, quotations, sales, reload } = useData(['customers', 'products', 'profiles', 'quotations', 'sales']);
  const [list, setList] = useState<Entry[]>([]);
  const [cur, setCur] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [newCust, setNewCust] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const brands = useMemo(() => Array.from(new Set([...products.map((p) => p.brand), ...sales.map((s) => s.brand)])).filter(Boolean).sort(), [products, sales]);
  const canQ = can('quotations', 'create'), canS = can('import', 'create') || me?.role === 'admin';
  if (!canQ && !canS) return <Denied />;

  const upd = (id: string, p: Partial<Entry>) => setList((l) => l.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const updDoc = (id: string, p: Partial<ParsedDoc>) => setList((l) => l.map((e) => (e.id === id && e.doc ? { ...e, doc: { ...e.doc, ...p } } : e)));

  async function add(files: FileList | File[]) {
    const pdfs = Array.from(files).filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
    if (!pdfs.length) { toast('Please choose PDF files', 'bad'); return; }
    const entries: Entry[] = pdfs.map((file) => ({ id: Math.random().toString(36).slice(2), file, status: 'reading', msg: 'Waiting…' }));
    setList((l) => [...l, ...entries]);
    if (!cur) setCur(entries[0].id);
    for (const e of entries) {
      try {
        const doc = await parseDocPdf(e.file, { customers, products, defaultBrand: brands[0] || 'Other' }, (m) => upd(e.id, { msg: m }));
        if (!canS) doc.kind = 'quotation'; if (!canQ) doc.kind = 'invoice';
        const c = customers.find((x) => x.id === doc.customerId);
        upd(e.id, { status: 'ready', doc, customerId: doc.customerId || '', salesPerson: c?.assigned_to || me?.id, qStatus: 'sent', spreadDiscount: true, msg: undefined });
      } catch (err: any) { upd(e.id, { status: 'error', msg: 'Could not read this PDF: ' + (err?.message || err) }); }
    }
  }

  const e = list.find((x) => x.id === cur);
  const doc = e?.doc;
  const itemsTotal = doc ? doc.items.reduce((a, i) => a + i.amount, 0) : 0;
  const pdfSub = doc ? (doc.subtotal ?? (doc.total !== null && doc.vat === null && doc.discount === null ? doc.total : null)) : null;
  const matches = pdfSub !== null && Math.abs(pdfSub - itemsTotal) < 0.05;
  const dupQ = doc?.kind === 'quotation' && doc.number && quotations.some((q) => q.number.toLowerCase() === doc.number.toLowerCase());
  const dupS = doc?.kind === 'invoice' && doc.number && sales.some((s) => (s.invoice_no || '').toLowerCase() === doc.number.toLowerCase());
  const next = () => { const n = list.find((x) => x.id !== cur && x.status === 'ready'); setCur(n?.id || null); };
  const setItem = (i: number, p: Partial<ParsedItem>) => {
    if (!e || !doc) return;
    const items = doc.items.map((x, k) => { if (k !== i) return x; const y = { ...x, ...p }; if ('qty' in p || 'price' in p) y.amount = +(y.qty * y.price).toFixed(2); return y; });
    updDoc(e.id, { items });
  };

  async function save() {
    if (!e || !doc) return;
    const c = customers.find((x) => x.id === e.customerId);
    if (!c) { toast('Choose the customer first (or add a new one).', 'bad'); return; }
    if (!doc.number.trim() || !doc.date) { toast('The number and date are needed.', 'bad'); return; }
    if (!doc.items.length) { toast('No items. Add the lines from the PDF, or skip this file.', 'bad'); return; }
    setBusy(true);
    try {
      const rate = rateOn(rates, doc.date);
      const sp = profiles.find((p) => p.id === e.salesPerson);
      if (doc.kind === 'quotation') {
        let g = buildTemplate({
          company: settings.company, number: doc.number, date: doc.date, validUntil: addDays(doc.date, settings.quote.validity_days),
          customer: { name: c.name, company: c.company, contact_person: c.contact_person, phone: c.phone, address: c.address }, salesPerson: sp?.name,
          terms: settings.quote.terms, footer: settings.quote.footer, vatPct: doc.vat ? settings.quote.vat_pct : 0, itemRows: Math.max(settings.quote.item_rows || 12, doc.items.length),
          discount: doc.discount || undefined,
        });
        g = fillItems(g, doc.items.map((i) => ({ sku: i.sku, name: i.name, unit: i.unit, qty: i.qty, price: i.price })));
        const total = readItems(g, rate).total;
        const [q] = await db.insert('quotations', { number: doc.number.trim(), customer_id: c.id, date: doc.date, valid_until: addDays(doc.date, settings.quote.validity_days), status: e.qStatus || 'sent', total, rate, grid: g, created_by: me?.id, sales_person: e.salesPerson || null, updated_at: new Date().toISOString() });
        await audit('create', 'quotation', q.id, `${doc.number} from PDF ${e.file.name}`);
        upd(e.id, { status: 'saved', savedHref: `/quotations/${q.id}`, msg: `Saved as quotation ${doc.number}` });
      } else {
        const factor = e.spreadDiscount && doc.discount && itemsTotal ? Math.max(0, 1 - doc.discount / itemsTotal) : 1;
        const rows = doc.items.map((i) => ({
          invoice_no: doc.number.trim(), date: doc.date, customer_id: c.id, customer_name: c.name, brand: i.brand || 'Other', product: i.name, sku: i.sku,
          qty: i.qty, unit_price: +(i.price * factor).toFixed(4), amount: +(i.amount * factor).toFixed(2), sales_person: e.salesPerson || null, rate,
        }));
        const saved = await db.insert('sales', rows);
        await db.insert('imports', { filename: e.file.name, kind: 'sales', uploaded_by: me?.id, uploaded_by_name: me?.name, row_count: saved.length, created_ids: saved.map((r: any) => r.id), backup: [] }).catch(() => {});
        await audit('import', 'sales', undefined, `Invoice ${doc.number} from PDF (${saved.length} lines)`);
        upd(e.id, { status: 'saved', savedHref: `/sales?q=${encodeURIComponent(doc.number)}`, msg: `Saved ${saved.length} sales lines for invoice ${doc.number}` });
      }
      toast('Saved ✓');
      reload(); next();
    } catch (err: any) { toast('Could not save: ' + (err?.message || err), 'bad'); } finally { setBusy(false); }
  }

  const counts = { ready: list.filter((x) => x.status === 'ready').length, saved: list.filter((x) => x.status === 'saved').length };
  return (
    <div>
      <Crumbs items={[{ label: t('import'), href: '/import' }, { label: 'Quotations & invoices from PDF' }]} />
      <PageHeader title="Upload quotation & invoice PDFs" subtitle="Turn the quotes and invoices you made by hand into records. Check each one before it is saved." />

      <div onDragOver={(ev) => { ev.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(ev) => { ev.preventDefault(); setDrag(false); add(ev.dataTransfer.files); }}
        className={cls('surface border-2 border-dashed p-6 mb-4 text-center transition-colors', drag ? 'border-fg bg-panel' : 'border-line')}>
        <p className="font-medium">Drop PDF files here</p>
        <p className="text-sm text-muted mt-1">You can add many at once. Quotations become quotations; invoices become sales records (they show in reports and customer history).</p>
        <Btn variant="primary" className="mt-3" onClick={() => input.current?.click()}>Choose PDFs</Btn>
        <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(ev) => { if (ev.target.files) add(ev.target.files); ev.target.value = ''; }} />
        <p className="text-[11px] text-muted mt-3">Everything is read inside your browser, for free. Scanned (photo) PDFs take longer and need more checking.</p>
      </div>

      {list.length > 0 && <div className="grid lg:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">
        <Card title={`Files · ${counts.saved}/${list.length} saved`} bodyClass="p-2">
          <ul className="space-y-1">{list.map((x) => (
            <li key={x.id}><button onClick={() => setCur(x.id)} className={cls('w-full text-left rounded-lg px-2.5 py-2 text-sm', cur === x.id ? 'bg-brand text-brandfg' : 'hover:bg-panel')}>
              <span className="block truncate">{x.file.name}</span>
              <span className={cls('block text-[11px]', cur === x.id ? 'opacity-80' : 'text-muted')}>
                {x.status === 'reading' ? (x.msg || 'Reading…') : x.status === 'ready' ? `${x.doc!.kind === 'quotation' ? 'Quotation' : 'Invoice'} ${x.doc!.number || ''} · check` : x.status === 'saved' ? '✓ Saved' : x.status === 'skipped' ? 'Skipped' : 'Could not read'}
              </span>
            </button></li>))}</ul>
        </Card>

        {!e ? <Card><p className="text-sm text-muted">{counts.ready ? 'Choose a file on the left.' : '✓ All done.'}</p></Card>
        : e.status === 'reading' ? <Card><p className="text-sm text-muted">{e.msg || 'Reading…'}</p></Card>
        : e.status === 'error' ? <Card><p className="text-sm text-bad">{e.msg}</p></Card>
        : e.status !== 'ready' ? <Card><p className="text-sm">{e.status === 'saved' ? <>✓ {e.msg}. {e.savedHref && <Link className="underline" href={e.savedHref}>Open</Link>}</> : 'Skipped.'}</p></Card>
        : doc && <Card title={e.file.name} actions={<button className="text-xs underline text-muted" onClick={() => setShowText(!showText)}>{showText ? 'Hide' : 'Show'} what the app read</button>}>
          {showText && <pre className="text-[11px] bg-panel rounded-lg p-3 mb-4 max-h-60 overflow-auto whitespace-pre-wrap" data-no-tr>{doc.lines.join('\n')}</pre>}
          {doc.usedOcr && <p className="text-xs text-warn mb-3">This looks like a scanned PDF, so the text was read from the picture. Please check the numbers carefully.</p>}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Field label="Save as">
              <div className="inline-flex rounded-lg border border-line overflow-hidden w-full">{(['quotation', 'invoice'] as const).filter((k) => (k === 'quotation' ? canQ : canS)).map((k) => (
                <button key={k} onClick={() => updDoc(e.id, { kind: k })} className={cls('flex-1 h-9 text-sm', doc.kind === k ? 'bg-brand text-brandfg' : 'hover:bg-panel')}>{k === 'quotation' ? 'Quotation' : 'Invoice → sales'}</button>))}</div>
            </Field>
            <Field label={doc.kind === 'quotation' ? 'Quotation no.' : 'Invoice no.'}><Input value={doc.number} onChange={(ev) => updDoc(e.id, { number: ev.target.value })} /></Field>
            <Field label="Date"><Input type="date" value={doc.date} onChange={(ev) => updDoc(e.id, { date: ev.target.value })} /></Field>
            {doc.kind === 'quotation' ? <Field label="Status"><Select className="w-full" value={e.qStatus} onChange={(ev) => upd(e.id, { qStatus: ev.target.value })}>{['draft', 'sent', 'accepted', 'rejected'].map((s) => <option key={s}>{s}</option>)}</Select></Field>
              : <Field label="Sales person"><Select className="w-full" value={e.salesPerson || ''} onChange={(ev) => upd(e.id, { salesPerson: ev.target.value })}><option value="">—</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
            <Field label={<span>Customer {doc.customerText && <span className="text-muted font-normal">· PDF says “{doc.customerText}”</span>}</span>} className="col-span-2">
              <div className="flex gap-2">
                <Select className="w-full" value={e.customerId || ''} onChange={(ev) => { const c = customers.find((x) => x.id === ev.target.value); upd(e.id, { customerId: ev.target.value, salesPerson: e.salesPerson || c?.assigned_to || undefined }); }}>
                  <option value="">Choose…</option>{customers.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
                {can('customers', 'create') && <Btn onClick={() => setNewCust(e.id)} title="Add this customer">+ New</Btn>}
              </div>
              {!e.customerId && <p className="text-xs text-warn mt-1">Couldn’t match a customer. Choose one, or add a new one.</p>}
            </Field>
            {doc.kind === 'quotation' && <Field label="Sales person" className="col-span-2 md:col-span-1"><Select className="w-full" value={e.salesPerson || ''} onChange={(ev) => upd(e.id, { salesPerson: ev.target.value })}><option value="">—</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
          </div>

          {(dupQ || dupS) && <p className="text-sm text-bad mb-3">⚠ {doc.kind === 'quotation' ? 'A quotation' : 'Sales for an invoice'} with number {doc.number} already exist{doc.kind === 'quotation' ? 's' : ''}. Saving again would count it twice. Change the number or skip this file.</p>}

          <div className="overflow-x-auto -mx-1"><table className="tbl">
            <thead><tr><th>Code</th><th>Description</th>{doc.kind === 'invoice' && <th>Brand</th>}<th>Unit</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{doc.items.map((it, i) => (
              <tr key={i}>
                <td><input className="cell-input !min-w-[5rem]" value={it.sku} onChange={(ev) => setItem(i, { sku: ev.target.value })} aria-label="Code" /></td>
                <td><input className="cell-input !min-w-[14rem]" value={it.name} onChange={(ev) => setItem(i, { name: ev.target.value })} aria-label="Description" /></td>
                {doc.kind === 'invoice' && <td><input className="cell-input !min-w-[8rem]" list="brands" value={it.brand} onChange={(ev) => setItem(i, { brand: ev.target.value })} aria-label="Brand" /></td>}
                <td><input className="cell-input !min-w-[4rem]" value={it.unit} onChange={(ev) => setItem(i, { unit: ev.target.value })} aria-label="Unit" /></td>
                <td className="num"><input className="cell-input !min-w-[4rem] text-right" inputMode="decimal" value={it.qty} onChange={(ev) => setItem(i, { qty: +ev.target.value || 0 })} aria-label="Quantity" /></td>
                <td className="num"><input className="cell-input !min-w-[5rem] text-right" inputMode="decimal" value={it.price} onChange={(ev) => setItem(i, { price: +ev.target.value || 0 })} aria-label="Price" /></td>
                <td className="num whitespace-nowrap">{money2(it.amount)}</td>
                <td><button className="text-muted hover:text-bad px-1" aria-label="Remove line" onClick={() => updDoc(e.id, { items: doc.items.filter((_, k) => k !== i) })}>×</button></td>
              </tr>))}</tbody>
          </table></div>
          <datalist id="brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
          <button className="text-xs underline mt-2" onClick={() => updDoc(e.id, { items: [...doc.items, { sku: '', name: '', unit: '', qty: 1, price: 0, amount: 0, brand: brands[0] || '' }] })}>+ Add a line</button>

          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm border-t border-line pt-3">
            <span>Lines add up to <b className="tabular-nums">{money2(itemsTotal)}</b></span>
            {pdfSub !== null && <span>PDF {doc.subtotal !== null ? 'subtotal' : 'total'}: <b className="tabular-nums">{money2(pdfSub)}</b> {matches ? <Badge tone="ok">✓ matches</Badge> : <Badge tone="warn">doesn’t match, please check</Badge>}</span>}
            {doc.discount ? <span>Discount {money2(doc.discount)}{doc.kind === 'invoice' && <label className="ml-2 inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={!!e.spreadDiscount} onChange={(ev) => upd(e.id, { spreadDiscount: ev.target.checked })} />take it off the line amounts</label>}</span> : null}
            {doc.vat ? <span className="text-muted">VAT {money2(doc.vat)} {doc.kind === 'invoice' ? '(sales are recorded before VAT)' : ''}</span> : null}
            {doc.total !== null && doc.subtotal !== null && <span className="text-muted">Grand total {money2(doc.total)}</span>}
          </div>

          <div className="flex flex-wrap gap-2 mt-4">
            <Btn variant="primary" disabled={busy || !!dupQ || !!dupS} onClick={save}>{busy ? 'Saving…' : doc.kind === 'quotation' ? 'Save quotation' : `Save ${doc.items.length} sales lines`}</Btn>
            <Btn onClick={() => { upd(e.id, { status: 'skipped' }); next(); }}>Skip this file</Btn>
          </div>
        </Card>}
      </div>}

      {newCust && <CustomerForm open profiles={profiles} groups={Array.from(new Set(customers.map((c) => c.group_name || '').filter(Boolean)))}
        initial={{ name: list.find((x) => x.id === newCust)?.doc?.customerText || '', assigned_to: me?.id, tags: [] }}
        onClose={() => setNewCust(null)} onSaved={(c: Customer) => { upd(newCust, { customerId: c.id }); setNewCust(null); reload(); }} />}
    </div>
  );
}
