'use client';
import React from 'react';
import { cardBg } from '@/lib/postcardStyles';

export interface PostcardData {
  name: string; company?: string;
  ya: number; yb: number; a: number; b: number;
  brands: { name: string; a: number; b: number }[];
  months: { label: string; a: number; b: number }[];
  message: string;
  from: string;
  currency: 'USD' | 'KHR' | 'BOTH'; rate: number;
  show: { brands: boolean; chart: boolean; amounts: boolean; logos?: boolean };
  /** your company logo (small data URL) */
  logo?: string | null;
  /** the customer's logo, optional */
  customerLogo?: string | null;
  /** background id from lib/postcardStyles */
  bg?: string;
}

const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const khr = (n: number) => '៛' + Math.round(n).toLocaleString('en-US');

/** A6 landscape postcard (148 × 105 mm). Fabric backgrounds frame a white card. */
/** Memoized: a card redraws only when its own data changes. */
export const Postcard = React.memo(React.forwardRef<HTMLDivElement, { d: PostcardData }>(function Postcard({ d }, ref) {
  const fmt = (n: number) => d.currency === 'USD' ? usd(n) : d.currency === 'KHR' ? khr(n * d.rate) : `${usd(n)} / ${khr(n * d.rate)}`;
  const g = d.a ? ((d.b - d.a) / d.a) * 100 : null;
  const max = Math.max(1, ...d.months.flatMap((m) => [m.a, m.b]));
  const W = 60, H = 30, bw = W / Math.max(1, d.months.length);
  const bg = cardBg(d.bg);
  const logos = d.show.logos !== false;
  const inner: React.CSSProperties = bg.panel
    ? { position: 'absolute', inset: '5mm', padding: '5mm 5.5mm', background: 'rgba(255,255,255,0.98)', borderRadius: '2.5mm', boxShadow: '0 0.6mm 2.5mm rgba(0,0,0,0.22)' }
    : { position: 'absolute', inset: 0, padding: '6.5mm 7mm' };
  return (
    <div ref={ref} className="paper relative overflow-hidden"
      style={{ width: '148mm', height: '105mm', boxSizing: 'border-box', fontSize: '8.5pt', lineHeight: 1.3, color: '#111',
        background: bg.css.startsWith('#') ? bg.css : `${bg.css} center / ${bg.size || 'auto'} ${bg.size === 'cover' ? 'no-repeat' : 'repeat'}, #f4f1eb`,
        border: bg.panel ? 'none' : '0.3mm solid #111' }}>
      <div style={{ ...inner, display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
        {/* top line: your logo · year in review */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4mm', minHeight: '7mm' }}>
          {logos && d.logo
            ? <img src={d.logo} alt={d.from} style={{ maxHeight: '7.5mm', maxWidth: '38mm', objectFit: 'contain', display: 'block' }} />
            : <div style={{ fontSize: '7pt', fontWeight: 600, letterSpacing: '0.04em' }}>{d.from}</div>}
          <div style={{ fontSize: '6.3pt', letterSpacing: '0.16em', textTransform: 'uppercase', color: '#555', whiteSpace: 'nowrap' }}>Year in review · {d.yb}</div>
        </div>

        {/* customer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '4mm', marginTop: '2.5mm', paddingBottom: '2mm', borderBottom: '0.5mm solid #111' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '3mm', minWidth: 0 }}>
            {logos && d.customerLogo && (
              <div style={{ width: '12mm', height: '12mm', flexShrink: 0, borderRadius: '1.5mm', border: '0.2mm solid #ddd', background: '#fff', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
                <img src={d.customerLogo} alt="" style={{ maxWidth: '10.5mm', maxHeight: '10.5mm', objectFit: 'contain' }} />
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '14.5pt', fontWeight: 600, lineHeight: 1.12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</div>
              {d.company && d.company !== d.name && <div style={{ fontSize: '7.3pt', color: '#555', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.company}</div>}
            </div>
          </div>
          {g !== null && (
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: '17pt', fontWeight: 600, lineHeight: 1 }}>{g >= 0 ? '▲' : '▼'} {Math.abs(g).toFixed(1)}%</div>
              <div style={{ fontSize: '6.3pt', color: '#555', marginTop: '0.8mm' }}>vs {d.ya}</div>
            </div>
          )}
        </div>

        {/* figures */}
        <div style={{ display: 'flex', gap: '5mm', marginTop: '3.5mm', marginBottom: '3mm', flex: 1, minHeight: 0, alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {d.show.amounts && (
              <div style={{ display: 'flex', gap: '5mm', marginBottom: '2mm' }}>
                <div><div style={{ fontSize: '6.3pt', color: '#555' }}>{d.yb}</div><div style={{ fontWeight: 600, fontSize: '10.5pt' }}>{fmt(d.b)}</div></div>
                <div><div style={{ fontSize: '6.3pt', color: '#555' }}>{d.ya}</div><div style={{ fontSize: '10.5pt', color: '#555' }}>{fmt(d.a)}</div></div>
              </div>
            )}
            {d.show.brands && (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '7pt' }}>
                <tbody>
                  {d.brands.slice(0, 5).map((b) => {
                    const bg2 = b.a ? ((b.b - b.a) / b.a) * 100 : null;
                    return (
                      <tr key={b.name} style={{ borderBottom: '0.2mm solid #c8c8c8' }}>
                        <td style={{ padding: '0.55mm 0', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '28mm', textOverflow: 'ellipsis' }}>{b.name}</td>
                        {d.show.amounts && <td style={{ textAlign: 'right' }}>{d.currency === 'KHR' ? khr(b.b * d.rate) : usd(b.b)}</td>}
                        <td style={{ textAlign: 'right', width: '12mm' }}>{bg2 === null ? 'new' : `${bg2 >= 0 ? '▲' : '▼'}${Math.abs(bg2).toFixed(0)}%`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          {d.show.chart && (
            <div style={{ width: `${W}mm`, flexShrink: 0 }}>
              <svg viewBox={`0 0 ${W} ${H + 4}`} style={{ width: `${W}mm`, height: `${H + 4}mm`, display: 'block' }}>
                {d.months.map((m, i) => {
                  const ha = (m.a / max) * H, hb = (m.b / max) * H;
                  return (
                    <g key={i}>
                      <rect x={i * bw + bw * 0.12} y={H - ha} width={bw * 0.36} height={ha} fill="#fff" stroke="#111" strokeWidth={0.2} />
                      <rect x={i * bw + bw * 0.52} y={H - hb} width={bw * 0.36} height={hb} fill="#111" />
                      <text x={i * bw + bw / 2} y={H + 3} fontSize={2.2} textAnchor="middle" fill="#333">{m.label.slice(0, 1)}</text>
                    </g>
                  );
                })}
                <line x1={0} x2={W} y1={H} y2={H} stroke="#111" strokeWidth={0.2} />
              </svg>
              <div style={{ fontSize: '6pt', display: 'flex', gap: '3mm', justifyContent: 'flex-end', color: '#333' }}><span>□ {d.ya}</span><span>■ {d.yb}</span></div>
            </div>
          )}
        </div>

        {/* message */}
        <div style={{ borderTop: '0.2mm solid #111', paddingTop: '2mm', display: 'flex', justifyContent: 'space-between', gap: '4mm', alignItems: 'flex-end' }}>
          <div style={{ fontStyle: 'italic', fontSize: '7.8pt', flex: 1 }}>{d.message}</div>
          <div style={{ fontSize: '6.5pt', textAlign: 'right', flexShrink: 0 }}>— {d.from}</div>
        </div>
      </div>
    </div>
  );
}));
