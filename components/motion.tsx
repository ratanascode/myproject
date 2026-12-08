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

/**
 * A highlight that slides to the chosen option of a tab bar or segmented control.
 * Put a <span ref={indicator} className="seg-indicator …" /> inside the (position: relative) box;
 * the chosen option is the child with aria-selected / aria-checked / aria-pressed = true.
 * Only transform is animated (a FLIP from the old spot and width), so it stays on the GPU.
 */
export function useSlidingIndicator(box: React.RefObject<HTMLElement>, indicator: React.RefObject<HTMLElement>, key: unknown) {
  const prev = useRef<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const b = box.current, i = indicator.current;
    if (!b || !i) return;
    const place = (animate: boolean) => {
      const a = b.querySelector<HTMLElement>('[aria-selected="true"],[aria-checked="true"],[aria-pressed="true"]');
      if (!a) { i.style.opacity = '0'; prev.current = null; return; }
      const x = a.offsetLeft, y = a.offsetTop, w = a.offsetWidth, h = a.offsetHeight;
      i.style.opacity = '1'; i.style.width = `${w}px`; i.style.height = `${h}px`;
      i.style.transform = `translate(${x}px, ${y}px)`;
      const p = prev.current;
      const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (animate && p && w && (p.x !== x || p.w !== w) && !still && i.animate) {
        i.animate([{ transform: `translate(${p.x}px, ${y}px) scaleX(${p.w / w})` }, { transform: `translate(${x}px, ${y}px) scaleX(1)` }],
          { duration: 160, easing: 'cubic-bezier(.16, 1, .3, 1)' });
      }
      prev.current = { x, w };
    };
    place(true);
    const ro = new ResizeObserver(() => place(false));
    ro.observe(b);
    return () => ro.disconnect();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
