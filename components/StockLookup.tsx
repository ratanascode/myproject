'use client';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/db';
import { Swatch } from '@/components/Swatch';
import { Btn, Empty, Input } from '@/components/ui';
import { StockCard, type StockCardRow } from '@/components/StockCard';
import { nodeToPng, downloadDataUrl } from '@/lib/exporter';
import { toast } from '@/components/Toast';
import { CARD_BGS } from '@/lib/postcardStyles';
import type { Collection, Colour, Product } from '@/lib/types';
import type { ColourStock, WebDesign } from '@/app/api/stock/route';

/** How a customer writes a colour: "Moonglade 01-Cactus". */
export const colourLabel = (design: string, c: Colour) => `${design} ${c.code ? `${c.code}-` : ''}${c.name}`;
const plain = (s: string) => s.toLowerCase().replace(/\*/g, '').replace(/\s*[-–]\s*/g, '-').replace(/\s+/g, ' ').trim();

export type Hit = { p: Product; col?: Collection; c: Colour };
type Result = { colours: ColourStock[]; loading: number; error?: string };

const fmtDate = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const daysFrom = (d: string, from: string) => Math.round((Date.parse(d) - Date.parse(from)) / 86400000);
const metres = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} m`;

/** The website's colour for one of ours: same code and name, else same code, else same name. */
function webColour(list: ColourStock[], c: Colour) {
  const code = (c.code || '').trim().toLowerCase(), name = plain(c.name);
  const split = (s: string) => { const m = s.match(/^\s*([0-9A-Za-z]{1,6})\s*[-–]\s*(.+)$/); return m ? { code: m[1].toLowerCase(), name: plain(m[2]) } : { code: '', name: plain(s) }; };
  const ws = list.map((w) => ({ w, ...split(w.name) }));
  return (code && ws.find((x) => x.code === code && x.name === name)) || (code && ws.find((x) => x.code === code)) || ws.find((x) => x.name === name);
}

/** Products → Price & stock: type what the customer wrote, see your price and the stock on the Acacia website. */
export function StockLookup({ products, collections, priceOf, listName, company: coName, contact: coContact }: {
  products: Product[]; collections: Collection[];
  /** a country's price for this design and colour (Stock & Price); left out = our product list price */
  priceOf?: (h: Hit) => string | null; listName?: string;
  /** name and phone on the customer picture (a branch's own) */
  company?: string | null; contact?: string | null;
}) {
  const { money, settings, audit, appName } = useApp();
  const [card, setCard] = useState<Hit[]>([]); // colours picked for the picture to send
  const [cardPrice, setCardPrice] = useState(true);
  const [forName, setForName] = useState('');
  const [bg, setBgS] = useState<string>('linen');
  // the same background as the customer postcards, unless changed here
  useEffect(() => { try { setBgS(localStorage.getItem('pref:stockcard-bg') || localStorage.getItem('pref:postcard-bg') || (settings as any).postcard_bg || 'linen'); } catch {} }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setBg = (id: string) => { setBgS(id); try { localStorage.setItem('pref:stockcard-bg', id); } catch {} };
  const [busy, setBusy] = useState('');
  const cardRef = useRef<HTMLDivElement>(null);
  const hk = (h: Hit) => `${h.p.id}|${h.c.code || ''}|${h.c.name}`;
  const inCard = (h: Hit) => card.some((x) => hk(x) === hk(h));
  const toggle = (h: Hit) => setCard((l) => (l.some((x) => hk(x) === hk(h)) ? l.filter((x) => hk(x) !== hk(h)) : [...l, h]));
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Record<string, Result>>({});
  const asked = useRef(new Set<string>());
  // designs that are not in our product list are looked up on the Acacia website itself
  const [web, setWeb] = useState<{ key: string; loading: boolean; error?: string; designs: WebDesign[] } | null>(null);
  const [askWeb, setAskWeb] = useState(''); // the search someone asked to look up on the website as well
  const colById = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);

  // every colour of every design, with the text it can be found by
  const all = useMemo(() => products.filter((p) => p.active !== false).flatMap((p) => {
    const col = colById.get(p.collection_id || '');
    return (p.colours || []).map((c) => ({ p, col, c, text: plain(`${col?.name || ''} ${p.name} ${colourLabel(p.name, c)} ${c.code || ''} ${p.sku || ''} ${p.brand}`) }));
  }), [products, colById]);

  const terms = plain(q).split(' ').filter((t) => t && t !== '-');
  const hits: Hit[] = useMemo(() => (terms.length ? all.filter((h) => terms.every((t) => h.text.includes(t))).slice(0, 40) : []), [all, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const designs = Array.from(new Set(hits.map((h) => h.p.id))).slice(0, 4);
  const dKey = (h: Hit) => `${h.col?.name || ''}|${h.p.name}`;

  // ask the website for the stock of the designs found (a short pause while typing)
  useEffect(() => {
    const keys = Array.from(new Set(hits.filter((h) => designs.includes(h.p.id)).map(dKey)));
    if (!keys.length) return;
    const t = setTimeout(async () => {
      const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
      keys.forEach((k) => {
        const [collection, design] = k.split('|');
        // only the colours that match what was typed (all of them when it is just the design name)
        const mine = hits.filter((h) => dKey(h) === k);
        const all = products.filter((p) => `${colById.get(p.collection_id || '')?.name || ''}|${p.name}` === k).reduce((a, p) => a + (p.colours?.length || 0), 0);
        const colours = mine.length < all ? mine.map((h) => (h.c.code ? `${h.c.code}-${h.c.name}` : h.c.name).replace(/,/g, ' ')).join(',') : '';
        const ask = k + '#' + colours;
        if (asked.current.has(ask) || asked.current.has(k + '#')) return; // already asked (or asked for every colour)
        asked.current.add(ask);
        const upd = (f: (x: Result) => Result) => setRes((r) => ({ ...r, [k]: f(r[k] || { colours: [], loading: 0 }) }));
        upd((x) => ({ ...x, loading: x.loading + 1, error: undefined }));
        fetch(`/api/stock?collection=${encodeURIComponent(collection)}&design=${encodeURIComponent(design)}${colours ? `&colours=${encodeURIComponent(colours)}` : ''}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
          .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }))
          .then(({ ok, j }) => {
            if (!ok) { asked.current.delete(ask); return upd((x) => ({ ...x, loading: x.loading - 1, error: j.error || 'Could not check the stock.' })); }
            const got: ColourStock[] = j.colours || [];
            upd((x) => ({ ...x, loading: x.loading - 1, colours: [...x.colours.filter((c) => !got.some((g) => g.id === c.id)), ...got] }));
          })
          .catch(() => { asked.current.delete(ask); upd((x) => ({ ...x, loading: x.loading - 1, error: 'Could not reach the CRM server. Check the internet and try again.' })); });
      });
    }, 450);
    return () => clearTimeout(t);
  }, [q, hits.length]); // eslint-disable-line react-hooks/exhaustive-deps

  function retry(k: string) { setRes((r) => { const n = { ...r }; delete n[k]; return n; }); setQ((x) => x + ' '); setTimeout(() => setQ((x) => x.trimEnd()), 0); }

  const shown = hits.filter((h) => designs.includes(h.p.id));

  // Not in our product list (or asked to look further): search the Acacia website for the design.
  const qKey = terms.join(' ');
  const webOk = qKey.replace(/[^\p{L}]/gu, '').length >= 3;
  const wantWeb = webOk && (!hits.length || askWeb === qKey);
  useEffect(() => {
    if (!wantWeb || (web && web.key === qKey && !web.error)) return;
    const key = qKey;
    const t = setTimeout(async () => {
      setWeb({ key, loading: true, designs: [] });
      try {
        const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
        const r = await fetch(`/api/stock?search=${encodeURIComponent(key)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not check the Acacia website.');
        const found: WebDesign[] = j.designs || [];
        // their stock came with them
        setRes((old) => {
          const n = { ...old };
          found.forEach((d) => { const k = `${d.collection}|${d.design}`; n[k] = { colours: [...(n[k]?.colours || []).filter((c) => !d.colours.some((g) => g.id === c.id)), ...d.colours], loading: n[k]?.loading || 0 }; });
          return n;
        });
        setWeb((w) => (w && w.key === key ? { key, loading: false, designs: found } : w));
      } catch (e: any) {
        setWeb((w) => (w && w.key === key ? { key, loading: false, designs: [], error: e?.message === 'Failed to fetch' ? 'Could not reach the CRM server. Check the internet and try again.' : e?.message || 'Could not check the Acacia website.' } : w));
      }
    }, 500);
    return () => clearTimeout(t);
  }, [qKey, wantWeb]); // eslint-disable-line react-hooks/exhaustive-deps

  // the website's designs as rows like ours: no price (not in our price list), photo and stock from the website
  const webHits: Hit[] = useMemo(() => {
    if (!web || web.key !== qKey) return [];
    const mine = new Set(shown.map(dKey));
    return web.designs.flatMap((d) => {
      const col = { id: `web-col-${d.designId}`, brand: 'Acacia', name: d.collection } as Collection;
      if (mine.has(`${col.name}|${d.design}`)) return [];
      const colours: Colour[] = d.colours.map((c) => { const m = c.name.match(/^\s*([0-9A-Za-z]{1,6})\s*[-–]\s*(.+)$/); return { code: m ? m[1] : '', name: m ? m[2].trim() : c.name, ...(c.image ? { image: c.image } : {}) }; });
      const p = { id: `web-${d.designId}`, brand: 'Acacia', sku: `D${d.designId}`, name: d.design, unit: 'm', price: 0, active: true, colours,
        ...(d.width ? { width_cm: d.width } : {}), ...(d.composition ? { composition: d.composition } : {}) } as unknown as Product;
      return colours.map((c) => ({ p, col, c }));
    });
  }, [web, qKey, shown.map((h) => h.p.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = [...shown, ...webHits];
  const webBusy = wantWeb && (!web || web.key !== qKey || web.loading);
  const stockOf = (h: Hit) => { const r = res[dKey(h)]; return r ? webColour(r.colours, h.c)?.w : undefined; };
  const cardRows: StockCardRow[] = card.map((h) => ({ label: colourLabel(h.p.name, h.c), c: h.c, w: stockOf(h),
    info: [h.p.width_cm ? `Width ${h.p.width_cm} cm` : '', h.p.composition].filter(Boolean).join(' · '),
    price: !cardPrice ? undefined : priceOf ? priceOf(h) || undefined : h.p.price ? `${money(h.p.price)}${h.p.unit ? ` / ${h.p.unit}` : ''}` : undefined }));
  const waiting = card.some((h) => !stockOf(h) && (res[dKey(h)]?.loading || 0) > 0);
  // the logo heads every country's pictures; the footer names the branch when its price list gives one
  const company = coName || appName, logo = (settings.company as any).logo as string | undefined;
  const fileName = () => `stock_${card.map((h) => colourLabel(h.p.name, h.c)).join('_').replace(/[^\w-]+/g, '_').slice(0, 60)}.png`;

  async function picture() {
    if (!cardRef.current) throw new Error('no card');
    await Promise.all(Array.from(cardRef.current.querySelectorAll('img')).map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; }))));
    await new Promise((ok) => setTimeout(ok, 150)); // background pictures
    return nodeToPng(cardRef.current, 2);
  }
  async function act(kind: 'png' | 'copy' | 'share') {
    setBusy(kind);
    try {
      const url = await picture();
      if (kind === 'png') downloadDataUrl(url, fileName());
      else {
        const blob = await (await fetch(url)).blob();
        if (kind === 'copy') { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Picture copied: paste it in the Telegram chat (Ctrl+V)', 'ok'); }
        else { const file = new File([blob], fileName(), { type: 'image/png' }); await navigator.share({ files: [file], title: 'Price & stock' }); }
      }
      audit('export', 'product', card[0]?.p.id || '', `Stock card PNG: ${card.map((h) => colourLabel(h.p.name, h.c)).join(', ')}`);
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast(kind === 'copy' ? 'This browser cannot copy pictures. Use “Save PNG” instead.' : 'Could not make the picture. Try “Save PNG”.', 'bad');
    } finally { setBusy(''); }
  }
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] });
  return (
    <div className="space-y-3">
      <div className="card p-4">
        <label className="text-sm font-medium" htmlFor="stock-q">Design and colour, as the customer wrote it</label>
        <Input id="stock-q" autoFocus className="mt-1.5 !h-10 !text-base" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Moonglade 01-Cactus" />
        <p className="text-xs text-muted mt-1.5">Stock comes live from the Acacia website: Belgium stock (ready in about 7–10 working days) and new production. Malaysia stock is not shown. Designs that are not in your product list are looked up on the Acacia website. Tick colours to make a picture (PNG) to send the customer; you can search again and tick more.</p>
      </div>
      {card.length > 0 && (
        <div className="card p-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Picture for the customer: {card.length} colour{card.length === 1 ? '' : 's'}</span>
          <span className="text-xs text-muted truncate max-w-[40ch]">{card.map((h) => colourLabel(h.p.name, h.c)).join(', ')}</span>
          <input className="h-8 rounded-lg border border-line bg-bg px-2.5 text-sm field w-44 ml-auto" value={forName} onChange={(e) => setForName(e.target.value)} placeholder="For (customer, optional)" aria-label="Customer name on the picture" />
          <select className="h-8 rounded-lg border border-line bg-bg px-2 text-sm" value={bg} onChange={(e) => setBg(e.target.value)} aria-label="Background">{CARD_BGS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={cardPrice} onChange={(e) => setCardPrice(e.target.checked)} />Show price</label>
          {canShare && <Btn variant="primary" disabled={!!busy || waiting} onClick={() => act('share')}>{busy === 'share' ? 'Making…' : 'Send…'}</Btn>}
          <Btn variant={canShare ? undefined : 'primary'} disabled={!!busy || waiting} onClick={() => act('png')}>{busy === 'png' ? 'Making…' : waiting ? 'Checking stock…' : 'Save PNG'}</Btn>
          {typeof ClipboardItem !== 'undefined' && <Btn disabled={!!busy || waiting} onClick={() => act('copy')}>{busy === 'copy' ? 'Copying…' : 'Copy picture'}</Btn>}
          <Btn onClick={() => setCard([])}>Clear</Btn>
        </div>
      )}
      {card.length > 0 && <div aria-hidden style={{ position: 'fixed', left: -10000, top: 0 }}>
        <StockCard ref={cardRef} rows={cardRows} company={company} contact={coName ? coContact || undefined : coContact || settings.company.phone} logo={logo} date={new Date().toISOString().slice(0, 10)} bg={bg} forName={forName.trim()} />
      </div>}
      {!terms.length ? null : !rows.length ? (
        webBusy ? <div className="card p-4 text-sm text-muted">Not in your product list. Looking on the Acacia website…</div>
        : wantWeb && web?.error ? <Empty action={<Btn onClick={() => setWeb(null)}>Try again</Btn>}>{web.error}</Empty>
        : <Empty>No colour matches “{q.trim()}”{wantWeb ? ' in your product list or on the Acacia website' : ''}. Check the design name and colour.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="p-3 w-8"><span className="sr-only">Add to picture</span></th><th className="p-3">Design and colour</th><th className="p-3 text-right">Price</th><th className="p-3">Belgium stock</th><th className="p-3">New production</th></tr></thead>
            <tbody>
              {rows.map((h, i) => {
                const r = res[dKey(h)]; const w = r ? webColour(r.colours, h.c)?.w : undefined;
                const from = w?.updated || new Date().toISOString().slice(0, 10);
                return (
                  <Fragment key={h.p.id + h.c.name + h.c.code}>
                  {i === shown.length && <tr className="border-t border-line bg-panel/60"><td colSpan={5} className="px-3 py-2 text-xs text-muted"><b className="text-fg">From the Acacia website</b>{priceOf ? '' : ' · not in your product list, so no price yet'}</td></tr>}
                  <tr className="border-t border-line align-top">
                    <td className="p-3 pr-0 pt-4"><input type="checkbox" checked={inCard(h)} onChange={() => toggle(h)} aria-label={`Add ${colourLabel(h.p.name, h.c)} to the picture`} title="Add to the picture for the customer" /></td>
                    <td className="p-3">
                      <div className="flex items-center gap-2"><Swatch c={h.c} size={32} />
                        <div><div className="font-medium">{colourLabel(h.p.name, h.c)}</div>
                          <div className="text-xs text-muted">{[h.p.brand, h.col && h.col.name !== h.p.name ? h.col.name : '', h.p.width_cm ? `${h.p.width_cm} cm` : '', h.p.composition].filter(Boolean).join(' · ')}</div></div></div>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap font-medium">{priceOf ? (priceOf(h) || <span className="text-muted font-normal">not in {listName || 'this'} price list</span>) : h.p.price ? `${money(h.p.price)}${h.p.unit ? ` / ${h.p.unit}` : ''}` : <span className="text-muted font-normal">{h.p.id.startsWith('web-') ? 'not in price list' : 'no price'}</span>}
                      {h.p.collection_id && <div><Link className="text-xs text-muted underline" href={`/products/collections/${h.p.collection_id}`}>collection</Link></div>}</td>
                    {!w && (!r || r.loading > 0) ? <td className="p-3 text-muted" colSpan={2}>Checking the website…</td>
                      : !w && r?.error ? <td className="p-3" colSpan={2}><span className="text-bad">{r.error}</span> <button className="underline text-xs ml-1" onClick={() => retry(dKey(h))}>Try again</button></td>
                      : !w ? <td className="p-3 text-muted" colSpan={2}>Not found on the website under this design and colour.</td>
                      : <>
                        <td className="p-3 whitespace-nowrap">{w.belgium && w.belgium.qty > 0
                          ? <><div className="font-medium">{metres(w.belgium.qty)}</div><div className="text-xs text-muted">ready {fmtDate(w.belgium.date)} · in {daysFrom(w.belgium.date, from)} days</div></>
                          : <span className="text-muted">None</span>}</td>
                        <td className="p-3">
                          {w.production.map((l) => <div key={l.date} className="whitespace-nowrap"><span className="font-medium">{metres(l.qty)}</span> <span className="text-xs text-muted">on {fmtDate(l.date)}</span></div>)}
                          {!w.production.length && <span className="text-muted">None planned</span>}
                          {w.madeToOrder && <div className="text-xs text-muted mt-0.5">More: made to order, from {fmtDate(w.madeToOrder)} (ask customer service)</div>}
                          <div className="text-[11px] text-muted mt-1">Order takes 7–10 working days · <a className="underline" href={w.url} target="_blank" rel="noreferrer">open on website</a></div>
                        </td>
                      </>}
                  </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {hits.length > shown.length && <p className="text-xs text-muted p-3 border-t border-line">{hits.length >= 40 ? 'Many' : hits.length - shown.length} more colours match. Type more of the name (e.g. the colour code) to narrow it down.</p>}
          {hits.length > 0 && webOk && (askWeb !== qKey
            ? <p className="text-xs text-muted p-3 border-t border-line">Not the design you need? <button className="underline" onClick={() => setAskWeb(qKey)}>Look on the Acacia website too</button></p>
            : webBusy ? <p className="text-xs text-muted p-3 border-t border-line">Looking on the Acacia website…</p>
            : web?.error ? <p className="text-xs p-3 border-t border-line"><span className="text-bad">{web.error}</span> <button className="underline" onClick={() => setWeb(null)}>Try again</button></p>
            : !webHits.length ? <p className="text-xs text-muted p-3 border-t border-line">Nothing else on the Acacia website for “{q.trim()}”.</p> : null)}
        </div>
      )}
    </div>
  );
}
