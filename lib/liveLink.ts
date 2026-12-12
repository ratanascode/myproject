import * as XLSX from 'xlsx';
import { autoMap, compareWithExcel, findCopies, guessDateOrder, readTable, syncSales, toLines, type DateOrder, type Check, type Skipped, type SyncResult } from './salesSync';
import type { ExchangeRate } from './types';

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

export async function openWorkbook(file: File) { return XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true }); }

/** Only one tab syncs at a time (two tabs syncing together would add rows twice). */
function withLock<T>(f: () => Promise<T>): Promise<T | null> {
  const locks = (navigator as any).locks;
  if (!locks) return f();
  return locks.request('crm-live-sales', { ifAvailable: true }, async (lock: any) => (lock ? f() : null));
}

/**
 * Read the file and bring the CRM in step. Without `force`, a change that would remove many sales waits for your OK.
 * `always` re-reads even when the file hasn't changed since last time.
 */
export async function runSync(rates: ExchangeRate[], o: { force?: boolean; always?: boolean } = {}): Promise<{ link: LiveLink; changed: boolean } | null> {
  return withLock(async () => {
    const link = await getLink();                  // fresh copy: another tab may have synced already
    if (!link || (link.paused && !o.always)) return null;
    let file: File;
    try { file = await link.handle.getFile(); }
    catch { const l = { ...link, error: `Can’t open ${link.name}. Was it moved, renamed or deleted?` }; await saveLink(l); return { link: l, changed: false }; }
    // links made before credit notes were understood: look for that column once, and re-read the file
    const upgrade = link.map.credit === undefined || link.check === undefined || link.fillEmpty === undefined;
    if (link.fillEmpty === undefined) link.fillEmpty = false;   // links made before this choice: count TOTAL only, like the pivot
    // after a failed save, try again once a minute (or at once when the file changes or you press Sync now)
    if (!o.always && !o.force && link.saveError && file.lastModified === link.saveErrorFile && Date.now() - (link.saveErrorAt || 0) < 60_000) return { link, changed: false };
    if (!o.always && !o.force && !upgrade && !link.saveError && file.lastModified === link.lastModified) {
      // links made before copies were checked: look once
      if (link.copies === undefined && link.lastSync) { const l = { ...link, copies: (await findCopies(link.id)).length }; await saveLink(l); return { link: l, changed: false }; }
      return { link, changed: false };
    }
    let wb: XLSX.WorkBook;
    try { wb = await openWorkbook(file); }
    catch { return { link, changed: false }; }       // Excel may still be writing it: try again on the next look
    const t = readTable(wb, link.sheet);
    if (t && upgrade) link.map = { ...link.map, credit: autoMap(t.headers).credit || '' };
    if (!t) { const l = { ...link, error: 'No sheet with your columns was found in the file.', lastModified: file.lastModified }; await saveLink(l); return { link: l, changed: false }; }
    // typed dates like 1/19/2026 show which way round the file writes them; real Excel dates don't need this
    const di = link.map.date ? t.headers.indexOf(link.map.date) : -1;
    const order = (di >= 0 && guessDateOrder(t.rows.map((r) => r[di]))) || link.order;
    if (order !== link.order) link.order = order;
    const { lines, skipped } = toLines(t, link.map, order, { fillEmpty: link.fillEmpty });
    let r: Awaited<ReturnType<typeof syncSales>>;
    try { r = await syncSales(lines, link.id, { rates, force: o.force }); }
    catch (e: any) {
      // not saved: say so (lastModified stays, so the next look tries again)
      const l = { ...link, saveError: `The CRM couldn’t save the changes from ${link.name}: ${e?.message || e}. It tries again every minute.`, saveErrorAt: Date.now(), saveErrorFile: file.lastModified };
      await saveLink(l);
      return { link: l, changed: false };
    }
    const copies = r.needsOk ? link.copies : await findCopies(link.id).then((c) => c.length, () => link.copies);
    const now = new Date().toISOString();
    const l: LiveLink = r.needsOk
      ? { ...link, pending: { ...r, lines: lines.length }, lastModified: file.lastModified, skipped, error: undefined, saveError: undefined, saveErrorAt: undefined, check: compareWithExcel(lines, skipped) }
      : { ...link, pending: undefined, last: { ...r, lines: lines.length }, lastSync: now, lastModified: file.lastModified, skipped, error: undefined, saveError: undefined, saveErrorAt: undefined, copies, check: compareWithExcel(lines, skipped) };
    await saveLink(l);
    return { link: l, changed: !r.needsOk && (r.added > 0 || r.removed > 0 || r.matched > 0 || (r.fromQuotes || 0) > 0) };
  });
}
