'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cls } from '@/lib/utils';

/**
 * Slides that move sideways: swipe or drag on phones, arrows and dots on computers, ← → keys when focused.
 * Changes on its own every few seconds, but pauses while you point at it, touch it or read it with the keyboard.
 */
export function Slider({ slides, interval = 6000, className, label, dark = false, arrows = 'hover' }: {
  slides: React.ReactNode[]; interval?: number; className?: string; label: string; dark?: boolean; arrows?: 'hover' | 'always' | 'never';
}) {
  const box = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = slides.length;
  const go = useCallback((k: number) => {
    const el = box.current; if (!el || !n) return;
    const to = ((k % n) + n) % n;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: to * el.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
  }, [n]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))); };
    el.addEventListener('scroll', on, { passive: true });
    return () => { el.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, []);
  useEffect(() => {
    if (n < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!document.hidden) go(i + 1); }, interval);
    return () => clearInterval(t);
  }, [i, n, paused, interval, go]);
  // keep the current slide in place when the window is resized
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => { el.scrollLeft = i * el.clientWidth; }); ro.observe(el); return () => ro.disconnect(); }, [i]);
  if (!n) return null;
  const btn = cls('absolute top-1/2 -translate-y-1/2 h-9 w-9 rounded-full grid place-items-center text-lg shadow-md transition-opacity z-[2]',
    dark ? 'bg-white/85 text-neutral-900 hover:bg-white' : 'bg-bg/90 text-fg hover:bg-bg', arrows === 'hover' && 'opacity-0 group-hover/sl:opacity-100 focus-visible:opacity-100', arrows === 'never' && 'hidden');
  return (
    <div className={cls('relative group/sl', className)} role="region" aria-roledescription="carousel" aria-label={label}
      onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} onTouchStart={() => setPaused(true)}>
      <div ref={box} tabIndex={0} className="slider-track h-full w-full flex overflow-x-auto snap-x snap-mandatory outline-none"
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); } }}>
        {slides.map((s, k) => (
          <div key={k} className="h-full w-full shrink-0 snap-start min-w-0 relative" role="group" aria-roledescription="slide" aria-label={`${k + 1} of ${n}`} aria-hidden={k !== i || undefined}>{s}</div>
        ))}
      </div>
      {n > 1 && <>
        <button type="button" className={cls(btn, 'left-3')} onClick={() => go(i - 1)} aria-label="Previous slide">‹</button>
        <button type="button" className={cls(btn, 'right-3')} onClick={() => go(i + 1)} aria-label="Next slide">›</button>
        <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5 z-[2] pointer-events-none">
          {slides.map((_, k) => (
            <button key={k} type="button" onClick={() => go(k)} aria-label={`Slide ${k + 1}`} aria-current={k === i || undefined}
              className={cls('pointer-events-auto h-1.5 rounded-full transition-all duration-300', k === i ? 'w-6' : 'w-1.5 opacity-60', dark ? 'bg-white' : 'bg-brand')} />
          ))}
        </div>
      </>}
    </div>
  );
}
