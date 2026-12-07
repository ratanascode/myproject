'use client';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Kind } from './types';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Cloud is configured when both keys are set. Without them, or when a visitor picks "Live demo", data stays in this browser. */
export const CLOUD_CONFIGURED = !!URL && !!KEY;
export const supabase: SupabaseClient | null = CLOUD_CONFIGURED ? createClient(URL!, KEY!) : null;

export function isDemo() {
  if (!CLOUD_CONFIGURED) return true;
  try { return localStorage.getItem('cafe:mode') === 'demo'; } catch { return false; }
}

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

// ---------- demo storage (localStorage) ----------
export const DEMO_KEY = 'cafe:demo';
export const DEMO_SHOP = 'demo-shop';
type DemoState = { shop: any; records: Record<string, Record<string, any>> };

export function demoRead(): DemoState | null {
  try { return JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); } catch { return null; }
}
export function demoWrite(s: DemoState) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(s)); }
  catch { alert('Browser storage is full. Remove some photos, or connect the free cloud (Supabase).'); }
}

// ---------- one API for both ----------
export async function loadAll(shopId: string): Promise<Record<string, any[]>> {
  const out: Record<string, any[]> = {};
  if (isDemo()) {
    const s = demoRead();
    for (const [k, v] of Object.entries(s?.records || {})) out[k] = Object.values(v);
    return out;
  }
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase!.from('records').select('kind,data').eq('shop_id', shopId).range(from, from + page - 1);
    if (error) throw error;
    for (const r of data || []) (out[r.kind] ||= []).push(r.data);
    if (!data || data.length < page) break;
  }
  return out;
}

export async function save(shopId: string, kind: Kind, row: any) {
  if (isDemo()) {
    const s = demoRead()!;
    (s.records[kind] ||= {})[row.id] = row;
    demoWrite(s);
    return;
  }
  const { error } = await supabase!.from('records').upsert({ shop_id: shopId, kind, id: row.id, data: row, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function saveMany(shopId: string, kind: Kind, rows: any[]) {
  if (!rows.length) return;
  if (isDemo()) {
    const s = demoRead()!;
    for (const r of rows) (s.records[kind] ||= {})[r.id] = r;
    demoWrite(s);
    return;
  }
  const now = new Date().toISOString();
  const { error } = await supabase!.from('records').upsert(rows.map((r) => ({ shop_id: shopId, kind, id: r.id, data: r, updated_at: now })));
  if (error) throw error;
}

export async function remove(shopId: string, kind: Kind, id: string) {
  if (isDemo()) {
    const s = demoRead()!;
    delete s.records[kind]?.[id];
    demoWrite(s);
    return;
  }
  const { error } = await supabase!.from('records').delete().match({ shop_id: shopId, kind, id });
  if (error) throw error;
}

/** Changes made elsewhere (another device, the Mini App, staff check-in) arrive here. */
export function subscribe(shopId: string, onChange: (kind: string, row: any | null, id: string) => void) {
  if (isDemo()) {
    // other tabs of this browser (e.g. the Mini App opened beside the POS)
    const h = (e: StorageEvent) => { if (e.key === DEMO_KEY) onChange('*', null, ''); };
    window.addEventListener('storage', h);
    return () => window.removeEventListener('storage', h);
  }
  const ch = supabase!
    .channel('records-' + shopId)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `shop_id=eq.${shopId}` }, (p: any) => {
      if (p.eventType === 'DELETE') onChange(p.old?.kind || '*', null, p.old?.id);
      else onChange(p.new.kind, p.new.data, p.new.id);
    })
    .subscribe();
  return () => { supabase!.removeChannel(ch); };
}

export async function saveShop(shopId: string, patch: { name?: string; settings?: any }) {
  if (isDemo()) {
    const s = demoRead()!;
    s.shop = { ...s.shop, ...patch };
    demoWrite(s);
    return;
  }
  const { error } = await supabase!.from('shops').update(patch).eq('id', shopId);
  if (error) throw error;
}
