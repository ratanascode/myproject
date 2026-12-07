import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * Stock of one design (or some of its colours) from the Acacia website, as its "Availability (cumulated per date)" shows it.
 * GET /api/stock?collection=Moonglade&design=Moonglade[&colours=01-Cactus,02-Pistachio]  (no colours = all of them)
 * Answers, per colour: Belgium stock (the first date after today, about 7-10 working days away), new production after
 * that, and the date from which it is made to order. Quantities on the website add up over the dates; here each line
 * is only what that date adds. Stock dated today is the Malaysia warehouse and is left out.
 */
const SITE = 'https://www.acaciafabrics.com';
const DAY = 86400000;
const BELGIUM_MAX_DAYS = 21; // a first date later than this is new production, not Belgium stock

type Cal = { stockQuantity: number; stockDate: string; isMaxLeadTime: boolean; lastUpdateDate?: string };
export type StockLine = { qty: number; date: string };
export type ColourStock = {
  id: number; name: string; url: string; updated: string | null;
  belgium: StockLine | null; production: StockLine[]; madeToOrder: string | null;
};

const cache = new Map<string, { at: number; data: unknown }>();
const FRESH = 30 * 60 * 1000; // the website updates once a day; half an hour old is fresh enough
function cached<T>(key: string): T | null { const h = cache.get(key); return h && Date.now() - h.at < FRESH ? (h.data as T) : null; }
const plain = (s: string) => s.toLowerCase().replace(/\*/g, '').replace(/\s+/g, ' ').trim();

async function getJson(url: string) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (CRM stock check)', Accept: 'application/json' }, cache: 'no-store' });
  if (!r.ok) throw new Error(`website answered ${r.status}`);
  return r.json();
}

/** The website's colours of one design: product number and "01-Cactus" style name. */
async function coloursOf(collection: string, design: string) {
  const find = async (filter: string) => {
    const q = { page: 1, pageSize: 100, filter, prefilter: 'status.eq.RN' };
    const j = await getJson(`${SITE}/api/ods/products?fields=productId,productName,collectionName,designName&q=${encodeURIComponent(JSON.stringify(q))}`);
    return ((j.results || []) as { item: { productId: number; productName: string } }[]).map((r) => ({ id: r.item.productId, name: String(r.item.productName || '').trim() }));
  };
  const clean = (s: string) => s.replace(/[/]/g, ' ').trim();
  let list = collection ? await find(`collectionName.eq.${clean(collection)}/designName.eq.${clean(design)}`) : [];
  if (!list.length) list = await find(`designName.eq.${clean(design)}`);
  return list;
}

function readCalendar(rows: Cal[]): Omit<ColourStock, 'id' | 'name' | 'url'> {
  const updated = rows.find((r) => r.lastUpdateDate)?.lastUpdateDate || null;
  const today = updated || new Date().toISOString().slice(0, 10);
  const sorted = [...rows].sort((a, b) => (a.stockDate < b.stockDate ? -1 : 1));
  let before = 0; let belgium: StockLine | null = null; const production: StockLine[] = []; let madeToOrder: string | null = null;
  for (const r of sorted) {
    if (r.isMaxLeadTime) { madeToOrder = r.stockDate; break; }
    const add = Math.max(0, Math.round((r.stockQuantity - before) * 10) / 10);
    before = Math.max(before, r.stockQuantity);
    if (r.stockDate <= today) continue; // today = Malaysia warehouse
    const days = (Date.parse(r.stockDate) - Date.parse(today)) / DAY;
    if (!belgium && !production.length && days <= BELGIUM_MAX_DAYS) belgium = { qty: add, date: r.stockDate };
    else if (add > 0) production.push({ qty: add, date: r.stockDate });
  }
  return { updated, belgium, production, madeToOrder };
}

async function signedIn(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return true; // demo mode
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const { data, error } = await createClient(url, anon, { auth: { persistSession: false } }).auth.getUser(token);
  return !error && !!data.user;
}

export async function GET(req: Request) {
  if (!(await signedIn(req))) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const collection = (sp.get('collection') || '').trim(), design = (sp.get('design') || '').trim();
  if (!design) return Response.json({ error: 'Which design?' }, { status: 400 });
  const want = (sp.get('colours') || '').split(',').map((x) => x.trim()).filter(Boolean);
  try {
    const key = `${collection}|${design}`.toLowerCase();
    let list = cached<{ id: number; name: string }[]>(key);
    if (!list) { list = await coloursOf(collection, design); cache.set(key, { at: Date.now(), data: list }); }
    // only the colours asked for: same "01-Cactus", same code or same name
    if (want.length) {
      const parts = (x: string) => { const m = x.match(/^\s*([0-9A-Za-z]{1,6})\s*[-–]\s*(.+)$/); return { code: (m?.[1] || '').toLowerCase(), name: plain(m ? m[2] : x) }; };
      const ws = want.map(parts);
      const picked = list.filter((c) => { const p = parts(c.name); return ws.some((w) => (w.code && w.code === p.code) || w.name === p.name); });
      if (picked.length) list = picked;
    }
    const out: ColourStock[] = [];
    // a few at a time, to be gentle with the website
    for (let i = 0; i < list.length; i += 8) {
      out.push(...await Promise.all(list.slice(i, i + 8).map(async (c) => {
        let rows = cached<Cal[]>('cal|' + c.id);
        if (!rows) {
          const j = await getJson(`${SITE}/api/ods/stock/${c.id}/calendar?includeMaxLeadTime=true`).catch(() => null);
          rows = j ? ((j.results || []) as { item: Cal }[]).map((r) => r.item) : [];
          if (j) cache.set('cal|' + c.id, { at: Date.now(), data: rows });
        }
        return { id: c.id, name: c.name, url: `${SITE}/en/products/${c.id}`, ...readCalendar(rows) };
      })));
    }
    return Response.json({ colours: out, checked: new Date().toISOString() });
  } catch (e: any) {
    return Response.json({ error: `Could not reach the Acacia website (${e?.message || 'error'}). Try again in a minute.` }, { status: 502 });
  }
}
