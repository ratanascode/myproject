'use client';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/db';
import { Swatch } from '@/components/Swatch';
import { Btn, Empty, Input } from '@/components/ui';
import { StockCard, LOW_STOCK_M, PER_PICTURE, type StockCardRow, type CardLayout } from '@/components/StockCard';
import { Icon } from '@/components/Icon';
import { colourImage } from '@/lib/catalog';
import { cls } from '@/lib/utils';
import { nodeToPng, nodeToJpeg, downloadDataUrl } from '@/lib/exporter';
import { useTrimmedPicture } from '@/lib/trimPicture';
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
export function StockLookup({ products, collections, priceOf, listName, company: coName, contact: coContact, barStart, barEnd, notice }: {
  products: Product[]; collections: Collection[];
  /** in the search bar that stays at the top: before the search box (the page name on bigger screens) and after it (the country) */
  barStart?: ReactNode; barEnd?: ReactNode;
  /** a short line under the bar (e.g. no prices yet) */
  notice?: ReactNode;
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
  // vertical (two colours to a row) or horizontal (three to a row); remembered on this device
  const [layout, setLayoutS] = useState<CardLayout>('tall');
  useEffect(() => { try { const v = localStorage.getItem('pref:stockcard-layout'); if (v === 'wide' || v === 'tall') setLayoutS(v); } catch {} }, []);
  const setLayout = (v: CardLayout) => { setLayoutS(v); try { localStorage.setItem('pref:stockcard-layout', v); } catch {} };
  const [list, setList] = useState(false); // the list of picked colours, opened from the bar
  const [busy, setBusy] = useState('');
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const ready = useRef<{ key: string; files: File[] } | null>(null); // pictures made, waiting for a second tap on Send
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
  const priceText = (h: Hit) => (priceOf ? priceOf(h) : h.p.price ? `${money(h.p.price)}${h.p.unit ? ` / ${h.p.unit}` : ''}` : null);
  const rowOf = (h: Hit): StockCardRow => ({ label: colourLabel(h.p.name, h.c), c: h.c, w: stockOf(h),
    info: [h.p.width_cm ? `Width ${h.p.width_cm} cm` : '', h.p.composition].filter(Boolean).join(' · '),
    price: cardPrice ? priceText(h) || undefined : undefined });
  // at most PER_PICTURE colours make one picture, so photos and words stay full size: more colours, more pictures
  const pages: Hit[][] = [];
  for (let i = 0; i < card.length; i += PER_PICTURE) pages.push(card.slice(i, i + PER_PICTURE));
  useEffect(() => { if (!card.length) setList(false); }, [card.length]);
  const waiting = card.some((h) => !stockOf(h) && (res[dKey(h)]?.loading || 0) > 0);
  // the logo heads every country's pictures; the footer names the branch when its price list gives one
  const company = coName || appName, logo = (settings.company as any).logo as string | undefined;
  const trimmed = useTrimmedPicture(logo); // the logo without its empty border, so it can be shown larger
  const fileName = (i: number, ext: string) => `stock_${pages[i].map((h) => colourLabel(h.p.name, h.c)).join('_').replace(/[^\w-]+/g, '_').slice(0, 50)}${pages.length > 1 ? `_${i + 1}of${pages.length}` : ''}.${ext}`;

  /** Picture i, always at twice its size: one colour or six, every picture is equally sharp. */
  async function picture(i: number, type: 'png' | 'jpg') {
    const node = cardRefs.current[i];
    if (!node) throw new Error('no card');
    await Promise.all(Array.from(node.querySelectorAll('img')).map((im) => (im.complete ? null : new Promise((ok) => { im.onload = im.onerror = ok; }))));
    await new Promise((ok) => setTimeout(ok, 150)); // background pictures
    // a high-quality JPEG looks the same as a PNG, at a fraction of the size, so it sends quickly; copying needs a PNG
    return type === 'png' ? nodeToPng(node, 2) : nodeToJpeg(node, 2, 0.92);
  }
  const sel = () => [layout, bg, cardPrice, forName, ...card.map(hk)].join('|');
  async function act(kind: 'save' | 'copy' | 'share', only?: number) {
    setBusy(only == null ? kind : `${kind}${only}`);
    const which = only == null ? pages.map((_, i) => i) : [only];
    // a phone or tablet lets a page download only one file per tap, so several pictures go through its share menu
    // instead, where "Save Images" puts them all in Photos at once
    const sheet = kind === 'share' || (kind === 'save' && which.length > 1 && canShare && touch);
    try {
      if (kind === 'save' && !sheet) {
        for (const i of which) { downloadDataUrl(await picture(i, 'jpg'), fileName(i, 'jpg')); await new Promise((ok) => setTimeout(ok, 600)); }
        if (which.length > 1) toast(`${which.length} pictures saved. If one is missing, let this site download several files (the browser asks at the top), or use Save on each picture in your list.`, 'ok');
      } else if (kind === 'copy') {
        const blob = await (await fetch(await picture(which[0], 'png'))).blob();
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast(`${pages.length > 1 ? `Picture ${which[0] + 1}` : 'Picture'} copied: paste it in the Telegram chat (Ctrl+V)`, 'ok');
      } else {
        const key = sel() + '#' + which.join();
        let files = ready.current?.key === key ? ready.current.files : null;
        if (!files) {
          files = [];
          for (const i of which) files.push(new File([await (await fetch(await picture(i, 'jpg'))).blob()], fileName(i, 'jpg'), { type: 'image/jpeg' }));
          ready.current = { key, files };
        }
        if (kind === 'save') toast(`Choose “Save ${files.length} Images” to put all ${files.length} pictures in Photos`, 'ok');
        try { await navigator.share({ files, title: 'Price & stock' }); ready.current = null; }
        catch (e: any) {
          // the phone allows sharing only right after a tap: making several pictures can take longer, so they wait for one more tap
          if (e?.name === 'NotAllowedError') { toast(`${files.length > 1 ? `All ${files.length} pictures` : 'Picture'} ready: tap ${kind === 'save' ? 'Save' : 'Send'} again`, 'ok'); return; }
          throw e;
        }
      }
      audit('export', 'product', card[0]?.p.id || '', `Stock card (${which.length} picture${which.length === 1 ? '' : 's'}): ${which.flatMap((i) => pages[i]).map((h) => colourLabel(h.p.name, h.c)).join(', ')}`);
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast(kind === 'copy' ? 'This browser cannot copy pictures. Use “Save” instead.' : 'Could not make the picture. Try “Save”.', 'bad');
    } finally { setBusy(''); }
  }
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] });
  const touch = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches; // a phone or tablet
  const canCopy = typeof ClipboardItem !== 'undefined';
  const [help, setHelp] = useState(false);
  // the longer search hint fits from tablet width up
  const [wide, setWide] = useState(true);
  useEffect(() => { const m = window.matchMedia('(min-width: 768px)'); const f = () => setWide(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const [opts, setOpts] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  /** One colour as a card: photo, name and price, then the stock. Tap it to add it to the customer picture. */
  const item = (h: Hit) => {
    const r = res[dKey(h)]; const w = r ? webColour(r.colours, h.c)?.w : undefined;
    const on = inCard(h);
    const name = colourLabel(h.p.name, h.c);
    const meta = [h.p.brand, h.col && h.col.name !== h.p.name ? h.col.name : '', h.p.width_cm ? `${h.p.width_cm} cm` : '', h.p.composition].filter(Boolean).join(' · ');
    const price = priceOf ? priceOf(h) : h.p.price ? `${money(h.p.price)}${h.p.unit ? ` / ${h.p.unit}` : ''}` : null;
    const qty = w?.belgium && w.belgium.qty > 0 ? w.belgium.qty : 0;
    const low = !!w && qty <= LOW_STOCK_M;
    return (
      <label key={h.p.id + h.c.name + h.c.code}
        className={cls('relative flex gap-3 md:gap-4 rounded-2xl border bg-bg p-3 md:p-4 cursor-pointer transition-colors', on ? 'border-brand ring-2 ring-brand/25' : 'border-line/70 hover:border-muted/50')}>
        <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(h)} aria-label={`Add ${name} to the picture`} />
        <span className="relative shrink-0">
          {h.c.image
            ? <img src={colourImage(h.c.image, 'Thumbnail')} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-16 w-16 md:h-20 md:w-20 rounded-xl object-cover bg-soft" />
            : <span className="h-16 w-16 md:h-20 md:w-20 rounded-xl bg-soft grid place-items-center text-[11px] text-muted">no photo</span>}
          {/* ticked for the picture */}
          <span aria-hidden="true" className={cls('absolute -left-1.5 -top-1.5 h-6 w-6 rounded-full border-2 grid place-items-center transition-colors', on ? 'bg-brand border-brand text-brandfg' : 'bg-bg/90 border-line')}>
            {on && <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block font-semibold text-[15px] md:text-[17px] leading-snug truncate">{name}</span>
              {meta && <span className="block text-xs md:text-sm text-muted truncate" title={meta}>{meta}</span>}
            </span>
            <span className="shrink-0 text-right font-semibold text-[15px] md:text-[17px] whitespace-nowrap">
              {price || <span className="text-xs md:text-sm font-normal text-muted">not in {listName || 'the'} price list</span>}
            </span>
          </span>
          {!w && (!r || r.loading > 0) ? <span className="mt-2.5 block h-4 w-44 rounded bg-panel animate-pulse" aria-label="Checking stock" />
            : !w && r?.error ? <span className="mt-2 block text-sm"><span className="text-bad">{r.error}</span> <button type="button" className="underline text-xs ml-1" onClick={(e) => { e.preventDefault(); retry(dKey(h)); }}>Try again</button></span>
            : !w ? <span className="mt-2 block text-sm text-muted">Not found on the website under this design and colour.</span>
            : <>
              <span className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm md:text-[15px]">
                <span className="text-muted">Belgium stock</span>
                {low && qty > 0 && <span className="text-[11px] font-bold uppercase tracking-wide text-[#C2410C]">Low stock</span>}
                <span className={cls('font-semibold tabular-nums', low && 'rounded-md bg-[#FDBA74] px-1.5 text-[#7C2D12]')}>{qty ? metres(qty) : 'none'}</span>
                {qty > 0 && <span className="text-xs md:text-sm text-muted">ready {short(w.belgium!.date)} · {daysFrom(w.belgium!.date, w.updated || today)} days</span>}
              </span>
              {(w.production.length > 0 || w.madeToOrder) && (
                <span className="mt-1.5 flex flex-wrap gap-1.5">
                  {w.production.map((l) => <span key={l.date} className="rounded-full bg-panel px-2 py-0.5 text-xs md:text-[13px]"><b className="font-semibold">{metres(l.qty)}</b> · {short(l.date)}</span>)}
                  {w.madeToOrder && <span className="rounded-full bg-panel px-2 py-0.5 text-xs md:text-[13px] text-muted">made to order from {short(w.madeToOrder)}</span>}
                </span>
              )}
              <span className="mt-1.5 block text-[11px] md:text-xs text-muted">Order takes 7–10 working days · <a className="underline" href={w.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>website</a>
                {h.p.collection_id && <> · <Link className="underline" href={`/products/collections/${h.p.collection_id}`} onClick={(e) => e.stopPropagation()}>collection</Link></>}</span>
            </>}
        </span>
      </label>
    );
  };

  return (
    <div>
      {/* the search bar: stays at the top while the results scroll */}
      <div className="sticky top-12 md:top-0 z-20 -mx-4 px-4 py-2.5 md:-mx-6 md:px-6 md:py-3 lg:-mx-8 lg:px-8 bg-bg/95 border-b border-line/70">
        <div className="flex items-center gap-2 md:gap-3">
          {barStart}
          <div className="relative flex-1 min-w-0">
            <Icon name="search" size={19} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <input id="stock-q" type="search" autoFocus enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)}
              placeholder={wide ? "Design or colour, e.g. Moonglade 01" : "Design or colour"} aria-label="Design and colour, as the customer wrote it"
              className="field h-11 md:h-12 w-full rounded-xl border border-line bg-canvas/60 pl-10 pr-9 text-base md:text-[17px] [&::-webkit-search-cancel-button]:hidden" />
            {q && <button type="button" onClick={() => setQ('')} aria-label="Clear the search" className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 grid place-items-center rounded-lg text-muted hover:text-fg"><Icon name="close" size={18} /></button>}
          </div>
          <button type="button" onClick={() => setHelp((x) => !x)} aria-expanded={help} aria-label="How the stock check works" title="How the stock check works"
            className={cls('h-11 w-8 md:h-12 md:w-12 shrink-0 grid place-items-center rounded-xl md:border md:border-line text-muted hover:text-fg', help && 'bg-soft text-brand md:border-transparent')}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
          </button>
          {barEnd}
        </div>
        {help && (
          <div className="mt-2 rounded-xl bg-panel p-3 text-xs md:text-sm text-muted leading-relaxed">
            Stock comes live from the Acacia website: <b className="text-fg">Belgium stock</b> (ready in about 7–10 working days) and new production with its dates. Malaysia stock is not shown.
            Designs that are not in your product list are looked up on the Acacia website. Tap colours to add them to a picture for the customer; you can search again and add more. Tap the count in the bottom bar to see or change your picked colours. Up to 6 colours make one picture; more make more pictures.
          </div>
        )}
      </div>
      {notice && <div className="mt-3 text-sm text-muted">{notice}</div>}

      {card.length > 0 && <div aria-hidden style={{ position: 'fixed', left: -10000, top: 0 }}>
        {pages.map((pg, i) => (
          <StockCard key={i} ref={(el) => { cardRefs.current[i] = el; }} rows={pg.map(rowOf)} company={company} contact={coName ? coContact || undefined : coContact || settings.company.phone}
            logo={trimmed?.src || logo} logoRatio={trimmed?.ratio} date={today} bg={bg} forName={forName.trim()} layout={layout} page={i + 1} pages={pages.length} />
        ))}
      </div>}

      <div className="mt-3 md:mt-4">
        {!terms.length ? (
          <div className="rounded-2xl border border-dashed border-line p-6 md:p-8 text-center text-sm md:text-base text-muted">
            <Icon name="sell" size={28} className="mx-auto mb-2 opacity-60" />
            Type a design or colour to see its price and stock.
            <div className="mt-1 text-xs md:text-sm">Tap colours to send the customer a picture.</div>
          </div>
        ) : !rows.length ? (
          webBusy ? <div className="rounded-2xl bg-bg border border-line/70 p-4 text-sm text-muted">Not in your product list. Looking on the Acacia website…</div>
          : wantWeb && web?.error ? <Empty action={<Btn onClick={() => setWeb(null)}>Try again</Btn>}>{web.error}</Empty>
          : <Empty>No colour matches “{q.trim()}”{wantWeb ? ' in your product list or on the Acacia website' : ''}. Check the design name and colour.</Empty>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2.5 md:gap-3 xl:grid-cols-2">
              {rows.map((h, i) => (
                <Fragment key={h.p.id + h.c.name + h.c.code}>
                  {i === shown.length && <div className="xl:col-span-2 pt-2 text-xs md:text-sm text-muted"><b className="text-fg">From the Acacia website</b>{priceOf ? '' : ' · not in your product list, so no price yet'}</div>}
                  {item(h)}
                </Fragment>
              ))}
            </div>
            <div className="mt-3 space-y-1 text-xs md:text-sm text-muted">
              {hits.length > shown.length && <p>{hits.length >= 40 ? 'Many' : hits.length - shown.length} more colours match. Type more of the name (e.g. the colour code) to narrow it down.</p>}
              {hits.length > 0 && webOk && (askWeb !== qKey
                ? <p>Not the design you need? <button className="underline" onClick={() => setAskWeb(qKey)}>Look on the Acacia website too</button></p>
                : webBusy ? <p>Looking on the Acacia website…</p>
                : web?.error ? <p><span className="text-bad">{web.error}</span> <button className="underline" onClick={() => setWeb(null)}>Try again</button></p>
                : !webHits.length ? <p>Nothing else on the Acacia website for “{q.trim()}”.</p> : null)}
            </div>
          </>
        )}
      </div>

      {/* the customer picture: stays at the bottom while colours are ticked */}
      {card.length > 0 && (
        <div className="sticky bottom-[calc(var(--bottom-nav,0px)+0.5rem)] md:bottom-4 z-20 mt-4">
          <div className="rounded-2xl border border-line bg-bg shadow-lg p-2.5 md:p-3">
            {list && (
              // every colour picked so far, from every design, in the pictures they will make
              <div id="picked-list" className="mb-2.5 pb-2 border-b border-line/60 max-h-[45vh] overflow-y-auto overscroll-contain">
                <div className="flex items-center justify-between gap-2 pb-1 text-xs text-muted">
                  <span>{pages.length > 1 ? `Every ${PER_PICTURE} colours make one picture.` : 'Your picked colours, from every design.'}</span>
                  <button type="button" className="shrink-0 underline hover:text-fg" onClick={() => { setCard([]); setOpts(false); }}>Clear all</button>
                </div>
                {pages.map((pg, i) => (
                  <div key={i} className={i ? 'mt-2' : ''}>
                    {pages.length > 1 && (
                      <div className="flex items-center justify-between gap-2 pt-1 text-xs font-semibold text-muted">
                        <span>Picture {i + 1} · {pg.length} colour{pg.length === 1 ? '' : 's'}</span>
                        <span className="flex items-center gap-1 font-medium">
                          {canCopy && <button type="button" disabled={!!busy || waiting} onClick={() => act('copy', i)} className="hidden md:inline-flex h-8 items-center rounded-lg px-2.5 hover:bg-panel hover:text-fg disabled:opacity-50">{busy === `copy${i}` ? 'Copying…' : 'Copy'}</button>}
                          <button type="button" disabled={!!busy || waiting} onClick={() => act('save', i)} className="h-8 rounded-lg px-2.5 hover:bg-panel hover:text-fg disabled:opacity-50">{busy === `save${i}` ? 'Making…' : 'Save'}</button>
                        </span>
                      </div>
                    )}
                    <ul className="divide-y divide-line/60">
                      {pg.map((h) => {
                        const w = stockOf(h), qty = w?.belgium && w.belgium.qty > 0 ? w.belgium.qty : 0, name = colourLabel(h.p.name, h.c);
                        return (
                          <li key={hk(h)} className="flex items-center gap-2.5 py-1.5">
                            {h.c.image ? <img src={colourImage(h.c.image, 'Thumbnail')} alt="" className="h-10 w-10 rounded-lg object-cover bg-soft shrink-0" /> : <span className="h-10 w-10 rounded-lg bg-soft shrink-0" />}
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium truncate">{name}</span>
                              <span className="block text-xs text-muted truncate">{[cardPrice ? priceText(h) : null, w ? `Belgium ${qty ? metres(qty) : 'none'}` : 'checking stock…'].filter(Boolean).join(' · ')}</span>
                            </span>
                            <button type="button" onClick={() => toggle(h)} aria-label={`Take ${name} off the picture`} title="Take off"
                              className="h-9 w-9 shrink-0 grid place-items-center rounded-lg text-muted hover:text-bad hover:bg-panel"><Icon name="close" size={18} /></button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setList((x) => !x)} aria-expanded={list} aria-controls="picked-list" title={list ? 'Hide the list' : 'See and change your picked colours'}
                className="min-w-0 flex-1 text-left rounded-lg -my-1 -ml-1 px-1 py-1 hover:bg-panel">
                <span className="flex items-center gap-1 text-sm md:text-[15px] font-semibold">
                  {card.length} colour{card.length === 1 ? '' : 's'}<span className="hidden md:inline">{pages.length > 1 ? ` · ${pages.length} pictures` : ' for the picture'}</span>
                  <Icon name="keyboard_arrow_down" size={18} className={cls('text-muted transition-transform', !list && 'rotate-180')} />
                </span>
                <span className="block text-xs text-muted truncate">{list ? 'Tap to hide the list' : pages.length > 1 ? <><span className="md:hidden">{pages.length} pictures · </span>tap to see your list</> : card.map((h) => colourLabel(h.p.name, h.c)).join(', ')}</span>
              </button>
              <button type="button" onClick={() => setOpts((x) => !x)} aria-expanded={opts} aria-label="Picture options" title="Picture options"
                className={cls('h-9 w-9 md:h-10 md:w-auto md:px-3 shrink-0 grid md:flex md:items-center md:gap-1.5 place-items-center rounded-lg text-sm text-muted hover:text-fg hover:bg-panel', opts && 'bg-panel text-fg')}>
                <Icon name="tune" size={19} /><span className="hidden md:inline">Options</span>
              </button>
              {canShare && <Btn variant="primary" className="md:h-10" disabled={!!busy || waiting} onClick={() => act('share')}>{busy === 'share' ? 'Making…' : 'Send…'}</Btn>}
              <Btn variant={canShare ? undefined : 'primary'} className="md:h-10" disabled={!!busy || waiting} onClick={() => act('save')}>{busy === 'save' ? 'Making…' : waiting ? 'Checking…' : <><span className="md:hidden">{pages.length > 1 ? `Save ${pages.length}` : 'Save'}</span><span className="hidden md:inline">{pages.length > 1 ? `Save ${pages.length} pictures` : 'Save picture'}</span></>}</Btn>
              {canCopy && pages.length === 1 && <Btn className="hidden md:inline-flex md:h-10" disabled={!!busy || waiting} onClick={() => act('copy')}>{busy === 'copy' ? 'Copying…' : 'Copy picture'}</Btn>}
              <button type="button" onClick={() => { setCard([]); setOpts(false); }} aria-label="Clear the picture" title="Clear" className="h-9 w-9 md:h-10 md:w-10 shrink-0 grid place-items-center rounded-lg text-muted hover:text-fg hover:bg-panel"><Icon name="close" size={19} /></button>
            </div>
            {opts && (
              <div className="mt-2.5 pt-2.5 border-t border-line/60 flex flex-wrap items-center gap-2 text-sm">
                <input className="field h-9 rounded-lg border border-line bg-bg px-2.5 text-sm flex-1 min-w-[10rem]" value={forName} onChange={(e) => setForName(e.target.value)} placeholder="For (customer, optional)" aria-label="Customer name on the picture" />
                <select className="h-9 rounded-lg border border-line bg-bg px-2 text-sm" value={bg} onChange={(e) => setBg(e.target.value)} aria-label="Background">{CARD_BGS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={cardPrice} onChange={(e) => setCardPrice(e.target.checked)} />Show price</label>
                <div role="radiogroup" aria-label="Picture layout" className="flex rounded-lg border border-line overflow-hidden">
                  {(['tall', 'wide'] as const).map((v) => (
                    <button key={v} type="button" role="radio" aria-checked={layout === v} onClick={() => setLayout(v)} title={v === 'tall' ? 'Two colours to a row' : 'Three colours to a row'}
                      className={cls('h-9 px-3', layout === v ? 'bg-brand text-brandfg' : 'hover:bg-panel')}>{v === 'tall' ? 'Vertical' : 'Horizontal'}</button>
                  ))}
                </div>
                <span className="w-full text-xs text-muted">Up to {PER_PICTURE} colours a picture. Vertical: 2 to a row. Horizontal: 3 to a row.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
