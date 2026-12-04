'use client';
import { useEffect, useState } from 'react';
import { cache, SaveStatus as S } from '@/lib/db';
import { cls } from '@/lib/utils';

/** Small "Saving… / Saved ✓" badge shown while changes are sent to the database. */
export function SaveStatus({ className }: { className?: string }) {
  const [s, setS] = useState<S>({ pending: 0, lastSaved: 0 });
  const [, tick] = useState(0);
  useEffect(() => cache.onStatus(setS), []);
  useEffect(() => { if (!s.lastSaved) return; const t = setTimeout(() => tick((n) => n + 1), 2600); return () => clearTimeout(t); }, [s.lastSaved]);
  const recent = s.lastSaved && Date.now() - s.lastSaved < 2500;
  const text = s.pending > 0 ? 'Saving…' : s.error ? 'Not saved' : recent ? 'Saved ✓' : '';
  return (
    <span aria-live="polite" className={cls('text-[11px] transition-opacity duration-300', text ? 'opacity-100' : 'opacity-0', s.error && !s.pending ? 'text-bad' : s.pending ? 'text-muted' : 'text-ok', className)}>
      {text || 'Saved ✓'}
    </span>
  );
}
