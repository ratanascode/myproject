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

/** Sizes: 1 = one full-size row per colour (up to four colours), 2 = two columns (five or more). Photo on the left of each colour, large type. */
const SIZES = {
  1: { width: 1080, photo: 500, text: 22, name: 28, price: 34, info: 18, title: 42, gap: 36, tileGap: 32 },
  2: { width: 1800, photo: 340, text: 20, name: 25, price: 25, info: 16, title: 38, gap: 36, tileGap: 28 },
} as const;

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
 * A wide picture: each colour is a row with its photo on the left and the price and stock beside it. Made to send on Telegram as a PNG.
 */
export const StockCard = React.forwardRef<HTMLDivElement, { rows: StockCardRow[]; company: string; contact?: string; logo?: string | null; logoRatio?: number; date: string; bg?: string; forName?: string }>(
  function StockCard({ rows, company, contact, logo, logoRatio, date, bg: bgId, forName }, ref) {
    const bg = cardBg(bgId);
    // up to four colours: one full-size row each (as big as a one-colour picture); five or more: two columns
    const cols = rows.length <= 4 ? 1 : 2;
    const S = SIZES[cols];
    const pad = bg.panel ? 28 : 0;
    const withPrice = rows.some((r) => r.price);
    return (
      <div ref={ref} style={{ width: S.width, boxSizing: 'border-box', padding: pad, color: '#111', fontFamily: 'Inter, system-ui, sans-serif', fontSize: S.text, lineHeight: 1.35,
        background: bg.css.startsWith('#') ? bg.css : `${bg.css} center / ${bg.size || 'auto'} ${bg.size === 'cover' ? 'no-repeat' : 'repeat'}, #f4f1eb`,
        border: bg.panel ? 'none' : '2px solid #111' }}>
        <div style={{ padding: '30px 36px 28px', boxSizing: 'border-box', ...(bg.panel ? { background: 'rgba(255,255,255,0.98)', borderRadius: 16, boxShadow: '0 4px 18px rgba(0,0,0,0.22)' } : {}) }}>
          {/* top line: the logo (large, its empty border cut away) · price & stock · date */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, minHeight: 44 }}>
            {logo ? <img src={logo} alt={company} style={{ ...(logoRatio ? logoBox(cols, logoRatio) : { maxHeight: 112, maxWidth: 420 }), objectFit: 'contain', display: 'block', flexShrink: 0 }} />
              : <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '0.03em' }}>{company}</div>}
            <div style={{ fontSize: 16, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#555', whiteSpace: 'nowrap' }}>{withPrice ? 'Price & stock' : 'Stock'} · {fmt(date)}</div>
          </div>
          <div style={{ marginTop: 12, paddingBottom: 10, borderBottom: '4px solid #111', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
            <div style={{ fontSize: S.title, fontWeight: 600, lineHeight: 1.1 }}>{forName ? forName : rows.length === 1 ? rows[0].label : `${rows.length} colours`}</div>
            {forName && <div style={{ fontSize: 15, color: '#555', whiteSpace: 'nowrap' }}>{rows.length} colour{rows.length === 1 ? '' : 's'}</div>}
          </div>

          {/* one row per colour: photo on the left; name, price, details and stock beside it */}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: S.gap, marginTop: 26 }}>
            {rows.map((r, i) => { const named = rows.length === 1 && !forName; return (
              <div key={i} style={{ display: 'flex', gap: S.tileGap, alignItems: 'center', minWidth: 0 }}>
                {r.c.image
                  ? <img src={pic(r.c.image)} alt="" style={{ width: S.photo, height: S.photo, flexShrink: 0, objectFit: 'cover', borderRadius: 14, display: 'block', background: '#eee' }} />
                  : <div style={{ width: S.photo, height: S.photo, flexShrink: 0, borderRadius: 14, background: '#eee', display: 'grid', placeItems: 'center', color: '#888', fontSize: 14 }}>no photo</div>}
                <div style={{ flex: 1, minWidth: 0 }}>
                  {!named && <div style={{ fontSize: S.name, fontWeight: 700, lineHeight: 1.2 }}>{r.label}</div>}
                  {r.price && <div style={{ fontSize: named ? S.price + 2 : S.price, fontWeight: 700, lineHeight: 1.2, marginTop: named ? 0 : 4 }}>{r.price}</div>}
                  {r.info && <div style={{ color: '#666', fontSize: S.info, marginTop: 4 }}>{r.info}</div>}
                  <div style={{ marginTop: 12 }}>
                    {!r.w ? <Line k="Stock" v="please ask us" />
                      : <>
                        {r.w.belgium && r.w.belgium.qty > 0
                          ? <Line k="Belgium stock" v={m(r.w.belgium.qty)} strong low={r.w.belgium.qty <= LOW_STOCK_M} />
                          : <Line k="Belgium stock" v="none" low />}
                        {r.w.production.map((l) => <Line key={l.date} k={`New production ${fmt(l.date)}`} v={m(l.qty)} />)}
                        {!r.w.production.length && r.w.madeToOrder && <Line k="More" v="made to order" />}
                      </>}
                  </div>
                </div>
              </div>
            ); })}
          </div>

          {/* message */}
          <div style={{ marginTop: 28, borderTop: '1px solid #111', paddingTop: 10, display: 'flex', justifyContent: 'space-between', gap: 20, alignItems: 'flex-end' }}>
            <div style={{ fontStyle: 'italic', fontSize: 19, flex: 1 }}>Stock changes every day. Please confirm when you order.</div>
            <div style={{ fontSize: 18, textAlign: 'right', flexShrink: 0 }}>{[company, contact].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
      </div>
    );
  });
