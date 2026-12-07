'use client';
import React from 'react';
import type { Colour } from '@/lib/types';
import type { ColourStock } from '@/app/api/stock/route';
import { colourImage } from '@/lib/catalog';

export type StockCardRow = { label: string; c: Colour; info: string; price?: string; w?: ColourStock };

const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const m = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} m`;
/** pictures go through the CRM so they can be drawn into the PNG */
const pic = (url: string) => `/api/stock/image?url=${encodeURIComponent(colourImage(url, 'Thumbnail'))}`;

/** A picture of price and stock for a customer, made to send on Telegram as a PNG. */
export const StockCard = React.forwardRef<HTMLDivElement, { rows: StockCardRow[]; company: string; contact?: string; logo?: string | null; date: string; note?: string }>(
  function StockCard({ rows, company, contact, logo, date, note }, ref) {
    const withPrice = rows.some((r) => r.price);
    return (
      <div ref={ref} style={{ width: 720, background: '#fff', color: '#111', fontFamily: 'Inter, system-ui, sans-serif', fontSize: 14, lineHeight: 1.35, padding: 28, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, borderBottom: '2px solid #111', paddingBottom: 12, marginBottom: 6 }}>
          {logo ? <img src={logo} alt={company} style={{ maxHeight: 44, maxWidth: 220, objectFit: 'contain' }} /> : <div style={{ fontSize: 18, fontWeight: 700 }}>{company}</div>}
          <div style={{ textAlign: 'right' }}><div style={{ fontSize: 20, fontWeight: 700 }}>{withPrice ? 'Price & stock' : 'Stock'}</div><div style={{ color: '#666', fontSize: 13 }}>{fmt(date)}</div></div>
        </div>
        {rows.map((r, i) => (
          <div key={i} style={{ display: 'flex', gap: 14, padding: '12px 0', borderBottom: '1px solid #e5e5e5', alignItems: 'flex-start' }}>
            {r.c.image ? <img src={pic(r.c.image)} alt="" style={{ width: 64, height: 64, borderRadius: 8, objectFit: 'cover', flexShrink: 0, background: '#f2f2f2' }} />
              : <div style={{ width: 64, height: 64, borderRadius: 8, background: '#f2f2f2', flexShrink: 0 }} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ fontSize: 17, fontWeight: 700 }}>{r.label}</div>
                {r.price && <div style={{ fontSize: 17, fontWeight: 700, whiteSpace: 'nowrap' }}>{r.price}</div>}
              </div>
              {r.info && <div style={{ color: '#666', fontSize: 12.5 }}>{r.info}</div>}
              {!r.w ? <div style={{ marginTop: 4, color: '#666' }}>Stock: please ask us</div> : (
                <div style={{ marginTop: 5, display: 'flex', flexWrap: 'wrap', gap: '4px 22px' }}>
                  {r.w.belgium && r.w.belgium.qty > 0
                    ? <div><span style={{ color: '#666' }}>Ready {fmt(r.w.belgium.date)}: </span><b>{m(r.w.belgium.qty)}</b></div>
                    : <div><span style={{ color: '#666' }}>In stock: </span><b>none</b></div>}
                  {r.w.production.map((l) => <div key={l.date}><span style={{ color: '#666' }}>New production {fmt(l.date)}: </span><b>{m(l.qty)}</b></div>)}
                  {!r.w.production.length && r.w.madeToOrder && <div style={{ color: '#666' }}>More: made to order</div>}
                </div>
              )}
            </div>
          </div>
        ))}
        <div style={{ marginTop: 12, color: '#666', fontSize: 12, display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span>{note || 'Stock changes every day. Please confirm when you order.'}</span>
          <span style={{ whiteSpace: 'nowrap' }}>{[company, contact].filter(Boolean).join(' · ')}</span>
        </div>
      </div>
    );
  });
