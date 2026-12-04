'use client';
import { useEffect, useState } from 'react';
import { cache, supabase } from './db';

/**
 * Live updates: when a teammate adds an order, payment, comment etc. it appears on everyone's screen
 * without reloading. Also keeps track of who is online and which page they are on.
 * Needs update 008 (adds these tables to Supabase Realtime); without it the app still refreshes every 15 seconds.
 */
const LIVE_TABLES = ['orders', 'quotations', 'activities', 'tasks', 'customers', 'documents', 'comments', 'sample_books', 'sample_moves', 'sample_customers'];
export type Online = { id: string; page: string; at: number };
let online: Online[] = [];
const subs = new Set<(o: Online[]) => void>();
let channel: any = null;

export function startLive(userId: string) {
  if (!supabase || channel) return () => {};
  const ch = supabase.channel('crm-live', { config: { presence: { key: userId } } });
  LIVE_TABLES.forEach((t) => ch.on('postgres_changes' as any, { event: '*', schema: 'public', table: t }, (p: any) => {
    cache.apply(t, p.eventType, p.eventType === 'DELETE' ? p.old : p.new);
  }));
  ch.on('presence', { event: 'sync' }, () => {
    const st = ch.presenceState() as Record<string, any[]>;
    online = Object.entries(st).map(([id, metas]) => { const m = metas[metas.length - 1] || {}; return { id, page: m.page || '', at: m.at || 0 }; });
    subs.forEach((s) => s(online));
  });
  ch.subscribe((s: string) => { if (s === 'SUBSCRIBED') ch.track({ page: location.pathname, at: Date.now() }); });
  channel = ch;
  return () => { supabase!.removeChannel(ch); channel = null; online = []; };
}

/** Tell teammates which page I am on (for "Dara is also viewing"). */
export function setPage(path: string) { channel?.track({ page: path, at: Date.now() }).catch?.(() => {}); }

export function useOnline() {
  const [o, setO] = useState<Online[]>(online);
  useEffect(() => { subs.add(setO); setO(online); return () => { subs.delete(setO); }; }, []);
  return o;
}

/** Other people looking at the same page right now. */
export function useViewers(path: string, myId?: string) {
  return useOnline().filter((o) => o.page === path && o.id !== myId);
}
