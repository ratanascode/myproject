'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { Btn, Crumbs, Denied, Empty, Field, Input } from '@/components/ui';
import { CustomerForm } from '@/components/CustomerForm';
import { toast } from '@/components/Toast';
import { buildTemplate, fillItems, fromLayout, key, readItems, setLineDiscount } from '@/lib/grid';
import { fillBillTo } from '@/lib/billTo';
import { layoutValues, quoteNumber } from '@/lib/documents';
import { addDays, cls, rateOn, today } from '@/lib/utils';
import type { Colour, Customer, GroupPrice, Layout, Product, Quotation } from '@/lib/types';
import { DiscountPct } from '@/components/DiscountPct';
import { colourLabel, coloursText, designLabel, lineCode } from '@/lib/catalog';
import { Swatch } from '@/components/Swatch';
import { useDebounced } from '@/lib/useDebounced';

interface Line { p: Product; qty: number; price: number; colour?: Colour }

export default function Page() { return <Suspense><QuickQuote /></Suspense>; }

function QuickQuote() {
  const sp = useSearchParams();
  const router = useRouter();
  const { t, can, me, money, settings, rates, audit } = useApp();
  const { customers, products, profiles, quotations, sales, collections, reload } = useData(['customers', 'products', 'profiles', 'quotations', 'sales', 'collections']);
  const [step, setStep] = useState(sp.get('customer') ? 2 : 1);
  const [cid, setCid] = useState(sp.get('customer') || '');
  const [cqLive, setCq] = useState(''); const cq = useDebounced(cqLive);
  const [pqLive, setPq] = useState(''); const pq = useDebounced(pqLive);
  const [lines, setLines] = useState<Line[]>([]);
  const [pct, setPct] = useState(0);   // discount off the retail price, the same on every line
  // the design new quotations use: does it have a VAT line?
  const [hasVat, setHasVat] = useState(true);
  useEffect(() => { db.all<Layout>('layouts', 60_000).then((ls) => { const l = ls.find((x) => x.kind === 'quotation' && x.is_default); setHasVat(!l || Object.values(l.grid.cells as Record<string, { v: string }>).some((c) => /VAT/i.test(c.v || ''))); }).catch(() => {}); }, []);
  const [days, setDays] = useState(String(settings.quote.validity_days));
  const [busy, setBusy] = useState(false);
  const [newCust, setNewCust] = useState(false);
  const [gps, setGps] = useState<GroupPrice[]>([]);
  useEffect(() => { db.all<GroupPrice>('group_prices', 60_000).then(setGps).catch(() => {}); }, []);

  const c = customers.find((x) => x.id === cid) || null;
  // start with the discount this customer had on their last quotation
  useEffect(() => {
    if (!cid) return;
    const prev = quotations.filter((x) => x.customer_id === cid && x.grid?.meta?.discountPct).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
    setPct(prev?.grid.meta.discountPct || 0);
  }, [cid, quotations.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [openP, setOpenP] = useState<string | null>(null);
  const colName = useMemo(() => new Map(collections.map((x) => [x.id, x.name])), [collections]);
  const priceFor = (p: Product) => gps.find((g) => g.product_id === p.id && g.group_name === c?.group_name)?.price ?? p.price;
  // products this customer bought before, with the last price they paid
  const bought = useMemo(() => {
    const m = new Map<string, { date: string; price: number }>();
    sales.filter((s) => s.customer_id === cid && s.sku).forEach((s) => { const x = m.get(s.sku!); if (!x || s.date > x.date) m.set(s.sku!, { date: s.date, price: s.unit_price }); });
    return m;
  }, [sales, cid]);
  const plist = useMemo(() => {
    const act = products.filter((p) => p.active !== false);
    const terms = pq.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length) return act.filter((p) => terms.every((t) => `${p.sku} ${p.name} ${p.brand} ${colName.get(p.collection_id || '') || ''} ${coloursText(p.colours)}`.toLowerCase().includes(t))).slice(0, 40);
    const before = act.filter((p) => bought.has(p.sku)).sort((a, b) => (bought.get(b.sku)!.date > bought.get(a.sku)!.date ? 1 : -1));
    return before.length ? before.slice(0, 20) : act.slice(0, 20);
  }, [products, pq, bought, colName]);

  if (!can('quotations', 'create')) return <Denied />;
  const net = (price: number) => price * (1 - pct / 100);
  const sub = lines.reduce((a, l) => a + l.qty * net(l.price), 0);
  const vat = hasVat ? sub * (settings.quote.vat_pct / 100) : 0;
  const total = sub + vat;
  const add = (p: Product, colour?: Colour) => setLines((ls) => { const i = ls.findIndex((l) => l.p.id === p.id && l.colour?.name === colour?.name); if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l)); return [...ls, { p, qty: 1, price: priceFor(p), colour }]; });
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));

  async function create() {
    if (!c || !lines.length) return;
    setBusy(true);
    try {
      const date = today(); const valid = addDays(date, +days || settings.quote.validity_days);
      const number = quoteNumber(settings, quotations, date);
      const layout = (await db.all<Layout>('layouts', 60_000).catch(() => [])).find((l) => l.kind === 'quotation' && l.is_default) || null;
      const itemRows = Math.max(settings.quote.item_rows, lines.length);
      let g = layout
        ? fromLayout(layout.grid, layoutValues({ number, date, ref1: valid, customer: c, salesPerson: me?.name, validDays: +days || settings.quote.validity_days }))
        : buildTemplate({ company: settings.company, number, date, validUntil: valid, customer: { name: c.name, company: c.company, contact_person: c.contact_person, phone: c.phone, address: c.address }, salesPerson: me?.name, terms: settings.quote.terms, footer: settings.quote.footer, vatPct: settings.quote.vat_pct, itemRows });
      if (layout) g = fillBillTo(g, c) || g;
      g = fillItems(g, lines.map((l) => ({ sku: lineCode(l.p, l.colour), name: designLabel(l.p, l.colour), unit: l.p.unit || '', qty: l.qty, price: l.price })));
      if (pct) g = setLineDiscount(g, pct);
      const rate = rateOn(rates, date);
      const [q] = await db.insert<Quotation>('quotations', { number, customer_id: c.id, date, valid_until: valid, status: 'draft', total: readItems(g, rate).total, rate, grid: g, created_by: me?.id, sales_person: c.assigned_to || me?.id });
      await audit('create', 'quotation', q.id, `${number} (quick)`);
      toast(`Quotation ${number} created`);
      router.push(`/quotations/${q.id}`);
    } catch (e: any) { toast('Could not create the quotation: ' + (e.message || e), 'bad'); setBusy(false); }
  }

  const Steps = () => (
    <ol className="flex gap-1 mb-4" aria-label="Steps">
      {['Customer', 'Products', 'Review'].map((s, i) => (
        <li key={s} className="flex-1"><button disabled={i + 1 > step && !(i === 1 && c) && !(i === 2 && c && lines.length)} onClick={() => setStep(i + 1)}
          className={cls('w-full h-1.5 rounded-full', i + 1 <= step ? 'bg-brand' : 'bg-line')} aria-label={`Step ${i + 1}: ${s}`} />
          <span className={cls('block text-[11px] mt-1', i + 1 === step ? 'text-fg font-medium' : 'text-muted')}>{i + 1}. {s}</span></li>
      ))}
    </ol>
  );

  return (
    <div className="max-w-xl mx-auto pb-28">
      <Crumbs items={[{ label: t('quotations'), href: '/quotations' }, { label: 'Quick quotation' }]} />
      <h1 className="text-xl font-semibold mb-3">Quick quotation</h1>
      <Steps />

      {step === 1 && (
        <div className="space-y-3">
          <Input autoFocus placeholder="Search customer name or phone…" value={cqLive} onChange={(e) => setCq(e.target.value)} className="h-11 text-base" />
          <div className="surface divide-y divide-line overflow-hidden">
            {customers.filter((x) => !cq || `${x.name} ${x.company} ${x.phone}`.toLowerCase().includes(cq.toLowerCase())).slice(0, 30).map((x) => (
              <button key={x.id} onClick={() => { setCid(x.id); setStep(2); }} className="w-full text-left px-4 py-3 hover:bg-panel flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-panel grid place-items-center overflow-hidden text-xs font-semibold shrink-0">{x.logo ? <img src={x.logo} alt="" className="max-w-[85%] max-h-[85%] object-contain" /> : x.name.slice(0, 2).toUpperCase()}</span>
                <span className="min-w-0"><span className="block font-medium truncate">{x.name}</span><span className="block text-xs text-muted truncate">{[x.phone, x.group_name].filter(Boolean).join(' · ')}</span></span>
              </button>
            ))}
          </div>
          {can('customers', 'create') && <Btn className="w-full h-11" onClick={() => setNewCust(true)}>+ New customer</Btn>}
        </div>
      )}

      {step === 2 && c && (
        <div className="space-y-3">
          <div className="surface px-4 py-3 flex items-center justify-between gap-2 text-sm"><span>For <b>{c.name}</b></span><button className="underline text-muted" onClick={() => setStep(1)}>Change</button></div>
          <Input autoFocus placeholder="Search product, code or brand…" value={pqLive} onChange={(e) => setPq(e.target.value)} className="h-11 text-base" />
          {!pq && bought.size > 0 && <p className="text-xs text-muted">Products {c.name} bought before:</p>}
          <div className="surface divide-y divide-line overflow-hidden">
            {plist.map((p) => {
              const n = lines.filter((l) => l.p.id === p.id).reduce((a, l) => a + l.qty, 0);
              const b = bought.get(p.sku);
              const hasCol = (p.colours?.length || 0) > 0;
              return (
                <div key={p.id}>
                  <button onClick={() => (hasCol ? setOpenP(openP === p.id ? null : p.id) : add(p))} className="w-full text-left px-4 py-2.5 hover:bg-panel flex items-center gap-3">
                    <span className="min-w-0 flex-1"><span className="block truncate">{p.name}</span><span className="block text-xs text-muted truncate">{[colName.get(p.collection_id || '') || p.brand, p.sku, hasCol ? `${p.colours!.length} colours` : ''].filter(Boolean).join(' · ')}{b ? ` · last paid ${money(b.price)}` : ''}</span></span>
                    <span className="text-sm tabular-nums">{money(priceFor(p))}</span>
                    <span className={cls('w-8 h-8 rounded-full grid place-items-center text-sm shrink-0', n ? 'bg-brand text-brandfg' : 'border border-line')}>{n || (hasCol ? '▾' : '+')}</span>
                  </button>
                  {openP === p.id && <div className="px-4 pb-3 flex flex-wrap gap-1.5">{p.colours!.map((c) => {
                    const k = lines.find((l) => l.p.id === p.id && l.colour?.name === c.name);
                    return <button key={c.name + c.code} onClick={() => add(p, c)} className={cls('btn-fx h-9 px-3 rounded-full border text-sm inline-flex items-center gap-1.5', c.image && 'pl-1', k ? 'bg-brand text-brandfg border-brand' : 'border-line bg-bg')}><Swatch c={c} size={28} />{colourLabel(c)}{k ? ` ×${k.qty}` : ''}</button>;
                  })}</div>}
                </div>
              );
            })}
            {!plist.length && <Empty icon="search" action={pq ? <Btn variant="primary" onClick={() => setPq('')}>Clear search</Btn> : null}>{pq ? 'No products found. Try the design name, colour or code.' : 'No products yet. Add your price list on the Products page first.'}</Empty>}
          </div>
        </div>
      )}

      {step === 3 && c && (
        <div className="space-y-3">
          <div className="surface px-4 py-3 flex items-center justify-between text-sm"><span>For <b>{c.name}</b></span><button className="underline text-muted" onClick={() => setStep(1)}>Change</button></div>
          <div className="surface divide-y divide-line">
            {lines.map((l, i) => (
              <div key={l.p.id} className="px-4 py-3">
                <div className="flex justify-between gap-2 text-sm"><span className="min-w-0 truncate">{designLabel(l.p, l.colour)}</span><span className="tabular-nums font-medium">{money(l.qty * net(l.price))}</span></div>
                <div className="flex items-center gap-2 mt-2">
                  <button className="w-9 h-9 rounded-lg border border-line text-lg" aria-label="Less" onClick={() => setLine(i, { qty: l.qty - 1 })}>−</button>
                  <input inputMode="decimal" aria-label="Quantity" className="w-16 h-9 rounded-lg border border-line bg-bg text-center" value={l.qty} onChange={(e) => setLine(i, { qty: +e.target.value || 0 })} />
                  <button className="w-9 h-9 rounded-lg border border-line text-lg" aria-label="More" onClick={() => setLine(i, { qty: l.qty + 1 })}>+</button>
                  <span className="text-xs text-muted ml-1">{l.p.unit} ×</span>
                  <input inputMode="decimal" aria-label="Unit price" className="w-24 h-9 rounded-lg border border-line bg-bg text-right px-2" value={l.price} onChange={(e) => setLine(i, { price: +e.target.value || 0 })} />
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Discount off retail price (every line)" className="col-span-2"><DiscountPct value={pct} onChange={setPct} /></Field>
            <Field label="Valid for (days)"><Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></Field>
          </div>
          <div className="surface p-4 text-sm space-y-1">
            {pct > 0 && <>
              <div className="flex justify-between text-muted"><span>At retail price</span><span className="tabular-nums">{money(lines.reduce((a, l) => a + l.qty * l.price, 0))}</span></div>
              <div className="flex justify-between text-muted"><span>Wholesale discount {pct}%</span><span className="tabular-nums">−{money(lines.reduce((a, l) => a + l.qty * l.price, 0) - sub)}</span></div>
            </>}
            <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{money(sub)}</span></div>
            {hasVat && settings.quote.vat_pct > 0 && <div className="flex justify-between"><span>VAT {settings.quote.vat_pct}%</span><span className="tabular-nums">{money(vat)}</span></div>}
            <div className="flex justify-between font-semibold text-base pt-1 border-t border-line"><span>Total</span><span className="tabular-nums">{money(total, undefined, 'BOTH')}</span></div>
          </div>
          <p className="text-xs text-muted">This makes the full A4 quotation. You can still change anything on the page afterwards, then print or download the PDF.</p>
        </div>
      )}

      {/* sticky bottom bar */}
      {step > 1 && (
        <div className="fixed inset-x-0 z-30 border-t border-line/70 bg-bg px-4 py-3 md:pl-[calc(14rem+1rem)]" style={{ bottom: 'var(--bottom-nav, 0px)' }}>
          <div className="max-w-xl mx-auto flex items-center gap-3">
            <div className="flex-1 min-w-0 text-sm"><div className="font-semibold tabular-nums">{money(total)}</div><div className="text-xs text-muted">{lines.length} item{lines.length === 1 ? '' : 's'}{hasVat && settings.quote.vat_pct > 0 ? ' · incl. VAT' : ''}</div></div>
            {step === 2 && <Btn variant="primary" className="h-11 px-5" disabled={!lines.length} onClick={() => setStep(3)}>Review →</Btn>}
            {step === 3 && <><Btn className="h-11" onClick={() => setStep(2)}>← Products</Btn><Btn variant="primary" className="h-11 px-5" disabled={busy || !lines.length} onClick={create}>{busy ? 'Creating…' : 'Create quotation'}</Btn></>}
          </div>
        </div>
      )}
      {newCust && <CustomerForm open onClose={() => setNewCust(false)} profiles={profiles} groups={Array.from(new Set(customers.map((x) => x.group_name || '').filter(Boolean)))} onSaved={(x: Customer) => { reload(); setCid(x.id); setStep(2); }} />}
      <p className="text-center text-xs text-muted mt-6">Prefer the full page? <Link className="underline" href={`/quotations/new${cid ? `?customer=${cid}` : ''}`}>Open the A4 editor</Link></p>
    </div>
  );
}
