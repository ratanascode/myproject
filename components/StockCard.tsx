'use client';
import React from 'react';
import type { Colour } from '@/lib/types';
import type { ColourStock } from '@/app/api/stock/route';
import { colourImage } from '@/lib/catalog';
import { cardBg } from '@/lib/postcardStyles';

export type StockCardRow = { label: string; c: Colour; info: string; price?: string; w?: ColourStock };

const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const m = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} m`;
/** Acacia pictures go through the CRM so they can be drawn into the PNG (one address per picture) */
const pic = (url: string) => { const id = url.match(/cdn\.twinbru\.com\/ods\/assets\/([0-9a-f-]{36})\//i)?.[1]; return id ? `/api/stock/image/${id}.jpg` : colourImage(url, 'Thumbnail'); };

/** Belgium stock at or below this many metres is marked low (orange), to warn the customer. */
export const LOW_STOCK_M = 30;

/** One line of stock: what, how much. `low` marks the amount orange, with the words "Low stock". */
function Line({ k, v, strong, low }: { k: string; v: string; strong?: boolean; low?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '5px 0', borderTop: '1px solid #d6d6d6' }}>
      <span style={{ color: '#555' }}>{k}</span>
      <span style={{ fontWeight: strong ? 700 : 600, whiteSpace: 'nowrap' }}>
        {low && v !== 'none' && <span style={{ color: '#C2410C', fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', marginRight: 6 }}>Low stock</span>}
        <span style={low ? { background: '#FDBA74', color: '#7C2D12', padding: '1px 7px', borderRadius: 5 } : undefined}>{v}</span>
      </span>
    </div>
  );
}

/**
 * Price and stock for a customer, in the style of the customer postcards: the same fabric background and white card,
 * one tile per colour with a big photo and the stock below it. Made to send on Telegram as a PNG.
 */
export const StockCard = React.forwardRef<HTMLDivElement, { rows: StockCardRow[]; company: string; contact?: string; logo?: string | null; date: string; bg?: string; forName?: string }>(
  function StockCard({ rows, company, contact, logo, date, bg: bgId, forName }, ref) {
    const bg = cardBg(bgId);
    const cols = rows.length <= 1 ? 1 : rows.length === 2 || rows.length === 4 ? 2 : 3;
    const width = cols === 1 ? 480 : cols === 2 ? 800 : 1080;
    const pad = bg.panel ? 30 : 0;
    const withPrice = rows.some((r) => r.price);
    return (
      <div ref={ref} style={{ width, boxSizing: 'border-box', padding: pad, color: '#111', fontFamily: 'Inter, system-ui, sans-serif', fontSize: 14, lineHeight: 1.35,
        background: bg.css.startsWith('#') ? bg.css : `${bg.css} center / ${bg.size || 'auto'} ${bg.size === 'cover' ? 'no-repeat' : 'repeat'}, #f4f1eb`,
        border: bg.panel ? 'none' : '2px solid #111' }}>
        <div style={{ padding: '26px 28px 22px', boxSizing: 'border-box', ...(bg.panel ? { background: 'rgba(255,255,255,0.98)', borderRadius: 14, boxShadow: '0 4px 16px rgba(0,0,0,0.22)' } : {}) }}>
          {/* top line: your logo · price & stock · date */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, minHeight: 34 }}>
            {logo ? <img src={logo} alt={company} style={{ maxHeight: 38, maxWidth: 200, objectFit: 'contain', display: 'block' }} />
              : <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.04em' }}>{company}</div>}
            <div style={{ fontSize: 11.5, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#555', whiteSpace: 'nowrap' }}>{withPrice ? 'Price & stock' : 'Stock'} · {fmt(date)}</div>
          </div>
          <div style={{ marginTop: 10, paddingBottom: 8, borderBottom: '3px solid #111', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
            <div style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.12 }}>{forName ? forName : rows.length === 1 ? rows[0].label : `${rows.length} colours`}</div>
            {forName && <div style={{ fontSize: 12, color: '#555', whiteSpace: 'nowrap' }}>{rows.length} colour{rows.length === 1 ? '' : 's'}</div>}
          </div>

          {/* one tile per colour: big photo, then name and price, then the stock */}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 22, marginTop: 18 }}>
            {rows.map((r, i) => { const named = rows.length === 1 && !forName; return (
              <div key={i} style={{ minWidth: 0 }}>
                {r.c.image
                  ? <img src={pic(r.c.image)} alt="" style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 10, display: 'block', background: '#eee' }} />
                  : <div style={{ width: '100%', aspectRatio: '1 / 1', borderRadius: 10, background: '#eee', display: 'grid', placeItems: 'center', color: '#888', fontSize: 12 }}>no photo</div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginTop: 10 }}>
                  <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.2 }}>{named ? '' : r.label}</div>
                  {r.price && <div style={{ fontSize: 16, fontWeight: 700, whiteSpace: 'nowrap' }}>{r.price}</div>}
                </div>
                {r.info && <div style={{ color: '#666', fontSize: 12, marginTop: 2, marginBottom: 6 }}>{r.info}</div>}
                <div style={{ fontSize: 13.5, marginTop: r.info ? 0 : 6 }}>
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
            ); })}
          </div>

          {/* message */}
          <div style={{ marginTop: 20, borderTop: '1px solid #111', paddingTop: 8, display: 'flex', flexDirection: cols === 1 ? 'column' : 'row', justifyContent: 'space-between', gap: cols === 1 ? 4 : 16, alignItems: cols === 1 ? 'flex-start' : 'flex-end' }}>
            <div style={{ fontStyle: 'italic', fontSize: 13, flex: 1 }}>Stock changes every day. Please confirm when you order.</div>
            <div style={{ fontSize: 12, textAlign: cols === 1 ? 'left' : 'right', flexShrink: 0 }}>— {[company, contact].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
      </div>
    );
  });
