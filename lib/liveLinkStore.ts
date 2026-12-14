/**
 * The live Excel link's saved state (IndexedDB) and file permission. Kept apart from the sync itself, so
 * every page can watch the link without loading the Excel reader; that loads only when a sync runs.
 */
import type { DateOrder, Check, Skipped, SyncResult } from './salesSync';

/**
 * The live link to a sales Excel file on this computer (Chrome / Edge). The file handle is kept in this
 * browser's IndexedDB, so the link survives closing the CRM; the browser may ask once per visit to allow reading it.
 */
export type LiveLink = {
  id: string;                     // marks the sales that came from this file (sales.import_id)
  handle: any;                    // FileSystemFileHandle
  name: string;
  sheet?: string;
  map: Record<string, string>;
  order: DateOrder;
  paused?: boolean;
  lastModified?: number;          // the file version last synced (or last looked at, when it needed your OK)
  lastSync?: string;              // ISO time
  last?: SyncResult & { lines: number };
  skipped?: Skipped[];
  pending?: SyncResult & { lines: number };   // a big change waiting for your OK
  error?: string;
  saveError?: string;             // the file was read, but the CRM could not save the changes (tried again a minute later)
  saveErrorAt?: number;
  saveErrorFile?: number;         // the file version that failed
  copies?: number;
  check?: Check;
  fillEmpty?: boolean;            // false: only the TOTAL column counts, like an Excel pivot; true: fill empty totals, subtract CN rows                  // the file's TOTAL column compared with what the CRM counts                // sales outside the link that look like copies of file rows (an earlier upload)
};

export const fsSupported = () => typeof window !== 'undefined' && 'showOpenFilePicker' in window;
export const linkIdFor = (fileName: string) => 'live:' + fileName.trim().toLowerCase();

const DB = 'crm-live', STORE = 'links', KEY = 'sales';
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await idb();
  return new Promise((res, rej) => { const r = f(d.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = () => res(r.result as T); r.onerror = () => rej(r.error); });
}
export const getLink = () => tx<LiveLink | undefined>('readonly', (s) => s.get(KEY)).then((x) => x || null).catch(() => null);
export async function saveLink(l: LiveLink) { await tx('readwrite', (s) => s.put(l, KEY)); emit(); }
export async function deleteLink() { await tx('readwrite', (s) => s.delete(KEY)); emit(); }

const subs = new Set<() => void>();
export const onLinkChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const emit = () => subs.forEach((f) => f());

/** 'granted', or 'prompt' when the browser needs a click to allow reading the file again. */
export async function permission(handle: any, ask = false): Promise<'granted' | 'denied' | 'prompt'> {
  try {
    const q = await handle.queryPermission({ mode: 'read' });
    if (q === 'granted' || !ask) return q;
    return await handle.requestPermission({ mode: 'read' });
  } catch { return 'denied'; }
}

