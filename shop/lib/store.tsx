'use client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CartLine } from './order';
import type { Lang } from './i18n';
import type { Currency } from './format';

type Store = {
  lang: Lang; setLang: (l: Lang) => void;
  cur: Currency; setCur: (c: Currency) => void;
  cart: CartLine[];
  count: number;
  qtyOf: (id: string) => number;
  setQty: (id: string, qty: number) => void;
  add: (id: string, qty?: number) => void;
  clear: () => void;
};

const Ctx = createContext<Store | null>(null);
const KEY = 'tgshop.v1';

export function StoreProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>('en');
  const [cur, setCur] = useState<Currency>('USD');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || '{}');
      if (s.lang) setLang(s.lang);
      else if (navigator.language?.startsWith('km')) setLang('km');
      if (s.cur) setCur(s.cur);
      if (Array.isArray(s.cart)) setCart(s.cart.filter((l: any) => typeof l?.id === 'string' && l.qty > 0));
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify({ lang, cur, cart }));
    document.documentElement.lang = lang;
  }, [lang, cur, cart, loaded]);

  const value = useMemo<Store>(() => {
    const setQty = (id: string, qty: number) =>
      setCart((c) => {
        const q = Math.max(0, Math.min(999, Math.floor(qty)));
        if (q === 0) return c.filter((l) => l.id !== id);
        return c.some((l) => l.id === id) ? c.map((l) => (l.id === id ? { ...l, qty: q } : l)) : [...c, { id, qty: q }];
      });
    const qtyOf = (id: string) => cart.find((l) => l.id === id)?.qty ?? 0;
    return {
      lang, setLang, cur, setCur, cart,
      count: cart.reduce((s, l) => s + l.qty, 0),
      qtyOf, setQty,
      add: (id, qty = 1) => setQty(id, qtyOf(id) + qty),
      clear: () => setCart([]),
    };
  }, [lang, cur, cart]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
