'use client';
import React from 'react';
import type { Colour } from '@/lib/types';
import type { ColourStock } from '@/app/api/stock/route';
import { colourImage } from '@/lib/catalog';
import { cardBg } from '@/lib/postcardStyles';

export type StockCardRow = { label: string; c: Colour; info: string; price?: string; w?: ColourStock };

const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const m = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} m`;
/** Acacia pictures go through the CRM so they can be drawn into the PNG: the large picture, made as big as the saved photo (sharp, not stretched) */
const pic = (url: string) => { const id = url.match(/cdn\.twinbru\.com\/ods\/assets\/([0-9a-f-]{36})\//i)?.[1]; return id ? `/api/stock/image/${id}.jpg?size=card` : colourImage(url, 'Preview'); };

/** Belgium stock at or below this many metres is marked low (orange), to warn the customer. */
export const LOW_STOCK_M = 30;

/** One line of stock: what, how much. `low` marks the amount orange, with the words "Low stock". */
function Line({ k, v, strong, low }: { k: string; v: string; strong?: boolean; low?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '0.42em 0', borderTop: '1px solid #d6d6d6' }}>
      <span style={{ color: '#555' }}>{k}</span>
      <span style={{ fontWeight: strong ? 700 : 600, whiteSpace: 'nowrap' }}>
        {low && v !== 'none' && <span style={{ color: '#C2410C', fontSize: '0.72em', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', marginRight: 8 }}>Low stock</span>}
        <span style={low ? { background: '#FDBA74', color: '#7C2D12', padding: '0.06em 0.45em', borderRadius: 6 } : undefined}>{v}</span>
      </span>
    </div>
  );
}

/** One colour: its photo on the left and the price and stock beside it, large type. */
const ONE = { width: 1080, photo: 500, text: 22, price: 36, info: 18, title: 42, tileGap: 32 } as const;
/**
 * Two or more colours: side by side, each with its photo on top (a landscape crop) and its price and stock under it.
 * Vertical ('tall'): two to a row. Horizontal ('wide'): three to a row. One size of photo and type for every picture,
 * so each is as sharp as the next; at most PER_PICTURE colours make one picture (more make more pictures).
 */
const TILE = { tile: 560, text: 21, name: 26, price: 32, info: 17 } as const;
export const PER_PICTURE = 6;
export type CardLayout = 'tall' | 'wide';
const colsFor = (n: number, layout: CardLayout) => (layout === 'wide' ? (n <= 3 ? n : n === 4 ? 2 : 3) : Math.min(n, 2));
const GAP = 40, INNER = 36;

/** The logo's space at the top: about the same area whatever its shape (a wide name gets width, a round mark gets height). */
const LOGO = { 1: { area: 48000, maxH: 170, maxW: 480 }, 2: { area: 64000, maxH: 190, maxW: 560 } } as const;
function logoBox(cols: 1 | 2, ratio: number) {
  const L = LOGO[cols];
  let h = Math.min(L.maxH, Math.sqrt(L.area / ratio)), w = h * ratio;
  if (w > L.maxW) { w = L.maxW; h = w / ratio; }
  return { width: Math.round(w), height: Math.round(h) };
}

/**
 * Price and stock for a customer, in the style of the customer postcards: the same fabric background and white card.
 * One colour beside its photo, or several colours side by side (two or three to a row). Made to send on Telegram.
 */
export const StockCard = React.forwardRef<HTMLDivElement, { rows: StockCardRow[]; company: string; contact?: string; logo?: string | null; logoRatio?: number; date: string; bg?: string; forName?: string;
  layout?: CardLayout; page?: number; pages?: number }>(
  function StockCard({ rows, company, contact, logo, logoRatio, date, bg: bgId, forName, layout = 'tall', page = 1, pages = 1 }, ref) {
    const bg = cardBg(bgId);
    const n = rows.length, one = n === 1;
    const cols = one ? 1 : colsFor(n, layout);
    const T = TILE;
    const pad = bg.panel ? 28 : 0;
    const width = one ? ONE.width : cols * T.tile + (cols - 1) * GAP + INNER * 2 + pad * 2;
    const withPrice = rows.some((r) => r.price);
    const stock = (r: StockCardRow) => (!r.w ? <Line k="Stock" v="please ask us" />
      : <>
        {r.w.belgium && r.w.belgium.qty > 0
          ? <Line k="Belgium stock" v={m(r.w.belgium.qty)} strong low={r.w.belgium.qty <= LOW_STOCK_M} />
          : <Line k="Belgium stock" v="none" low />}
        {r.w.production.map((l) => <Line key={l.date} k={`New production ${fmt(l.date)}`} v={m(l.qty)} />)}
        {!r.w.production.length && r.w.madeToOrder && <Line k="More" v="made to order" />}
      </>);
    const photo = (r: StockCardRow, w: number, h: number) => (r.c.image
      ? <img src={pic(r.c.image)} alt="" style={{ width: w, height: h, flexShrink: 0, objectFit: 'cover', borderRadius: 14, display: 'block', background: '#eee' }} />
      : <div style={{ width: w, height: h, flexShrink: 0, borderRadius: 14, background: '#eee', display: 'grid', placeItems: 'center', color: '#888', fontSize: 14 }}>no photo</div>);
    return (
      <div ref={ref} style={{ width, boxSizing: 'border-box', padding: pad, color: '#111', fontFamily: 'Inter, system-ui, sans-serif', fontSize: one ? ONE.text : T.text, lineHeight: 1.35,
        background: bg.css.startsWith('#') ? bg.css : `${bg.css} center / ${bg.size || 'auto'} ${bg.size === 'cover' ? 'no-repeat' : 'repeat'}, #f4f1eb`,
        border: bg.panel ? 'none' : '2px solid #111' }}>
        <div style={{ padding: `30px ${INNER}px 28px`, boxSizing: 'border-box', ...(bg.panel ? { background: 'rgba(255,255,255,0.98)', borderRadius: 16, boxShadow: '0 4px 18px rgba(0,0,0,0.22)' } : {}) }}>
          {/* top line: the logo (large, its empty border cut away) · price & stock · date */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, minHeight: 44 }}>
            {logo ? <img src={logo} alt={company} style={{ ...(logoRatio ? logoBox(one ? 1 : 2, logoRatio) : { maxHeight: 112, maxWidth: 420 }), objectFit: 'contain', display: 'block', flexShrink: 0 }} />
              : <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '0.03em' }}>{company}</div>}
            <div style={{ fontSize: 16, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#555', whiteSpace: 'nowrap' }}>{withPrice ? 'Price & stock' : 'Stock'} · {fmt(date)}</div>
          </div>
          <div style={{ marginTop: 12, paddingBottom: 10, borderBottom: '4px solid #111', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
            <div style={{ fontSize: ONE.title, fontWeight: 600, lineHeight: 1.1 }}>{forName ? forName : rows.length === 1 ? rows[0].label : `${rows.length} colours`}</div>
            {(forName || pages > 1) && <div style={{ fontSize: 17, color: '#555', whiteSpace: 'nowrap' }}>
              {[forName ? `${n} colour${n === 1 ? '' : 's'}` : '', pages > 1 ? `Picture ${page} of ${pages}` : ''].filter(Boolean).join(' · ')}</div>}
          </div>

          {one ? (
            // one colour: photo on the left; price, details and stock beside it
            <div style={{ display: 'flex', gap: ONE.tileGap, alignItems: 'center', marginTop: 26 }}>
              {photo(rows[0], ONE.photo, ONE.photo)}
              <div style={{ flex: 1, minWidth: 0 }}>
                {forName && <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.2 }}>{rows[0].label}</div>}
                {rows[0].price && <div style={{ fontSize: ONE.price, fontWeight: 700, lineHeight: 1.2, marginTop: forName ? 4 : 0 }}>{rows[0].price}</div>}
                {rows[0].info && <div style={{ color: '#666', fontSize: ONE.info, marginTop: 4 }}>{rows[0].info}</div>}
                <div style={{ marginTop: 12 }}>{stock(rows[0])}</div>
              </div>
            </div>
          ) : (
            // several colours: side by side, photo on top, the name, price, details and stock under it
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, ${T.tile}px)`, columnGap: GAP, rowGap: GAP + 8, marginTop: 28 }}>
              {rows.map((r, i) => (
                <div key={i} style={{ minWidth: 0 }}>
                  {photo(r, T.tile, Math.round(T.tile * 0.75))}
                  <div style={{ fontSize: T.name, fontWeight: 700, lineHeight: 1.2, marginTop: 18 }}>{r.label}</div>
                  {r.price && <div style={{ fontSize: T.price, fontWeight: 700, lineHeight: 1.2, marginTop: 4 }}>{r.price}</div>}
                  {r.info && <div style={{ color: '#666', fontSize: T.info, marginTop: 4, minHeight: `${2 * 1.35}em` }}>{r.info}</div>}
                  <div style={{ marginTop: 12 }}>{stock(r)}</div>
                </div>
              ))}
            </div>
          )}

          {/* message */}
          <div style={{ marginTop: 28, borderTop: '1px solid #111', paddingTop: 10, display: 'flex', justifyContent: 'space-between', gap: 20, alignItems: 'flex-end' }}>
            <div style={{ fontStyle: 'italic', fontSize: 19, flex: 1 }}>Stock changes every day. Please confirm when you order.</div>
            <div style={{ fontSize: 18, textAlign: 'right', flexShrink: 0 }}>{[company, contact].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
      </div>
    );
  });
