'use client';
import { memo } from 'react';
import { cls } from '@/lib/utils';

/** Tiny trend line. `tone` colours the line; the last point gets a dot. */
/** Memoized: redraws only when its numbers change (compared by value), never because a parent re-rendered. */
export const Spark = memo(function Spark({ data, className, tone = 'fg', area = true, label }: { data: number[]; className?: string; tone?: 'fg' | 'ok' | 'warn' | 'bad' | 'muted'; area?: boolean; label?: string }) {
  const w = 100, h = 30, pad = 2;
  if (!data.length) return null;
  const max = Math.max(...data), min = Math.min(0, ...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => [pad + (i / Math.max(1, data.length - 1)) * (w - pad * 2), h - pad - ((v - min) / span) * (h - pad * 2)] as const);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const color = { fg: 'rgb(var(--chart))', ok: 'rgb(var(--ok))', warn: 'rgb(var(--warn))', bad: 'rgb(var(--bad))', muted: 'rgb(var(--muted))' }[tone];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cls('spark block', className || 'w-24 h-7')} role="img" aria-label={label || `Trend: ${data.map((v) => Math.round(v)).join(', ')}`}>
      {area && <polygon points={`${pad},${h} ${line} ${w - pad},${h}`} fill={color} opacity=".08" />}
      <polyline points={line} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="spark-line" pathLength={1} />
    </svg>
  );
}, (a, b) => a.className === b.className && a.tone === b.tone && a.area === b.area && a.label === b.label && a.data.length === b.data.length && a.data.every((v, k) => v === b.data[k]));

/** Progress ring that fills up when shown. */
export function Ring({ value, size = 120, stroke = 11, children, tone }: { value: number; size?: number; stroke?: number; children?: React.ReactNode; tone?: 'ok' | 'fg' }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--soft))" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone === 'ok' || v >= 1 ? 'rgb(var(--ok))' : 'rgb(var(--chart))'} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} className="ring-fill" style={{ ['--ring-c' as any]: c, strokeDashoffset: c * (1 - v) }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
