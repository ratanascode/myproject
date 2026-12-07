'use client';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CLOUD_CONFIGURED, DEMO_KEY, demoRead, isDemo, loadAll, remove, save, saveMany, saveShop, subscribe, supabase } from './db';
import { seedDemo } from './seed';
import { Lang, translate } from './i18n';
import { khr, usd } from './utils';
import type { Ingredient, Kind, Member, Order, Shop } from './types';

type Data = Record<Kind, any[]>;
const EMPTY: Data = { categories: [], items: [], tables: [], ingredients: [], staff: [], attendance: [], expenses: [], orders: [], closings: [] };

export type Phase = 'loading' | 'signed-out' | 'no-shop' | 'ready';

interface Ctx {
  phase: Phase; demo: boolean;
  shop: Shop | null; me: Member | null; email?: string;
  data: Data; lang: Lang; rate: number;
  setLang: (l: Lang) => void;
  t: (s: string) => string;
  /** name in the current language */
  nm: (x: { name: string; name_km?: string }) => string;
  money: (n: number) => string;
  riel: (n: number) => string;
  put: (kind: Kind, row: any) => Promise<void>;
  putMany: (kind: Kind, rows: any[]) => Promise<void>;
  del: (kind: Kind, id: string) => Promise<void>;
  updateShop: (patch: { name?: string; settings?: any }) => Promise<void>;
  /** take the recipe ingredients of a paid order out of stock */
  deductStock: (o: Order) => Promise<void>;
  startDemo: () => void;
  resetDemo: () => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [demo, setDemo] = useState(true);
  const [shop, setShop] = useState<Shop | null>(null);
  const [me, setMe] = useState<Member | null>(null);
  const [email, setEmail] = useState<string>();
  const [data, setData] = useState<Data>(EMPTY);
  const [lang, setLangS] = useState<Lang>('en');
  const dataRef = useRef(data); dataRef.current = data;

  const loadData = useCallback(async (shopId: string) => {
    const all = await loadAll(shopId);
    setData({ ...EMPTY, ...all } as Data);
  }, []);

  const boot = useCallback(async () => {
    const d = isDemo();
    setDemo(d);
    if (d) {
      if (localStorage.getItem('cafe:demo-session') !== '1') { setPhase('signed-out'); return; }
      if (!demoRead()) seedDemo();
      const s = demoRead()!;
      setShop(s.shop);
      setMe({ user_id: 'demo', name: 'Demo', role: 'owner' });
      await loadData(s.shop.id);
      setPhase('ready');
      return;
    }
    const { data: sess } = await supabase!.auth.getSession();
    const user = sess.session?.user;
    if (!user) { setPhase('signed-out'); return; }
    setEmail(user.email || undefined);
    const { data: mem } = await supabase!.from('members').select('shop_id,user_id,name,role').eq('user_id', user.id).limit(1);
    if (!mem?.length) { setPhase('no-shop'); return; }
    const { data: sh } = await supabase!.from('shops').select('*').eq('id', mem[0].shop_id).single();
    setShop({ ...sh, settings: sh?.settings || {} });
    setMe(mem[0] as Member);
    await loadData(mem[0].shop_id);
    setPhase('ready');
  }, [loadData]);

  useEffect(() => {
    try { const l = localStorage.getItem('cafe:lang'); if (l === 'km' || l === 'en') setLangS(l); } catch {}
    boot();
    if (supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') boot(); });
      return () => sub.subscription.unsubscribe();
    }
  }, [boot]);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  // live updates from other devices, the Mini App and staff check-in
  useEffect(() => {
    if (phase !== 'ready' || !shop) return;
    return subscribe(shop.id, (kind, row, id) => {
      if (kind === '*' || !row) {
        if (isDemo()) { const s = demoRead(); if (s) setShop(s.shop); }
        loadData(shop.id);
        return;
      }
      setData((cur) => {
        const list = cur[kind as Kind] || [];
        const i = list.findIndex((x) => x.id === id);
        const next = i >= 0 ? list.map((x, j) => (j === i ? row : x)) : [...list, row];
        return { ...cur, [kind]: next };
      });
    });
  }, [phase, shop?.id, loadData]); // eslint-disable-line react-hooks/exhaustive-deps

  const rate = shop?.settings?.rate || 4100;

  const put = async (kind: Kind, row: any) => {
    setData((cur) => {
      const list = cur[kind] || [];
      const i = list.findIndex((x) => x.id === row.id);
      return { ...cur, [kind]: i >= 0 ? list.map((x, j) => (j === i ? row : x)) : [...list, row] };
    });
    try { await save(shop!.id, kind, row); } catch (e: any) { alert('Could not save: ' + (e?.message || e)); loadData(shop!.id); }
  };
  const putMany = async (kind: Kind, rows: any[]) => {
    const ids = new Map(rows.map((r) => [r.id, r]));
    setData((cur) => {
      const list = (cur[kind] || []).map((x) => ids.get(x.id) || x);
      const have = new Set(list.map((x) => x.id));
      return { ...cur, [kind]: [...list, ...rows.filter((r) => !have.has(r.id))] };
    });
    try { await saveMany(shop!.id, kind, rows); } catch (e: any) { alert('Could not save: ' + (e?.message || e)); loadData(shop!.id); }
  };
  const del = async (kind: Kind, id: string) => {
    setData((cur) => ({ ...cur, [kind]: (cur[kind] || []).filter((x) => x.id !== id) }));
    try { await remove(shop!.id, kind, id); } catch (e: any) { alert('Could not delete: ' + (e?.message || e)); loadData(shop!.id); }
  };

  const value: Ctx = {
    phase, demo, shop, me, email, data, lang, rate,
    setLang: (l) => { setLangS(l); try { localStorage.setItem('cafe:lang', l); } catch {} },
    t: (s) => translate(s, lang),
    nm: (x) => (lang === 'km' && x.name_km ? x.name_km : x.name),
    money: usd,
    riel: khr,
    put, putMany, del,
    updateShop: async (patch) => {
      const next = { ...shop!, ...patch, settings: patch.settings ? { ...shop!.settings, ...patch.settings } : shop!.settings };
      setShop(next);
      try { await saveShop(shop!.id, { name: next.name, settings: next.settings }); } catch (e: any) { alert('Could not save: ' + (e?.message || e)); }
    },
    deductStock: async (o) => {
      const items = new Map(dataRef.current.items.map((i: any) => [i.id, i]));
      const use = new Map<string, number>();
      for (const l of o.lines) for (const r of items.get(l.item_id)?.recipe || []) use.set(r.ingredient_id, (use.get(r.ingredient_id) || 0) + r.qty * l.qty);
      if (!use.size) return;
      const rows = (dataRef.current.ingredients as Ingredient[]).filter((g) => use.has(g.id)).map((g) => ({ ...g, qty: Math.round((g.qty - use.get(g.id)!) * 100) / 100 }));
      await putMany('ingredients', rows);
    },
    startDemo: () => {
      localStorage.setItem('cafe:demo-session', '1');
      if (CLOUD_CONFIGURED) localStorage.setItem('cafe:mode', 'demo');
      boot();
    },
    resetDemo: () => { localStorage.removeItem(DEMO_KEY); boot(); },
    signOut: async () => {
      if (isDemo()) { localStorage.removeItem('cafe:demo-session'); localStorage.removeItem('cafe:mode'); }
      else await supabase!.auth.signOut();
      setShop(null); setMe(null); setData(EMPTY);
      boot();
    },
    refresh: boot,
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}
