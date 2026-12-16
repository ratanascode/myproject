'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEMO, db, supabase } from './db';
import { translate, Lang } from './i18n';
import type { ExchangeRate, Level, Module, Profile } from './types';
import { DEFAULT_SETTINGS, seedDemo, seedSamplesDemo } from './seed';
import { fmtKHR, fmtUSD, rateOn, today } from './utils';
import { Appearance, DEFAULT_APPEARANCE } from './backgrounds';
import { applyBrand, applyFavicon } from './brand';
import { cache } from './db';
import { seedPriceListsDemo } from './priceLists';
import { toast } from '@/components/Toast';

export type CurrencyMode = 'USD' | 'KHR' | 'BOTH';
export type Skin = 'mono' | 'lavender';
type Settings = typeof DEFAULT_SETTINGS & { appearance?: Appearance; last_backup?: string; brand_color?: string; skin?: Skin; slides?: any; layouts?: any; rules?: any };

interface Ctx {
  ready: boolean;
  me: Profile | null;
  settings: Settings;
  rates: ExchangeRate[];
  currentRate: number;
  theme: 'light' | 'dark';
  lang: Lang;
  currency: CurrencyMode;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  /** colour theme: personal choice, else the company default */
  skin: Skin;
  mySkin: Skin | null;
  setSkin: (s: Skin | null) => void;
  setTheme: (t: 'light' | 'dark') => void;
  setLang: (l: Lang) => void;
  setCurrency: (c: CurrencyMode) => void;
  t: (k: string) => string;
  /** The app's own name (menu, browser tab, login, installed app, stock pictures). Quotations and documents keep the company name. */
  appName: string;
  can: (m: Module, l?: Level) => boolean;
  money: (usd: number, rate?: number, mode?: CurrencyMode) => string;
  audit: (action: string, entity: string, entityId?: string, details?: string) => Promise<void>;
  saveSettings: (s: Settings) => Promise<void>;
  reloadRates: () => Promise<void>;
  savePrefs: (patch: Record<string, any>) => Promise<void>;
  setMe: (p: Profile | null) => void;
  signOut: () => Promise<void>;
  /** after logging in: the profile plus the company settings and rates the login screen already loaded (no second load) */
  primeSession: (p: Profile, data?: { settings?: any; rates?: ExchangeRate[] }) => void;
}

const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

function ls(k: string, d: string) { try { return localStorage.getItem(k) || d; } catch { return d; } }

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Profile | null>(null);
  const meRef = React.useRef<Profile | null>(null);
  meRef.current = me;
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [theme, setThemeS] = useState<'light' | 'dark'>('light');
  const [lang, setLangS] = useState<Lang>('en');
  const [currency, setCurrencyS] = useState<CurrencyMode>('USD');
  const [myLook, setMyLook] = useState<Appearance | null>(null);
  const [mySkin, setMySkinS] = useState<Skin | null>(null);

  useEffect(() => {
    setThemeS(ls('pref:theme', window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') as any);
    setLangS(ls('pref:lang', 'en') as Lang);
    setCurrencyS(ls('pref:currency', 'USD') as CurrencyMode);
    try { const a = localStorage.getItem('pref:appearance'); if (a) setMyLook(JSON.parse(a)); } catch {}
    try { const k = localStorage.getItem('pref:skin'); if (k === 'mono' || k === 'lavender') setMySkinS(k); } catch {}
    (async () => {
      if (DEMO && !localStorage.getItem('crm:seeded')) await seedDemo();
      if (DEMO) await seedSamplesDemo().catch(() => {});
      if (DEMO) await seedPriceListsDemo().catch(() => {});
      await loadSession();
      setReady(true);
    })();
    // One browser holds one login. When another tab or window of this browser logs in as someone else,
    // this one follows at once, so it never shows one person while working as another.
    const follow = (id: string | null | undefined) => {
      if (!id || !meRef.current || id === meRef.current.id) return;
      try { sessionStorage.setItem('crm:switched', '1'); } catch {}
      location.reload();
    };
    if (supabase) {
      const { data } = supabase.auth.onAuthStateChange((ev, session) => {
        if (ev === 'SIGNED_OUT') { setMe(null); return; }
        follow(session?.user?.id);
      });
      return () => data.subscription.unsubscribe();
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'crm:session') return;
      if (!e.newValue) setMe(null); else follow(e.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.lang = lang;
  }, [theme, lang]);

  const applySettings = (v: any) => setSettings({ ...DEFAULT_SETTINGS, ...v, company: { ...DEFAULT_SETTINGS.company, ...(v.company || {}) }, quote: { ...DEFAULT_SETTINGS.quote, ...(v.quote || {}) } });

  /** Company settings. Before login only the public branding (name, tagline, look) can be read. */
  async function loadSettings(loggedIn: boolean) {
    const [s] = await db.list('settings', { id: 'app' }).catch(() => []);
    if (s?.value && Object.keys(s.value).length) {
      applySettings(s.value);
      try { localStorage.setItem('crm:branding', JSON.stringify({ company: { name: s.value.company?.name, tagline: s.value.company?.tagline, logo: s.value.company?.logo, legal_name: s.value.company?.legal_name }, labels: { app_name: s.value.labels?.app_name }, appearance: s.value.appearance, brand_color: s.value.brand_color, skin: s.value.skin, login_slides: s.value.slides?.login })); } catch {}
      return;
    }
    if (!loggedIn && supabase) {
      const { data } = await supabase.rpc('public_branding').then((r) => r, () => ({ data: null } as any));
      if (data && typeof data === 'object') {
        applySettings({ company: data.company || {}, labels: data.labels?.app_name ? { app_name: data.labels.app_name } : {}, appearance: data.appearance || undefined, brand_color: data.brand_color || undefined, skin: data.skin || undefined, slides: data.login_slides ? { login: data.login_slides } : undefined });
        try { localStorage.setItem('crm:branding', JSON.stringify(data)); } catch {}
      }
    }
  }

  async function loadSession() {
    // show the last known company name instantly while the real settings load
    try { const b = JSON.parse(localStorage.getItem('crm:branding') || 'null'); if (b) applySettings({ company: b.company || {}, labels: b.labels?.app_name ? { app_name: b.labels.app_name } : {}, appearance: b.appearance || undefined, brand_color: b.brand_color || undefined, skin: b.skin || undefined, slides: b.login_slides ? { login: b.login_slides } : undefined }); } catch {}
    let pid: string | null = null;
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const aal = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (data.session && !(aal.data?.nextLevel === 'aal2' && aal.data?.currentLevel !== 'aal2')) pid = data.session.user.id;
    } else pid = localStorage.getItem('crm:session');
    if (pid) {
      try { localStorage.removeItem('crm:me-cache'); } catch {}
      const p = await db.get<Profile>('profiles', pid);
      if (p && p.active !== false) {
        await loadSettings(true);
        setRates(await db.list('exchange_rates').catch(() => []));
        setMe(p);
        try {
          if (sessionStorage.getItem('crm:switched')) {
            sessionStorage.removeItem('crm:switched');
            setTimeout(() => toast(`You are now logged in as ${p.name}: someone logged in with this account in another window or tab of this browser. To use two accounts at once, open the second one in a private window.`, 'info', { life: 12000 }), 800);
          }
        } catch {}
        if (p.prefs?.theme) setThemeS(p.prefs.theme);
        if (p.prefs?.lang) setLangS(p.prefs.lang);
        if (p.prefs?.appearance) setMyLook(p.prefs.appearance);
        if (p.prefs?.skin === 'mono' || p.prefs?.skin === 'lavender') setMySkinS(p.prefs.skin);
      }
    }
    if (!pid) await loadSettings(false);
  }

  // after logging in (or switching user), load the full settings and exchange rates,
  // unless the login screen just loaded them (primeSession)
  const primed = React.useRef(false);
  const meId = me?.id;
  useEffect(() => {
    if (!meId) return;
    if (primed.current) { primed.current = false; return; }
    loadSettings(true);
    db.list<ExchangeRate>('exchange_rates').then(setRates).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meId]);

  const skin: Skin = mySkin || (settings.skin === 'mono' ? 'mono' : 'lavender');
  useEffect(() => {
    document.documentElement.dataset.skin = skin;
    try { localStorage.setItem('crm:skin-default', settings.skin || 'lavender'); } catch {}
  }, [skin, settings.skin]);
  // the brand colour belongs to the Monochrome theme; Lavender has its own violet
  useEffect(() => { applyBrand(skin === 'mono' ? settings.brand_color : null, theme === 'dark'); }, [settings.brand_color, theme, skin]);
  useEffect(() => { applyFavicon((settings.company as any)?.logo); }, [(settings.company as any)?.logo]); // eslint-disable-line

  // the app's own name: set in Settings → Branding, else the company name
  const labelName = (settings.labels as any)?.app_name;
  const appName = String(labelName?.[lang] || labelName?.en || '').trim() || settings.company?.name || translate('app_name', lang);
  useEffect(() => {
    const n = appName;
    if (n) document.title = n;
  }, [appName]);

  const primeSession = useCallback((p: Profile, data?: { settings?: any; rates?: ExchangeRate[] }) => {
    if (data?.settings && Object.keys(data.settings).length) applySettings(data.settings);
    if (data?.rates) setRates(data.rates);
    if (p.prefs?.theme) setThemeS(p.prefs.theme);
    if (p.prefs?.lang) setLangS(p.prefs.lang);
    if (p.prefs?.appearance) setMyLook(p.prefs.appearance);
    if (p.prefs?.skin === 'mono' || p.prefs?.skin === 'lavender') setMySkinS(p.prefs.skin);
    primed.current = !!data?.settings;
    setMe(p);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const savePrefs = useCallback(async (patch: Record<string, any>) => {
    setMe((cur) => {
      if (!cur) return cur;
      const prefs = { ...(cur.prefs || {}), ...patch };
      db.update('profiles', cur.id, { prefs }).catch(() => {});
      return { ...cur, prefs };
    });
  }, []);

  const setTheme = (t: 'light' | 'dark') => { setThemeS(t); localStorage.setItem('pref:theme', t); savePrefs({ theme: t }); };
  const setLang = (l: Lang) => { setLangS(l); localStorage.setItem('pref:lang', l); savePrefs({ lang: l }); };
  const setCurrency = (c: CurrencyMode) => { setCurrencyS(c); localStorage.setItem('pref:currency', c); };
  const setSkin = (k: Skin | null) => { setMySkinS(k); try { if (k) localStorage.setItem('pref:skin', k); else localStorage.removeItem('pref:skin'); } catch {} savePrefs({ skin: k }); };

  const currentRate = useMemo(() => rateOn(rates, today()), [rates]);
  // Stable helpers: they only change when what they read changes, so screens don't redraw for nothing
  const t = useCallback((k: string) => translate(k, lang, settings.labels), [lang, settings.labels]);
  const can = useCallback((m: Module, l: Level = 'view') => {
    if (!me) return false;
    if (me.role === 'admin' || !!me.permissions?.[m]?.includes(l)) return true;
    // Stock & Price came after Products: anyone who may see products may check stock and prices (a branch login only by its own permission)
    return m === 'stock' && l === 'view' && !me.visibility?.branch_only && !!me.permissions?.products?.includes('view');
  }, [me]);
  const money = useCallback((usd: number, rate?: number, mode?: CurrencyMode) => {
    const r = rate ?? currentRate; const md = mode || currency;
    if (md === 'USD') return fmtUSD(usd);
    if (md === 'KHR') return fmtKHR(usd * r);
    return `${fmtUSD(usd)} · ${fmtKHR(usd * r)}`;
  }, [currentRate, currency]);

  const value = useMemo<Ctx>(() => {
    // personal choice > company default (Settings) > built-in default
    const appearance: Appearance = { ...DEFAULT_APPEARANCE, ...(settings.appearance || {}), ...(myLook || {}) };
    const setAppearance = (a: Appearance) => { setMyLook(a); try { localStorage.setItem('pref:appearance', JSON.stringify(a)); } catch {} savePrefs({ appearance: a }); };
    return {
      ready, me, settings, rates, currentRate, theme, lang, currency, appearance, setAppearance, skin, mySkin, setSkin,
      setTheme, setLang, setCurrency, setMe,
      t, appName, can, money,
      audit: async (action, entity, entityId, details) => {
        if (!me) return;
        await db.insert('audit_log', { user_id: me.id, user_name: me.name, action, entity, entity_id: entityId, details, at: new Date().toISOString() }).catch(() => {});
      },
      saveSettings: async (s) => {
        setSettings(s);
        const ex = await db.get('settings', 'app');
        if (ex) await db.update('settings', 'app', { value: s }); else await db.insert('settings', { id: 'app', value: s });
      },
      reloadRates: async () => setRates(await db.list('exchange_rates')),
      savePrefs, primeSession,
      signOut: async () => {
        if (me) await db.insert('audit_log', { user_id: me.id, user_name: me.name, action: 'logout', entity: 'session', at: new Date().toISOString() }).catch(() => {});
        // this device only: logging out on the computer leaves the phone logged in
        if (supabase) await supabase.auth.signOut({ scope: 'local' }); else localStorage.removeItem('crm:session');
        cache.clear();
        setMe(null);
      },
    };
  }, [ready, me, settings, rates, currentRate, theme, lang, currency, myLook, skin, mySkin, t, appName, can, money, savePrefs, primeSession]); // eslint-disable-line react-hooks/exhaustive-deps
  return <C.Provider value={value}>{children}</C.Provider>;
}
