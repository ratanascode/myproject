import type { Customer } from '@/lib/types';
import { cls } from '@/lib/utils';

/** Customer logo, or their initials on a soft tile. */
export function CustomerLogo({ c, size = 36, className }: { c: Pick<Customer, 'name' | 'logo'>; size?: number; className?: string }) {
  const initials = (c.name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <span className={cls('shrink-0 grid place-items-center overflow-hidden rounded-xl border border-line font-semibold', c.logo ? 'bg-white' : 'bg-panel text-muted', className)}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.34) }} aria-hidden="true">
      {c.logo ? <img src={c.logo} alt="" className="max-w-[86%] max-h-[86%] object-contain" /> : initials}
    </span>
  );
}
