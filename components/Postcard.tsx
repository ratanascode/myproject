'use client';
import React from 'react';

export interface PostcardData {
  name: string; company?: string;
  ya: number; yb: number; a: number; b: number;
  brands: { name: string; a: number; b: number }[];
  months: { label: string; a: number; b: number }[];
  message: string;
  from: string;
  currency: 'USD' | 'KHR' | 'BOTH'; rate: number;
  show: { brands: boolean; chart: boolean; amounts: boolean };
}

const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const khr = (n: number) => '៛' + Math.round(n).toLocaleString('en-US');

/** A6 landscape postcard (148 × 105 mm), black & white. */
export const Postcard = React.forwardRef<HTMLDivElement, { d: PostcardData }>(function Postcard({ d }, ref) {
  const fmt = (n: number) => d.currency === 'USD' ? usd(n) : d.currency === 'KHR' ? khr(n * d.rate) : `${usd(n)} / ${khr(n * d.rate)}`;
  const g = d.a ? ((d.b - d.a) / d.a) * 100 : null;
  const max = Math.max(1, ...d.months.flatMap((m) => [m.a, m.b]));
  const W = 62, H = 22, bw = W / Math.max(1, d.months.length);
  return (
    <div ref={ref} className="paper relative overflow-hidden" style={{ width: '148mm', height: '105mm', padding: '7mm', border: '0.3mm solid #000', boxSizing: 'border-box', fontSize: '8.5pt', lineHeight: 1.3 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '0.6mm solid #000', paddingBottom: '2mm' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '6.5pt', letterSpacing: '0.15em', textTransform: 'uppercase' }}>Year in review · {d.yb}</div>
          <div style={{ fontSize: '15pt', fontWeight: 600, lineHeight: 1.15, marginTop: '1mm' }}>{d.name}</div>
          {d.company && d.company !== d.name && <div style={{ fontSize: '7.5pt', color: '#444' }}>{d.company}</div>}
        </div>
        {g !== null && (
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: '18pt', fontWeight: 600 }}>{g >= 0 ? '▲' : '▼'} {Math.abs(g).toFixed(1)}%</div>
            <div style={{ fontSize: '6.5pt' }}>vs {d.ya}</div>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', gap: '5mm', marginTop: '3mm' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {d.show.amounts && (
            <div style={{ display: 'flex', gap: '4mm', marginBottom: '2.5mm' }}>
              <div><div style={{ fontSize: '6.5pt', color: '#555' }}>{d.yb}</div><div style={{ fontWeight: 600, fontSize: '10.5pt' }}>{fmt(d.b)}</div></div>
              <div><div style={{ fontSize: '6.5pt', color: '#555' }}>{d.ya}</div><div style={{ fontSize: '10.5pt', color: '#555' }}>{fmt(d.a)}</div></div>
            </div>
          )}
          {d.show.brands && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '7pt' }}>
              <tbody>
                {d.brands.slice(0, 5).map((b) => {
                  const bg = b.a ? ((b.b - b.a) / b.a) * 100 : null;
                  return (
                    <tr key={b.name} style={{ borderBottom: '0.2mm solid #bbb' }}>
                      <td style={{ padding: '0.6mm 0', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '30mm', textOverflow: 'ellipsis' }}>{b.name}</td>
                      {d.show.amounts && <td style={{ textAlign: 'right' }}>{d.currency === 'KHR' ? khr(b.b * d.rate) : usd(b.b)}</td>}
                      <td style={{ textAlign: 'right', width: '13mm' }}>{bg === null ? 'new' : `${bg >= 0 ? '▲' : '▼'}${Math.abs(bg).toFixed(0)}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        {d.show.chart && (
          <div style={{ width: `${W}mm`, flexShrink: 0 }}>
            <svg viewBox={`0 0 ${W} ${H + 4}`} style={{ width: `${W}mm`, height: `${H + 4}mm` }}>
              {d.months.map((m, i) => {
                const ha = (m.a / max) * H, hb = (m.b / max) * H;
                return (
                  <g key={i}>
                    <rect x={i * bw + bw * 0.12} y={H - ha} width={bw * 0.36} height={ha} fill="none" stroke="#000" strokeWidth={0.2} />
                    <rect x={i * bw + bw * 0.52} y={H - hb} width={bw * 0.36} height={hb} fill="#000" />
                    <text x={i * bw + bw / 2} y={H + 3} fontSize={2.2} textAnchor="middle">{m.label.slice(0, 1)}</text>
                  </g>
                );
              })}
              <line x1={0} x2={W} y1={H} y2={H} stroke="#000" strokeWidth={0.2} />
            </svg>
            <div style={{ fontSize: '6pt', display: 'flex', gap: '3mm', justifyContent: 'flex-end' }}>
              <span>□ {d.ya}</span><span>■ {d.yb}</span>
            </div>
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', left: '7mm', right: '7mm', bottom: '6mm', borderTop: '0.2mm solid #000', paddingTop: '2mm', display: 'flex', justifyContent: 'space-between', gap: '4mm', alignItems: 'flex-end' }}>
        <div style={{ fontStyle: 'italic', fontSize: '8pt', flex: 1 }}>{d.message}</div>
        <div style={{ fontSize: '6.5pt', textAlign: 'right', flexShrink: 0 }}>— {d.from}</div>
      </div>
    </div>
  );
});
