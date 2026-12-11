'use client';

/**
 * The hover bubble every chart uses: dark on a light page (light on a dark one), the label, then each series with
 * its colour and value; with `total`, one series also shows its share of the whole.
 */
export function ChartTip({ active, payload, label, fmt, total }: { active?: boolean; payload?: any[]; label?: any; fmt: (n: number) => string; total?: number }) {
  if (!active || !payload?.length) return null;
  const title = payload[0]?.payload?.name ?? label;
  const share = (v: number) => { const p = (v / (total || 1)) * 100; return Math.abs(p) < 10 ? p.toFixed(1) : p.toFixed(0); };
  return (
    <div className="chart-tip">
      {title != null && title !== '' && <div className="font-medium mb-1">{title}</div>}
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 py-px">
          {payload.length > 1 && <span className="flex items-center gap-1.5 opacity-75"><span className="chart-tip-dot" style={{ background: p.color || p.fill }} />{p.name}</span>}
          <span className="tabular-nums font-medium">{p.value == null ? '—' : fmt(+p.value)}
            {total && payload.length === 1 && p.value != null ? <span className="font-normal opacity-70"> · {share(+p.value)}% of total</span> : null}</span>
        </div>
      ))}
    </div>
  );
}
