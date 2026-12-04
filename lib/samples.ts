'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cache, db, DEMO, supabase, uid } from './db';
import { useApp } from './store';
import { MONTHS, visibleCustomers } from './utils';
import type { Customer, Profile, SampleBook, SampleKind, SampleMove } from './types';

// =====================================================================
// Samples books: stock balance, monthly report, email draft, offline queue
// =====================================================================

export const KIND_LABEL: Record<SampleKind, string> = { in: 'New in', delivered: 'Delivered', returned: 'Returned', adjust: 'Stock correction' };
export const KIND_TONE: Record<SampleKind, 'ok' | 'warn' | 'gray' | 'solid'> = { in: 'ok', delivered: 'warn', returned: 'ok', adjust: 'gray' };

/** How a movement changes the stock on the shelf. Delivered takes books out; new in and returned put books back. */
export const effect = (m: Pick<SampleMove, 'kind' | 'qty'>) => {
  const q = Number(m.qty) || 0;
  return m.kind === 'delivered' ? -Math.abs(q) : m.kind === 'adjust' ? q : Math.abs(q);
};

/** Balance per book, counting movements dated before `before` (yyyy-mm-dd), or all of them. */
export function balances(moves: SampleMove[], before?: string) {
  const out = new Map<string, number>();
  for (const m of moves) {
    if (before && m.date >= before) continue;
    out.set(m.book_id, (out.get(m.book_id) || 0) + effect(m));
  }
  return out;
}

/** Books still with each customer: delivered minus returned, all time. */
export function outstandingByCustomer(moves: SampleMove[]) {
  const out = new Map<string, Map<string, number>>();
  for (const m of moves) {
    if (!m.customer_id || (m.kind !== 'delivered' && m.kind !== 'returned')) continue;
    const c = out.get(m.customer_id) || new Map<string, number>();
    c.set(m.book_id, (c.get(m.book_id) || 0) + (m.kind === 'delivered' ? Math.abs(m.qty) : -Math.abs(m.qty)));
    out.set(m.customer_id, c);
  }
  return out;
}

export const ymOf = (d: string) => d.slice(0, 7);
export const ymLabel = (ym: string) => `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
export const ymShift = (ym: string, n: number) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const shortMonth = (ym: string) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;

export interface BookLine { book: SampleBook; opening: number; in: number; returned: number; delivered: number; adjust: number; balance: number }
export interface MonthReport {
  ym: string;
  lines: BookLine[]; // books with stock or movement
  totals: Omit<BookLine, 'book'>;
  customers: { customer: Customer | null; id: string; delivered: number; returned: number; outstanding: number }[];
  staff: { name: string; delivered: number; returned: number; in: number; records: number }[];
  low: { book: SampleBook; balance: number }[];
  moves: SampleMove[];
}

export function monthReport(ym: string, books: SampleBook[], moves: SampleMove[], customers: Customer[]): MonthReport {
  const start = `${ym}-01`, next = `${ymShift(ym, 1)}-01`;
  const open = balances(moves, start);
  const inMonth = moves.filter((m) => m.date >= start && m.date < next);
  const lines: BookLine[] = books.map((book) => {
    const ms = inMonth.filter((m) => m.book_id === book.id);
    const sum = (k: SampleKind) => ms.filter((m) => m.kind === k).reduce((a, m) => a + (k === 'adjust' ? Number(m.qty) || 0 : Math.abs(Number(m.qty) || 0)), 0);
    const l = { book, opening: open.get(book.id) || 0, in: sum('in'), returned: sum('returned'), delivered: sum('delivered'), adjust: sum('adjust'), balance: 0 };
    l.balance = l.opening + l.in + l.returned - l.delivered + l.adjust;
    return l;
  }).filter((l) => l.opening || l.in || l.returned || l.delivered || l.adjust || l.balance)
    .sort((a, b) => b.delivered - a.delivered || a.book.title.localeCompare(b.book.title));
  const totals = lines.reduce((t, l) => ({ opening: t.opening + l.opening, in: t.in + l.in, returned: t.returned + l.returned, delivered: t.delivered + l.delivered, adjust: t.adjust + l.adjust, balance: t.balance + l.balance }),
    { opening: 0, in: 0, returned: 0, delivered: 0, adjust: 0, balance: 0 });

  const upToEnd = moves.filter((m) => m.date < next);
  const outst = outstandingByCustomer(upToEnd);
  const cmap = new Map(customers.map((c) => [c.id, c]));
  const cids = new Set(inMonth.filter((m) => m.customer_id).map((m) => m.customer_id!));
  const custRows = Array.from(cids).map((id) => {
    const ms = inMonth.filter((m) => m.customer_id === id);
    return {
      id, customer: cmap.get(id) || null,
      delivered: ms.filter((m) => m.kind === 'delivered').reduce((a, m) => a + Math.abs(m.qty), 0),
      returned: ms.filter((m) => m.kind === 'returned').reduce((a, m) => a + Math.abs(m.qty), 0),
      outstanding: Array.from(outst.get(id)?.values() || []).reduce((a, n) => a + Math.max(0, n), 0),
    };
  }).sort((a, b) => b.delivered - a.delivered);

  const st = new Map<string, MonthReport['staff'][number]>();
  for (const m of inMonth) {
    const n = m.by_name || 'Unknown';
    const r = st.get(n) || { name: n, delivered: 0, returned: 0, in: 0, records: 0 };
    r.records++;
    if (m.kind === 'delivered') r.delivered += Math.abs(m.qty);
    if (m.kind === 'returned') r.returned += Math.abs(m.qty);
    if (m.kind === 'in') r.in += Math.abs(m.qty);
    st.set(n, r);
  }
  const low = lines.filter((l) => l.book.low_stock != null && l.balance <= (l.book.low_stock as number)).map((l) => ({ book: l.book, balance: l.balance }));
  return { ym, lines, totals, customers: custRows, staff: Array.from(st.values()).sort((a, b) => b.records - a.records), low, moves: inMonth.sort((a, b) => (a.date < b.date ? -1 : 1)) };
}

const n0 = (n: number) => n.toLocaleString('en-US');
const pad = (s: string, w: number, right = false) => { s = String(s); if (s.length > w) s = s.slice(0, w - 1) + '…'; return right ? s.padStart(w) : s.padEnd(w); };
const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** The monthly email: a plain-text body for mailto (works in every mail app) and an HTML version to paste into Gmail/Outlook. */
export function emailDraft(r: MonthReport, o: { company?: string; sender?: string; note?: string; topCustomers?: number }) {
  const label = ymLabel(r.ym);
  const subject = `Samples Books Report — ${label}${o.company ? ` — ${o.company}` : ''}`;
  const t = r.totals;
  const top = r.customers.slice(0, o.topCustomers ?? 5);
  const txt: string[] = [];
  txt.push('Hi team,', '', `Here is the samples books summary for ${label}.`, '');
  txt.push('SUMMARY');
  txt.push(`• Opening balance: ${n0(t.opening)}`);
  txt.push(`• New samples in: ${n0(t.in)}`);
  txt.push(`• Returned by customers: ${n0(t.returned)}`);
  txt.push(`• Delivered to customers: ${n0(t.delivered)}`);
  if (t.adjust) txt.push(`• Stock corrections: ${t.adjust > 0 ? '+' : ''}${n0(t.adjust)}`);
  txt.push(`• Balance remaining: ${n0(t.balance)}`, '');
  txt.push('BY BOOK');
  txt.push(`${pad('Title', 28)} ${pad('Open', 6, true)} ${pad('In', 5, true)} ${pad('Ret', 5, true)} ${pad('Deliv', 6, true)} ${pad('Bal', 6, true)}`);
  for (const l of r.lines) txt.push(`${pad(l.book.title, 28)} ${pad(n0(l.opening), 6, true)} ${pad(n0(l.in), 5, true)} ${pad(n0(l.returned), 5, true)} ${pad(n0(l.delivered), 6, true)} ${pad(n0(l.balance), 6, true)}`);
  txt.push('');
  if (top.length) {
    txt.push('TOP CUSTOMERS THIS MONTH');
    top.forEach((c, i) => txt.push(`${i + 1}. ${c.customer?.name || 'Unknown'} — delivered ${n0(c.delivered)}${c.returned ? `, returned ${n0(c.returned)}` : ''}, still holding ${n0(c.outstanding)}`));
    txt.push('');
  }
  if (r.low.length) { txt.push('LOW STOCK — please reorder'); r.low.forEach((l) => txt.push(`• ${l.book.title}: ${n0(l.balance)} left`)); txt.push(''); }
  if (o.note) txt.push(o.note, '');
  txt.push('The Excel file with every record is attached.', '', 'Regards,', o.sender || '');
  const text = txt.join('\n');

  const th = 'style="text-align:left;padding:6px 10px;border-bottom:1px solid #ddd;background:#f4f2ff"';
  const td = 'style="padding:6px 10px;border-bottom:1px solid #eee"';
  const tdr = 'style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right"';
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1c1830">
<p>Hi team,</p><p>Here is the samples books summary for <b>${esc(label)}</b>.</p>
<table style="border-collapse:collapse;margin:8px 0"><tr><td ${td}>Opening balance</td><td ${tdr}>${n0(t.opening)}</td></tr><tr><td ${td}>New samples in</td><td ${tdr}>${n0(t.in)}</td></tr><tr><td ${td}>Returned by customers</td><td ${tdr}>${n0(t.returned)}</td></tr><tr><td ${td}>Delivered to customers</td><td ${tdr}>${n0(t.delivered)}</td></tr>${t.adjust ? `<tr><td ${td}>Stock corrections</td><td ${tdr}>${n0(t.adjust)}</td></tr>` : ''}<tr><td ${td}><b>Balance remaining</b></td><td ${tdr}><b>${n0(t.balance)}</b></td></tr></table>
<p><b>By book</b></p>
<table style="border-collapse:collapse;font-size:13px"><tr><th ${th}>Title</th><th ${th}>Opening</th><th ${th}>New in</th><th ${th}>Returned</th><th ${th}>Delivered</th><th ${th}>Balance</th></tr>
${r.lines.map((l) => `<tr><td ${td}>${esc(l.book.title)}</td><td ${tdr}>${n0(l.opening)}</td><td ${tdr}>${n0(l.in)}</td><td ${tdr}>${n0(l.returned)}</td><td ${tdr}>${n0(l.delivered)}</td><td ${tdr}><b>${n0(l.balance)}</b></td></tr>`).join('\n')}
</table>
${top.length ? `<p><b>Top customers this month</b></p><ol>${top.map((c) => `<li>${esc(c.customer?.name || 'Unknown')} — delivered ${n0(c.delivered)}${c.returned ? `, returned ${n0(c.returned)}` : ''}, still holding ${n0(c.outstanding)}</li>`).join('')}</ol>` : ''}
${r.low.length ? `<p><b>Low stock — please reorder</b></p><ul>${r.low.map((l) => `<li>${esc(l.book.title)}: ${n0(l.balance)} left</li>`).join('')}</ul>` : ''}
${o.note ? `<p>${esc(o.note)}</p>` : ''}
<p>The Excel file with every record is attached.</p><p>Regards,<br>${esc(o.sender || '')}</p></div>`;
  return { subject, text, html };
}

// ---------------------------------------------------------------------
// Offline queue. When the phone has no signal, records are kept on the phone
// and sent to the cloud as soon as it is back online.
// ---------------------------------------------------------------------
type Job = { id: string; table: string; op: 'insert' | 'update' | 'remove'; row?: any; rowId?: string; patch?: any; at: number };
const OUTBOX = 'crm:samples-outbox';
const outListeners = new Set<(n: Job[]) => void>();
const readOut = (): Job[] => { try { return JSON.parse(localStorage.getItem(OUTBOX) || '[]'); } catch { return []; } };
function writeOut(jobs: Job[]) {
  try { localStorage.setItem(OUTBOX, JSON.stringify(jobs)); } catch { throw new Error('The phone storage for offline records is full. Connect to the internet to send them.'); }
  outListeners.forEach((l) => l(jobs));
}
const isNetErr = (e: any) => typeof navigator !== 'undefined' && (!navigator.onLine || /failed to fetch|network|load failed|fetch failed|timeout/i.test(String(e?.message || e)));
const offline = () => !DEMO && typeof navigator !== 'undefined' && navigator.onLine === false;

function queue(job: Omit<Job, 'id' | 'at'>) {
  writeOut([...readOut(), { ...job, id: uid(), at: Date.now() }]);
}

/** Writes that work with or without internet. Returns 'queued' when kept on the phone for later. */
export const sw = {
  async insert(table: string, row: any): Promise<'saved' | 'queued'> {
    const r = { id: row.id || uid(), created_at: new Date().toISOString(), ...row };
    if (offline()) { queue({ table, op: 'insert', row: r }); return 'queued'; }
    try { await db.insert(table, r); return 'saved'; } catch (e) { if (isNetErr(e)) { queue({ table, op: 'insert', row: r }); return 'queued'; } throw e; }
  },
  async update(table: string, id: string, patch: any): Promise<'saved' | 'queued'> {
    if (offline()) { queue({ table, op: 'update', rowId: id, patch }); return 'queued'; }
    try { await db.update(table, id, patch); return 'saved'; } catch (e) { if (isNetErr(e)) { queue({ table, op: 'update', rowId: id, patch }); return 'queued'; } throw e; }
  },
  async remove(table: string, id: string): Promise<'saved' | 'queued'> {
    if (offline()) { queue({ table, op: 'remove', rowId: id }); return 'queued'; }
    try { await db.remove(table, id); return 'saved'; } catch (e) { if (isNetErr(e)) { queue({ table, op: 'remove', rowId: id }); return 'queued'; } throw e; }
  },
};

async function dataUrlToCloud(url: string): Promise<string> {
  if (!supabase || !url?.startsWith('data:image')) return url;
  try {
    const blob = await (await fetch(url)).blob();
    const path = `samples/${uid()}.${blob.type.includes('png') ? 'png' : 'webp'}`;
    const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' });
    if (error) return url;
    return supabase.storage.from('media').getPublicUrl(path).data.publicUrl;
  } catch { return url; }
}

let flushing = false;
/** Send records kept on the phone. Returns how many were sent. */
export async function flushOutbox(): Promise<number> {
  if (flushing || offline()) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (let jobs = readOut(); jobs.length; jobs = readOut()) {
      const j = jobs[0];
      try {
        if (j.op === 'insert') {
          const row = { ...j.row };
          if (row.photo) row.photo = await dataUrlToCloud(row.photo);
          await db.upsert(j.table, [row]); // upsert: safe if the first try reached the server before the signal dropped
        } else if (j.op === 'update') await db.update(j.table, j.rowId!, j.patch);
        else await db.remove(j.table, j.rowId!);
      } catch (e) {
        if (isNetErr(e)) break; // still no signal: try later
        console.warn('Offline record could not be saved and was dropped', j, e);
        // keep a copy so nothing is silently lost
        try { localStorage.setItem('crm:samples-failed', JSON.stringify([...JSON.parse(localStorage.getItem('crm:samples-failed') || '[]'), { ...j, error: String((e as any)?.message || e) }])); } catch {}
      }
      writeOut(readOut().filter((x) => x.id !== j.id));
      sent++;
    }
  } finally { flushing = false; }
  return sent;
}

export function useOutbox() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setJobs(readOut()); setOnline(navigator.onLine);
    outListeners.add(setJobs);
    const on = () => { setOnline(true); flushOutbox(); };
    const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    flushOutbox();
    const t = setInterval(() => { if (navigator.onLine && readOut().length) flushOutbox(); }, 30_000);
    return () => { outListeners.delete(setJobs); window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(t); };
  }, []);
  return { jobs, online };
}

// ---------------------------------------------------------------------
// Data for the Samples pages: books, movements, customers. A copy is kept on
// the phone so the pages still open (and recording works) without internet.
// ---------------------------------------------------------------------
const SNAP = 'crm:snap:';
const snap = (t: string): any[] | null => { try { return JSON.parse(localStorage.getItem(SNAP + t) || 'null'); } catch { return null; } };
function saveSnap(t: string, rows: any[]) {
  if (DEMO) return;
  // keep the copy small: inline photos are left out (web-address photos stay)
  const slim = rows.map((r) => {
    const o: any = { ...r };
    if (typeof o.photo === 'string' && o.photo.startsWith('data:')) o.photo = null;
    if (typeof o.logo === 'string' && o.logo.startsWith('data:')) o.logo = null;
    if (o.signature) o.signature = null;
    return t === 'customers' ? { id: o.id, name: o.name, company: o.company, phone: o.phone, email: o.email, assigned_to: o.assigned_to, group_name: o.group_name } : o;
  });
  try { localStorage.setItem(SNAP + t, JSON.stringify(slim)); } catch {}
}

const TABLES = ['sample_books', 'sample_moves', 'customers', 'profiles'] as const;

function applyJobs(t: string, rows: any[], jobs: Job[]) {
  let out = rows;
  for (const j of jobs) {
    if (j.table !== t) continue;
    if (j.op === 'insert' && !out.some((r) => r.id === j.row.id)) out = [...out, { ...j.row, _pending: true }];
    if (j.op === 'update') out = out.map((r) => (r.id === j.rowId ? { ...r, ...j.patch, _pending: true } : r));
    if (j.op === 'remove') out = out.filter((r) => r.id !== j.rowId);
  }
  return out;
}

export function useSamples() {
  const { me } = useApp();
  const { jobs, online } = useOutbox();
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fromCopy, setFromCopy] = useState(false);

  const load = useCallback(async (maxAge: number) => {
    let copy = false;
    if (DEMO) await import('./seed').then((m) => m.seedSamplesDemo()).catch(() => {});
    await Promise.all(TABLES.map(async (t) => {
      try { const rows = await db.all(t, maxAge); saveSnap(t, rows); }
      catch { copy = true; }
    }));
    setFromCopy(copy); setLoading(false); setTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!me) return;
    load(15_000);
    const off = cache.subscribe((t) => {
      if (!(TABLES as readonly string[]).includes(t)) return;
      if (cache.get(t) === null) db.all(t).then((rows) => saveSnap(t, rows)).catch(() => {}).finally(() => setTick((n) => n + 1));
      else setTick((n) => n + 1);
    });
    return off;
  }, [me, load]);

  return useMemo(() => {
    const rows = (t: string) => applyJobs(t, cache.get(t) ?? snap(t) ?? [], jobs);
    const books = (rows('sample_books') as SampleBook[]).filter((b) => b.active !== false).sort((a, b) => a.title.localeCompare(b.title));
    const allBooks = rows('sample_books') as SampleBook[];
    const moves = (rows('sample_moves') as SampleMove[]).sort((a, b) => (a.date === b.date ? ((a.created_at || '') < (b.created_at || '') ? 1 : -1) : a.date < b.date ? 1 : -1));
    const customers = me ? visibleCustomers(rows('customers') as Customer[], me).sort((a, b) => a.name.localeCompare(b.name)) : [];
    const profiles = rows('profiles') as Profile[];
    const bal = balances(moves);
    return { loading: loading && !books.length, fromCopy, online, pending: jobs.length, books, allBooks, moves, customers, profiles, bal, reload: () => load(0) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, jobs, me, loading, fromCopy, online]);
}

/** Find a book by scanned/typed code, then by title. */
export function findBook(books: SampleBook[], q: string) {
  const s = q.trim().toLowerCase().replace(/[\s-]/g, '');
  if (!s) return null;
  return books.find((b) => (b.code || '').toLowerCase().replace(/[\s-]/g, '') === s)
    || books.find((b) => b.title.toLowerCase() === q.trim().toLowerCase()) || null;
}
