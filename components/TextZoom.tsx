'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * The app behaves like an app: the page itself never zooms or slides. Pinching changes the TEXT size
 * instead (everything reflows to fit), and the size is kept on this device. Maps still pinch-zoom.
 */
export const TEXT_SIZES = [0.9, 1, 1.1, 1.2, 1.3] as const;
const KEY = 'pref:textScale';
const MIN = TEXT_SIZES[0], MAX = TEXT_SIZES[TEXT_SIZES.length - 1];
const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v));
const listeners = new Set<(v: number) => void>();

export function getTextScale(): number {
  try { const v = parseFloat(localStorage.getItem(KEY) || '1'); return isFinite(v) ? clamp(v) : 1; } catch { return 1; }
}
/** Sets the text size (1 = normal); `save` keeps it for next time. */
export function setTextScale(v: number, save = true) {
  const s = Math.round(clamp(v) * 100) / 100;
  document.documentElement.style.fontSize = s === 1 ? '' : `${s * 100}%`;
  if (save) { try { localStorage.setItem(KEY, String(s)); } catch {} }
  listeners.forEach((f) => f(s));
}
export function useTextScale(): [number, (v: number) => void] {
  const [v, setV] = useState(1);
  useEffect(() => { setV(getTextScale()); listeners.add(setV); return () => { listeners.delete(setV); }; }, []);
  return [v, (x: number) => setTextScale(x)];
}
/** Snap to the nearest step when the fingers lift. */
const snap = (v: number) => TEXT_SIZES.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), 1 as number);
/** Places where pinch keeps its own meaning (maps). */
const ownPinch = (t: EventTarget | null) => t instanceof Element && !!t.closest('.leaflet-container, [data-pinch]');

export function TextZoom() {
  const [hud, setHud] = useState<number | null>(null);
  const hide = useRef<any>(null);
  useEffect(() => {
    setTextScale(getTextScale(), false);
    // viaGesture: Safari sends its own pinch events; then the finger distance is not used as well
    let start = 1, base = 0, active = false, viaGesture = false;
    const show = (v: number) => { setHud(v); clearTimeout(hide.current); };
    const done = () => { if (!active) return; active = false; viaGesture = false; setTextScale(snap(getLive())); hide.current = setTimeout(() => setHud(null), 900); };
    const getLive = () => parseFloat(document.documentElement.style.fontSize || '100') / 100 || 1;
    const apply = (ratio: number) => { const v = clamp(start * Math.pow(ratio, 0.6)); setTextScale(v, false); show(v); };
    // two-finger pinch (all touch browsers)
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const ts = (e: TouchEvent) => { if (e.touches.length === 2 && !ownPinch(e.target)) { active = true; start = getTextScale(); base = dist(e) || 1; } };
    const tm = (e: TouchEvent) => { if (e.touches.length > 1 && !ownPinch(e.target)) { e.preventDefault(); if (active && base && !viaGesture) apply(dist(e) / base); } };
    const te = (e: TouchEvent) => { if (e.touches.length < 2) done(); };
    // Safari's own pinch events (iPhone, iPad, Mac trackpad): stop the page zoom
    const gs = (e: any) => { if (ownPinch(e.target)) return; e.preventDefault(); active = true; viaGesture = true; start = getTextScale(); };
    const gc = (e: any) => { if (ownPinch(e.target)) return; e.preventDefault(); if (active) apply(e.scale || 1); };
    const ge = (e: any) => { if (ownPinch(e.target)) return; e.preventDefault(); done(); };
    document.addEventListener('touchstart', ts, { passive: true });
    document.addEventListener('touchmove', tm, { passive: false });
    document.addEventListener('touchend', te, { passive: true });
    document.addEventListener('touchcancel', te, { passive: true });
    document.addEventListener('gesturestart', gs as any, { passive: false } as any);
    document.addEventListener('gesturechange', gc as any, { passive: false } as any);
    document.addEventListener('gestureend', ge as any, { passive: false } as any);
    return () => {
      document.removeEventListener('touchstart', ts); document.removeEventListener('touchmove', tm); document.removeEventListener('touchend', te); document.removeEventListener('touchcancel', te);
      document.removeEventListener('gesturestart', gs as any); document.removeEventListener('gesturechange', gc as any); document.removeEventListener('gestureend', ge as any);
    };
  }, []);
  if (hud === null) return null;
  return (
    <div className="no-print pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top,0px)+16px)] z-[90] -translate-x-1/2 rounded-full bg-fg/90 px-4 py-2 text-sm font-medium text-bg shadow-lg" role="status" aria-live="polite">
      Text size {Math.round(hud * 100)}%
    </div>
  );
}
