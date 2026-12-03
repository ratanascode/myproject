'use client';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setR(m.matches);
    const h = () => setR(m.matches);
    m.addEventListener?.('change', h);
    return () => m.removeEventListener?.('change', h);
  }, []);
  return r;
}

/** Number that counts from its previous value to the new one. Shows the final value at once if motion is reduced. */
export function CountUp({ value, format, duration = 900 }: { value: number; format: (n: number) => string; duration?: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (reduce) { setShown(value); from.current = value; return; }
    const start = from.current, t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      setShown(start + (value - start) * e);
      if (p < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value, reduce, duration]);
  return <span className="tabular-nums">{format(shown)}</span>;
}

/** FLIP: children with data-flip="key" glide to their new position when the order changes. */
export function useFlip(container: React.RefObject<HTMLElement>, deps: any[]) {
  const last = useRef(new Map<string, DOMRect>());
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    const el = container.current; if (!el) return;
    const nodes = Array.from(el.querySelectorAll<HTMLElement>('[data-flip]'));
    const next = new Map<string, DOMRect>();
    nodes.forEach((n) => next.set(n.dataset.flip!, n.getBoundingClientRect()));
    if (!reduce) nodes.forEach((n) => {
      const prev = last.current.get(n.dataset.flip!); const now = next.get(n.dataset.flip!)!;
      if (!prev) return;
      const dx = prev.left - now.left, dy = prev.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.7,.2,1)' });
    });
    last.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
