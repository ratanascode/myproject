import * as XLSX from 'xlsx';
import { autoMap, compareWithExcel, findCopies, guessDateOrder, readTable, syncSales, toLines, type DateOrder, type Check, type Skipped, type SyncResult } from './salesSync';
import type { ExchangeRate } from './types';
import { getLink, saveLink, type LiveLink } from './liveLinkStore';
export * from './liveLinkStore';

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
