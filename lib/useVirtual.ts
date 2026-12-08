'use client';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Row virtualization for long single-line tables and lists: only the rows in view (plus `overscan`
 * above and below) are in the page; spacers keep the scroll height right. Works inside a scrolling
 * box (`scroller`) or with the page scroll. Row height is measured from a real row.
 *
 * Usage: pass the scrolling box element (from a callback ref) or 'window', put `ref={listRef}` on the
 * <tbody>/<ul>, render `rows.slice(start, end)` between two spacers of `padTop` / `padBottom` pixels,
 * and give the first rendered row `ref={measureRef}`.
 */
export function useVirtual({ count, rowHeight = 37, overscan = 12, scroller }: { count: number; rowHeight?: number; overscan?: number; scroller?: HTMLElement | null | 'window' }) {
  const [list, listRef] = useState<HTMLElement | null>(null);
  const [h, setH] = useState(rowHeight);
  const [range, setRange] = useState({ start: 0, end: Math.min(count, 30) });

  useIso(() => {
    if (!list || !scroller) return;           // wait until the list and its scrolling box are on the page
    const box = scroller === 'window' ? null : scroller;
    const target: HTMLElement | Window = box || window;
    const calc = () => {
      const view = box ? box.clientHeight : window.innerHeight;
      const top = list.getBoundingClientRect().top - (box ? box.getBoundingClientRect().top : 0);
      const first = Math.floor(Math.max(0, -top) / h);
      const last = Math.ceil(Math.max(0, view - top) / h);
      const start = Math.min(count, Math.max(0, first - overscan));
      const end = Math.max(start, Math.min(count, last + overscan));
      setRange((r) => (r.start === start && r.end === end ? r : { start, end }));
    };
    calc();
    let raf = 0;
    const on = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; calc(); }); };
    target.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    const ro = typeof ResizeObserver !== 'undefined' && box ? new ResizeObserver(on) : null;
    if (ro && box) ro.observe(box);
    return () => { target.removeEventListener('scroll', on); window.removeEventListener('resize', on); ro?.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [count, h, overscan, scroller, list]);

  const measureRef = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const rh = node.getBoundingClientRect().height;
    if (rh > 4 && Math.abs(rh - h) > 0.5) setH(rh);
  }, [h]);

  const start = Math.min(range.start, count), end = Math.min(range.end, count);
  return { start, end, padTop: start * h, padBottom: Math.max(0, count - end) * h, listRef, measureRef };
}

/** Does a media query match (e.g. '(min-width: 768px)')? Lets a page draw only the layout in use. */
export function useMedia(query: string, initial = true) {
  const [m, setM] = useState(initial);
  useEffect(() => {
    const mm = window.matchMedia(query);
    setM(mm.matches);
    const h = () => setM(mm.matches);
    mm.addEventListener?.('change', h);
    return () => mm.removeEventListener?.('change', h);
  }, [query]);
  return m;
}

/**
 * Progressive rendering for phone lists: show `step` items, then the next `step` each time the
 * sentinel (put `ref={sentinel}` on an element after the list) comes near the screen.
 */
export function useProgressive(count: number, step = 60) {
  const [limit, setLimit] = useState(step);
  const [el, sentinel] = useState<HTMLElement | null>(null);
  useEffect(() => { setLimit(step); }, [count, step]);
  useEffect(() => {
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((l) => l + step); }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [el, step, limit]);
  return { limit: Math.min(limit, count), sentinel, more: limit < count };
}
