'use client';
import { usePathname } from 'next/navigation';
import { cache } from '@/lib/db';
import { useViewers } from '@/lib/live';
import { useApp } from '@/lib/store';
import { cls } from '@/lib/utils';
import { Avatar } from './Avatar';
import type { Profile } from '@/lib/types';

/** "Dara is also here" — teammates looking at the same page right now. */
export function Viewers({ className }: { className?: string }) {
  const { me } = useApp();
  const path = usePathname();
  const v = useViewers(path, me?.id);
  if (!v.length) return null;
  const profiles = (cache.get('profiles') || []) as Profile[];
  const ps = v.map((x) => profiles.find((p) => p.id === x.id)).filter(Boolean) as Profile[];
  const first = (p: Profile) => p.name.split(/[\s(]/)[0];
  return (
    <span className={cls('peek-in inline-flex items-center gap-1.5 rounded-full border border-line bg-bg pl-1 pr-2.5 h-8 text-xs', className)} title={`${ps.map((p) => p.name).join(', ')} ${ps.length === 1 ? 'is' : 'are'} looking at this too`}>
      <span className="flex">{ps.slice(0, 3).map((p) => <Avatar key={p.id} p={p} size={24} className="-ml-1 first:ml-0 ring-2 ring-bg" />)}</span>
      <span className="pulse-dot text-ok" aria-hidden="true" />
      <span className="text-muted">{ps.length === 1 ? `${first(ps[0])} is here too` : `${ps.length} people here`}</span>
    </span>
  );
}
