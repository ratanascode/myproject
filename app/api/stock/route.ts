import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * Stock of one design (or some of its colours) from the Acacia website, as its "Availability (cumulated per date)" shows it.
 * GET /api/stock?collection=Moonglade&design=Moonglade[&colours=01-Cactus,02-Pistachio]  (no colours = all of them)
 * Answers, per colour: Belgium stock (the first date after today, about 7-10 working days away), new production after
 * that, and the date from which it is made to order. Quantities on the website add up over the dates; here each line
 * is only what that date adds. Stock dated today is the Malaysia warehouse and is left out.
 *
 * GET /api/stock?search=kite 27  looks on the website itself, for designs that are not in our product list:
 * the designs whose name holds the words (at most 4), only the colours that match the other words, each with its
 * swatch photo and stock.
 */
const SITE = 'https://www.acaciafabrics.com';
const DAY = 86400000;
const BELGIUM_MAX_DAYS = 21; // a first date later than this is new production, not Belgium stock

type Cal = { stockQuantity: number; stockDate: string; isMaxLeadTime: boolean; lastUpdateDate?: string };
export type StockLine = { qty: number; date: string };
export type ColourStock = {
  id: number; name: string; url: string; updated: string | null;
  belgium: StockLine | null; production: StockLine[]; madeToOrder: string | null;
  image?: string | null;
};
/** A design found on the website (not in our product list). */
export type WebDesign = { collection: string; design: string; designId: number; width: number | null; composition: string | null; colours: ColourStock[] };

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

/** Only letters, digits, spaces, hyphens and apostrophes reach the website's filter (its own "/" and "." mean something). */
const words = (s: string) => s.normalize('NFKC').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).split(' ').filter(Boolean);
const FIELDS = 'productId,productName,collectionName,designName,designId,selvedge_useable_width_cm,total_composition';
type SiteItem = { productId: number; productName: string; collectionName: string; designName: string; designId: number; selvedge_useable_width_cm?: number; total_composition?: string };

/** "27" matches the colour 27-Pine (and 027), a word matches the colour name. */
function colourMatches(productName: string, w: string) {
  const code = productName.match(/^\s*([0-9A-Za-z]{1,6})\s*[-–]/)?.[1] || '';
  if (/^\d+$/.test(w)) return !!code && /^\d+$/.test(code) && +code === +w;
  return plain(productName).includes(plain(w));
}

/** Designs on the website whose design (or collection) name holds the first words typed; the other words pick colours. */
async function searchSite(text: string): Promise<WebDesign[]> {
  const ws = words(text);
  const named = (w: string) => /\p{L}/u.test(w) && w.length >= 2;
  // the longest run of words from the start that names a design, then any single word ("pine kite" finds Kite)
  const tries: string[][] = [];
  for (let n = ws.length; n >= 1; n--) if (ws.slice(0, n).some(named)) tries.push(ws.slice(0, n));
  ws.forEach((w, i) => { if (i > 0 && named(w) && w.length >= 3) tries.push([w]); });
  const uniq = tries.filter((t, i) => tries.findIndex((u) => u.join(' ') === t.join(' ')) === i);
  // a try counts only when some colour also matches the other words ("pine kite": "pine" names other designs, none with a colour "kite")
  let designs: SiteItem[][] = [];
  outer: for (const field of ['designName', 'collectionName']) {
    for (const t of uniq.slice(0, field === 'designName' ? 5 : 2)) {
      const q = { page: 1, pageSize: 400, filter: `${field}.contains.${t.join(' ')}`, prefilter: 'status.eq.RN' };
      const j = await getJson(`${SITE}/api/ods/products?fields=${FIELDS}&q=${encodeURIComponent(JSON.stringify(q))}`);
      const items = ((j.results || []) as { item: SiteItem }[]).map((r) => r.item).filter((x) => x && x.productId && x.designName);
      const rest = ws.filter((w) => !t.includes(w));
      const byDesign = new Map<number, SiteItem[]>();
      items.forEach((x) => byDesign.set(x.designId, [...(byDesign.get(x.designId) || []), x]));
      const phrase = plain(t.join(' '));
      const rank = (x: SiteItem) => (plain(x.designName) === phrase ? 0 : plain(x.designName).startsWith(phrase) ? 1 : 2);
      designs = Array.from(byDesign.values())
        .map((list) => list.filter((x) => rest.every((w) => colourMatches(x.productName, w))).sort((a, b) => a.productName.localeCompare(b.productName, undefined, { numeric: true })))
        .filter((list) => list.length)
        .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].designName.localeCompare(b[0].designName))
        .slice(0, 4);
      if (designs.length) break outer;
    }
  }
  let room = 40; // colours in all, as the product search shows
  const out: WebDesign[] = [];
  for (const list of designs) {
    const pick = list.slice(0, room); room -= pick.length;
    if (!pick.length) break;
    const [pics, stock] = await Promise.all([photosOf(pick[0].designId), stockOf(pick.map((x) => ({ id: x.productId, name: String(x.productName || '').trim() })))]);
    const f = pick[0];
    out.push({ collection: f.collectionName, design: f.designName, designId: f.designId, width: f.selvedge_useable_width_cm ?? null, composition: f.total_composition ?? null,
      colours: stock.map((c) => ({ ...c, image: pics.get(String(c.id)) ? `https://cdn.twinbru.com/ods/assets/${pics.get(String(c.id))}/Thumbnail.jpg` : null })) });
  }
  return out;
}

/** The swatch photo of each colour of a design (the close-up the website shows), by product number. */
async function photosOf(designId: number): Promise<Map<string, string>> {
  const hit = cached<[string, string][]>('pics|' + designId);
  if (hit) return new Map(hit);
  const q = { page: 1, pageSize: 500, filter: `design.eq.${designId}/assetType.eq.CloseUp` };
  const j = await getJson(`${SITE}/api/ods/assets?fields=assetId,assetView,stockId&q=${encodeURIComponent(JSON.stringify(q))}`).catch(() => null);
  const m = new Map<string, string>();
  const rows = ((j?.results || []) as { item: { assetId?: string; assetView?: string; stockId?: string[] } }[]).map((r) => r.item);
  // the flat close-up first (as in our product list), then any other close-up
  rows.sort((a, b) => (a.assetView === 'CloseUp_BL_20_BL_20_CU' ? 0 : 1) - (b.assetView === 'CloseUp_BL_20_BL_20_CU' ? 0 : 1));
  rows.forEach((r) => { if (r.assetId && /^[0-9a-f-]{36}$/i.test(r.assetId)) (r.stockId || []).forEach((s) => { if (!m.has(String(s))) m.set(String(s), r.assetId!); }); });
  if (j) cache.set('pics|' + designId, { at: Date.now(), data: Array.from(m) });
  return m;
}

/** Stock of these colours, a few at a time, to be gentle with the website. */
async function stockOf(list: { id: number; name: string }[]): Promise<ColourStock[]> {
  const out: ColourStock[] = [];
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
  return out;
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
  const search = sp.get('search');
  if (search !== null) {
    if (words(search).join('').replace(/\d/g, '').length < 3) return Response.json({ designs: [] });
    try {
      const key = 'search|' + words(search).join(' ').toLowerCase();
      let designs = cached<WebDesign[]>(key);
      if (!designs) { designs = await searchSite(search); cache.set(key, { at: Date.now(), data: designs }); }
      return Response.json({ designs, checked: new Date().toISOString() });
    } catch (e: any) {
      return Response.json({ error: `Could not reach the Acacia website (${e?.message || 'error'}). Try again in a minute.` }, { status: 502 });
    }
  }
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
    return Response.json({ colours: await stockOf(list), checked: new Date().toISOString() });
  } catch (e: any) {
    return Response.json({ error: `Could not reach the Acacia website (${e?.message || 'error'}). Try again in a minute.` }, { status: 502 });
  }
}
