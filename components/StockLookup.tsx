'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/db';
import { Swatch } from '@/components/Swatch';
import { Btn, Empty, Input } from '@/components/ui';
import { StockCard, type StockCardRow } from '@/components/StockCard';
import { nodeToPng, downloadDataUrl } from '@/lib/exporter';
import { toast } from '@/components/Toast';
import { CARD_BGS } from '@/lib/postcardStyles';
import type { Collection, Colour, Product } from '@/lib/types';
import type { ColourStock } from '@/app/api/stock/route';

/** How a customer writes a colour: "Moonglade 01-Cactus". */
export const colourLabel = (design: string, c: Colour) => `${design} ${c.code ? `${c.code}-` : ''}${c.name}`;
const plain = (s: string) => s.toLowerCase().replace(/\*/g, '').replace(/\s*[-–]\s*/g, '-').replace(/\s+/g, ' ').trim();

type Hit = { p: Product; col?: Collection; c: Colour };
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
export function StockLookup({ products, collections }: { products: Product[]; collections: Collection[] }) {
  const { money, settings, audit } = useApp();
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
  const stockOf = (h: Hit) => { const r = res[dKey(h)]; return r ? webColour(r.colours, h.c)?.w : undefined; };
  const cardRows: StockCardRow[] = card.map((h) => ({ label: colourLabel(h.p.name, h.c), c: h.c, w: stockOf(h),
    info: [h.p.width_cm ? `Width ${h.p.width_cm} cm` : '', h.p.composition].filter(Boolean).join(' · '),
    price: cardPrice && h.p.price ? `${money(h.p.price)}${h.p.unit ? ` / ${h.p.unit}` : ''}` : undefined }));
  const waiting = card.some((h) => !stockOf(h) && (res[dKey(h)]?.loading || 0) > 0);
  const company = settings.company.name, logo = (settings.company as any).logo as string | undefined;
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
        <p className="text-xs text-muted mt-1.5">Stock comes live from the Acacia website: Belgium stock (ready in about 7–10 working days) and new production. Malaysia stock is not shown. Tick colours to make a picture (PNG) to send the customer; you can search again and tick more.</p>
      </div>
      {card.length > 0 && (
        <div className="card p-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Picture for the customer: {card.length} colour{card.length === 1 ? '' : 's'}</span>
          <span className="text-xs text-muted truncate max-w-[40ch]">{card.map((h) => colourLabel(h.p.name, h.c)).join(', ')}</span>
          <input className="h-8 rounded-lg border border-line bg-bg px-2.5 text-sm outline-none focus:border-fg w-44 ml-auto" value={forName} onChange={(e) => setForName(e.target.value)} placeholder="For (customer, optional)" aria-label="Customer name on the picture" />
          <select className="h-8 rounded-lg border border-line bg-bg px-2 text-sm" value={bg} onChange={(e) => setBg(e.target.value)} aria-label="Background">{CARD_BGS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={cardPrice} onChange={(e) => setCardPrice(e.target.checked)} />Show price</label>
          {canShare && <Btn variant="primary" disabled={!!busy || waiting} onClick={() => act('share')}>{busy === 'share' ? 'Making…' : 'Send…'}</Btn>}
          <Btn variant={canShare ? undefined : 'primary'} disabled={!!busy || waiting} onClick={() => act('png')}>{busy === 'png' ? 'Making…' : waiting ? 'Checking stock…' : 'Save PNG'}</Btn>
          {typeof ClipboardItem !== 'undefined' && <Btn disabled={!!busy || waiting} onClick={() => act('copy')}>{busy === 'copy' ? 'Copying…' : 'Copy picture'}</Btn>}
          <Btn onClick={() => setCard([])}>Clear</Btn>
        </div>
      )}
      {card.length > 0 && <div aria-hidden style={{ position: 'fixed', left: -10000, top: 0 }}>
        <StockCard ref={cardRef} rows={cardRows} company={company} contact={settings.company.phone} logo={logo} date={new Date().toISOString().slice(0, 10)} bg={bg} forName={forName.trim()} />
      </div>}
      {!terms.length ? null : !hits.length ? <Empty>No colour matches “{q.trim()}”. Check the design name and colour, or import the catalogue first.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="p-3 w-8"><span className="sr-only">Add to picture</span></th><th className="p-3">Design and colour</th><th className="p-3 text-right">Price</th><th className="p-3">Belgium stock</th><th className="p-3">New production</th></tr></thead>
            <tbody>
              {shown.map((h) => {
                const r = res[dKey(h)]; const w = r ? webColour(r.colours, h.c)?.w : undefined;
                const from = w?.updated || new Date().toISOString().slice(0, 10);
                return (
                  <tr key={h.p.id + h.c.name + h.c.code} className="border-t border-line align-top">
                    <td className="p-3 pr-0 pt-4"><input type="checkbox" checked={inCard(h)} onChange={() => toggle(h)} aria-label={`Add ${colourLabel(h.p.name, h.c)} to the picture`} title="Add to the picture for the customer" /></td>
                    <td className="p-3">
                      <div className="flex items-center gap-2"><Swatch c={h.c} size={32} />
                        <div><div className="font-medium">{colourLabel(h.p.name, h.c)}</div>
                          <div className="text-xs text-muted">{[h.p.brand, h.col && h.col.name !== h.p.name ? h.col.name : '', h.p.width_cm ? `${h.p.width_cm} cm` : '', h.p.composition].filter(Boolean).join(' · ')}</div></div></div>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap font-medium">{h.p.price ? `${money(h.p.price)}${h.p.unit ? ` / ${h.p.unit}` : ''}` : <span className="text-muted">no price</span>}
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
                          <div className="text-[11px] text-muted mt-1">Website updated {w.updated ? fmtDate(w.updated) : '—'} · <a className="underline" href={w.url} target="_blank" rel="noreferrer">open on website</a></div>
                        </td>
                      </>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {hits.length > shown.length && <p className="text-xs text-muted p-3 border-t border-line">{hits.length >= 40 ? 'Many' : hits.length - shown.length} more colours match. Type more of the name (e.g. the colour code) to narrow it down.</p>}
        </div>
      )}
    </div>
  );
}
