'use client';
import { cls } from '@/lib/utils';
import type { Profile } from '@/lib/types';

const TONES = ['#e7e5e4', '#dbeafe', '#ede9fe', '#cffafe', '#fef3c7', '#fce7f3', '#dcfce7', '#e2e8f0'];

/** Staff photo, or their initials on a soft colour. */
export function Avatar({ p, size = 24, className, title }: { p?: Partial<Profile> | null; size?: number; className?: string; title?: string }) {
  if (!p) return null;
  const name = (p.name || p.email || '?').replace(/\(.*?\)/g, '').trim();
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const tone = TONES[[...(p.id || name)].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
  return (
    <span title={title ?? name} className={cls('inline-grid place-items-center rounded-full overflow-hidden shrink-0 font-semibold text-neutral-700 ring-1 ring-black/5', className)}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38), background: p.avatar ? '#fff' : tone }}>
      {p.avatar ? <img src={p.avatar} alt="" className="w-full h-full object-cover" /> : initials}
    </span>
  );
}

/** Avatar + name, for "sales person" columns. */
export function Person({ p, fallback = '—' }: { p?: Partial<Profile> | null; fallback?: string }) {
  if (!p) return <span className="text-muted">{fallback}</span>;
  return <span className="inline-flex items-center gap-1.5 min-w-0"><Avatar p={p} size={20} /><span className="truncate">{p.name}</span></span>;
}
