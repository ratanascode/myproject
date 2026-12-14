'use client';
import React from 'react';
import { useApp } from '@/lib/store';
import { cls } from '@/lib/utils';
import { useSlidingIndicator } from './motion';

/** Language switch (EN / ខ្មែរ). Currency and dark mode live in Settings → Appearance (or Ctrl+K). */
export function Toggles({ compact }: { compact?: boolean }) {
  const { lang, setLang } = useApp();
  const box = React.useRef<HTMLDivElement>(null), ind = React.useRef<HTMLSpanElement>(null);
  useSlidingIndicator(box, ind, lang);
  const opt = (v: 'en' | 'km', label: string) => (
    <button type="button" role="radio" aria-checked={lang === v} onClick={() => setLang(v)}
      className={cls('btn-fx relative z-[1] h-7 rounded-full text-xs font-medium', lang === v ? 'text-fg' : 'text-muted hover:text-fg')}>{label}</button>
  );
  return (
    <div className={cls('flex items-center', compact && 'justify-center')}>
      <div ref={box} role="radiogroup" aria-label="Language" title="Language" className="relative grid grid-cols-2 w-full max-w-[200px] rounded-full bg-panel p-[3px] ring-1 ring-inset ring-line">
        <span ref={ind} aria-hidden="true" className="seg-indicator rounded-full bg-bg shadow-sm ring-1 ring-line" />
        {opt('en', 'EN')}{opt('km', 'ខ្មែរ')}
      </div>
    </div>
  );
}
