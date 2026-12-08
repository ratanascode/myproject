'use client';
import { useEffect, useState } from 'react';
import { cls } from '@/lib/utils';
import { Input } from './ui';

/** The usual wholesale discounts off the retail price list. */
export const WHOLESALE_DISCOUNTS = [15, 20, 30, 35, 40];

/** One discount % for the whole quotation: type any number, or tap a usual one. */
export function DiscountPct({ value, onChange, disabled }: { value: number; onChange: (pct: number) => void; disabled?: boolean }) {
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => { if ((parseFloat(text) || 0) !== value) setText(value ? String(value) : ''); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="relative w-20 shrink-0">
        <Input inputMode="decimal" aria-label="Discount percent" placeholder="0" disabled={disabled} value={text} className="pr-6 text-right"
          onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); setText(v); const n = parseFloat(v); onChange(isNaN(n) ? 0 : Math.max(0, Math.min(100, n))); }} />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-muted pointer-events-none">%</span>
      </span>
      {WHOLESALE_DISCOUNTS.map((p) => (
        <button key={p} type="button" disabled={disabled} onClick={() => onChange(value === p ? 0 : p)} aria-pressed={value === p}
          className={cls('btn-fx h-8 min-w-[2.75rem] px-2 rounded-full border text-xs tabular-nums', value === p ? 'bg-brand text-brandfg border-brand' : 'border-line bg-bg hover:border-fg')}>{p}%</button>
      ))}
    </div>
  );
}
