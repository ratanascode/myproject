'use client';
import { useEffect, useState } from 'react';
import { useApp } from './store';

/** Chart colours from the current theme (Monochrome or Lavender, light or dark), as CSS colour strings for charts. */
export function useChartColors() {
  const { theme, skin } = useApp();
  const read = () => {
    if (typeof window === 'undefined') return { ink: '#111', soft: '#bbb', deep: '#555', muted: '#8c8c8c', grid: '#e5e5e5', bg: '#fff', fill: '#f4f4f4' };
    const cs = getComputedStyle(document.documentElement);
    const v = (n: string) => `rgb(${cs.getPropertyValue(n).trim().split(/\s+/).join(',')})`;
    return { ink: v('--chart'), soft: v('--chart-2'), deep: v('--chart-3'), muted: v('--muted'), grid: v('--line'), bg: v('--bg'), fill: v('--soft') };
  };
  const [c, setC] = useState(read);
  // wait a frame so the new theme's variables are in place
  useEffect(() => { const r = requestAnimationFrame(() => setC(read())); return () => cancelAnimationFrame(r); }, [theme, skin]);
  return c;
}
