'use client';
export function QtyStepper({ qty, onChange, size = 'md', label }: { qty: number; onChange: (q: number) => void; size?: 'sm' | 'md'; label: string }) {
  const b = size === 'sm' ? 'h-8 w-8 text-lg' : 'h-11 w-11 text-xl';
  return (
    <div className="inline-flex items-center rounded-full border border-stone-300 bg-white" role="group" aria-label={label}>
      <button type="button" className={`${b} grid place-items-center rounded-full font-semibold text-stone-700 hover:bg-stone-100`} onClick={() => onChange(qty - 1)} aria-label="−1">−</button>
      <input
        inputMode="numeric"
        aria-label={label}
        className={`${size === 'sm' ? 'w-8 text-sm' : 'w-12 text-base'} bg-transparent text-center font-semibold tabular-nums outline-none`}
        value={qty}
        onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, '') || '0', 10); onChange(n); }}
      />
      <button type="button" className={`${b} grid place-items-center rounded-full font-semibold text-stone-700 hover:bg-stone-100`} onClick={() => onChange(qty + 1)} aria-label="+1">+</button>
    </div>
  );
}
