'use client';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** DEMO mode = no Supabase configured: data lives in this browser (localStorage). */
export const DEMO = !URL || !KEY;
export const supabase: SupabaseClient | null = DEMO ? null : createClient(URL!, KEY!);

export const uid = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

export type Filter = Record<string, any>;
const WRITE_ONLY = new Set(['audit_log', 'share_links']);

const P = 'crm:';
const localCache: Record<string, any[]> = {};
function readLocal(t: string): any[] {
  if (localCache[t]) return localCache[t];
  try { localCache[t] = JSON.parse(localStorage.getItem(P + t) || '[]'); } catch { localCache[t] = []; }
  return localCache[t];
}
function writeLocal(t: string, rows: any[]) {
  localCache[t] = rows;
  try { localStorage.setItem(P + t, JSON.stringify(rows)); } catch (e) {
    alert('Browser storage is full. Connect Supabase for unlimited cloud storage.');
    throw e;
  }
}
const match = (r: any, f?: Filter) => !f || Object.entries(f).every(([k, v]) => r[k] === v);

function stamp(row: any) {
  const now = new Date().toISOString();
  // a key set to undefined (e.g. { ...copy, id: undefined }) must not wipe out the new id
  const clean = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
  return { id: uid(), created_at: now, ...clean };
}

async function sbAll(t: string, f?: Filter) {
  const out: any[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    let q: any = supabase!.from(t).select('*').range(from, from + page - 1);
    if (f) for (const [k, v] of Object.entries(f)) q = v === null ? q.is(k, null) : q.eq(k, v);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < page) break;
  }
  return out;
}

// ---------- shared table cache, change events and save status ----------
// Pages read from this cache, so moving between pages is instant. Every write changes the
// cache at once (before the server answers); if the server refuses, the cache is dropped
// and pages reload the real data.
type Listener = (table: string) => void;
export type SaveStatus = { pending: number; lastSaved: number; error?: string };
const tables = new Map<string, { rows: any[]; at: number }>();
const listeners = new Set<Listener>();
const statusListeners = new Set<(s: SaveStatus) => void>();
let status: SaveStatus = { pending: 0, lastSaved: 0 };
const emit = (t: string) => listeners.forEach((l) => l(t));
const setStatus = (p: Partial<SaveStatus>) => { status = { ...status, ...p }; statusListeners.forEach((l) => l(status)); };
export const cache = {
  get: (t: string) => tables.get(t)?.rows ?? null,
  age: (t: string) => (tables.has(t) ? Date.now() - tables.get(t)!.at : Infinity),
  clear: () => { tables.clear(); },
  /** drop these tables from the cache: every open page that shows them loads them again */
  invalidate: (...ts: string[]) => { ts.forEach((t) => { if (tables.delete(t)) emit(t); }); },
  subscribe: (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; },
  onStatus: (l: (s: SaveStatus) => void) => { statusListeners.add(l); l(status); return () => { statusListeners.delete(l); }; },
  /** an empty table for now (e.g. a database update not run yet); asked again next time */
  fill: (t: string, rows: any[]) => { if (!tables.has(t)) { tables.set(t, { rows, at: 0 }); emit(t); } },
  /** a change someone else made (live updates): put it in the cache so every open page shows it */
  apply: (t: string, kind: 'INSERT' | 'UPDATE' | 'DELETE', row: any) => {
    if (!row?.id) return;
    mutate(t, (rows) => kind === 'DELETE' ? rows.filter((r) => r.id !== row.id)
      : rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? { ...r, ...row } : r)) : [...rows, row]);
  },
};
function mutate(t: string, fn: (rows: any[]) => any[]) {
  const c = tables.get(t);
  if (c) { tables.set(t, { rows: fn(c.rows), at: c.at }); emit(t); }
}
async function tracked<T>(t: string, run: () => Promise<T>): Promise<T> {
  setStatus({ pending: status.pending + 1, error: undefined });
  try {
    const r = await run();
    setStatus({ pending: status.pending - 1, lastSaved: Date.now() });
    return r;
  } catch (e: any) {
    setStatus({ pending: status.pending - 1, error: e?.message || String(e) });
    if (tables.delete(t)) emit(t);
    throw e;
  }
}

/** Demo mode only: pretend the network is slow (localStorage 'crm:demo-latency' = milliseconds), to try loading states. */
async function demoLatency() {
  let ms = 0; try { ms = +(localStorage.getItem('crm:demo-latency') || 0); } catch {}
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
}

export const db = {
  async list<T = any>(t: string, f?: Filter): Promise<T[]> {
    if (supabase) return sbAll(t, f);
    await demoLatency();
    return readLocal(t).filter((r) => match(r, f)).map((r) => ({ ...r }));
  },
  /** Whole table: from the shared cache if it is younger than maxAgeMs, otherwise fetched (and cached). */
  async all<T = any>(t: string, maxAgeMs = 0): Promise<T[]> {
    if (cache.age(t) <= maxAgeMs) return cache.get(t)!;
    const rows = await db.list<T>(t);
    tables.set(t, { rows, at: Date.now() }); emit(t);
    return rows;
  },
  async get<T = any>(t: string, id: string): Promise<T | null> {
    if (supabase) {
      const { data, error } = await supabase.from(t).select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data as T;
    }
    await demoLatency();
    const r = readLocal(t).find((x) => x.id === id);
    return r ? { ...r } : null;
  },
  async insert<T = any>(t: string, rows: any | any[]): Promise<T[]> {
    const arr = (Array.isArray(rows) ? rows : [rows]).map(stamp);
    mutate(t, (c) => [...c, ...arr]);
    return tracked(t, async () => {
      if (supabase) {
        // write-only tables: people may add rows they cannot read back (e.g. staff writing the Activity Log)
        if (WRITE_ONLY.has(t)) {
          for (let i = 0; i < arr.length; i += 500) { const { error } = await supabase.from(t).insert(arr.slice(i, i + 500)); if (error) throw error; }
          return arr;
        }
        const out: any[] = [];
        for (let i = 0; i < arr.length; i += 500) {
          const { data, error } = await supabase.from(t).insert(arr.slice(i, i + 500)).select();
          if (error) throw error;
          out.push(...(data || []));
        }
        return out;
      }
      writeLocal(t, [...readLocal(t), ...arr]);
      return arr;
    });
  },
  async update<T = any>(t: string, id: string, patch: any): Promise<T | null> {
    mutate(t, (c) => c.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    return tracked(t, async () => {
      if (supabase) {
        const { data, error } = await supabase.from(t).update(patch).eq('id', id).select().maybeSingle();
        if (error) throw error;
        return data as T;
      }
      let out: any = null;
      writeLocal(t, readLocal(t).map((r) => (r.id === id ? (out = { ...r, ...patch }) : r)));
      return out;
    });
  },
  /** Give many rows the same change at once (e.g. assign 300 customers to one sales person). */
  async updateIds(t: string, ids: string[], patch: any): Promise<void> {
    if (!ids.length) return;
    const set = new Set(ids);
    mutate(t, (c) => c.map((r) => (set.has(r.id) ? { ...r, ...patch } : r)));
    return tracked(t, async () => {
      if (supabase) {
        for (let i = 0; i < ids.length; i += 200) {
          const { error } = await supabase.from(t).update(patch).in('id', ids.slice(i, i + 200));
          if (error) throw error;
        }
        return;
      }
      writeLocal(t, readLocal(t).map((r) => (set.has(r.id) ? { ...r, ...patch } : r)));
    });
  },
  /** Update every row matching the filter (e.g. rename a brand everywhere). Returns rows changed (demo mode) or -1. */
  async updateWhere(t: string, f: Filter, patch: any): Promise<number> {
    mutate(t, (c) => c.map((r) => (match(r, f) ? { ...r, ...patch } : r)));
    return tracked(t, async () => {
      if (supabase) {
        let q: any = supabase.from(t).update(patch);
        for (const [k, v] of Object.entries(f)) q = q.eq(k, v);
        const { error } = await q;
        if (error) throw error;
        return -1;
      }
      let n = 0;
      writeLocal(t, readLocal(t).map((r) => (match(r, f) ? (n++, { ...r, ...patch }) : r)));
      return n;
    });
  },
  async upsert(t: string, rows: any[]) {
    mutate(t, (c) => { const m = new Map(c.map((r) => [r.id, r])); rows.forEach((r) => m.set(r.id, { ...(m.get(r.id) || {}), ...r })); return Array.from(m.values()); });
    return tracked(t, async () => {
      if (supabase) {
        const { error } = await supabase.from(t).upsert(rows);
        if (error) throw error;
        return;
      }
      const cur = readLocal(t);
      const byId = new Map(cur.map((r) => [r.id, r]));
      rows.forEach((r) => byId.set(r.id, { ...(byId.get(r.id) || {}), ...stamp(r) }));
      writeLocal(t, Array.from(byId.values()));
    });
  },
  async remove(t: string, id: string | string[]) {
    const ids = Array.isArray(id) ? id : [id];
    if (!ids.length) return;
    const s = new Set(ids);
    mutate(t, (c) => c.filter((r) => !s.has(r.id)));
    return tracked(t, async () => {
      if (supabase) {
        for (let i = 0; i < ids.length; i += 300) {
          const { error } = await supabase.from(t).delete().in('id', ids.slice(i, i + 300));
          if (error) throw error;
        }
        return;
      }
      writeLocal(t, readLocal(t).filter((r) => !s.has(r.id)));
    });
  },
  /** demo only: wipe everything */
  resetLocal() {
    Object.keys(localStorage).filter((k) => k.startsWith(P)).forEach((k) => localStorage.removeItem(k));
    Object.keys(localCache).forEach((k) => delete localCache[k]);
    tables.clear();
  },
};
