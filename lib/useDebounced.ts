'use client';
import { useEffect, useState } from 'react';

/**
 * The value, 150ms after it stops changing, so filtering big lists doesn't run on every key press.
 * Clearing (empty value) applies at once.
 */
export function useDebounced<T>(value: T, ms = 150): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (Object.is(v, value)) return;
    if (value === '' || value === null || value === undefined) { setV(value); return; }
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
