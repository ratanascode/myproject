/**
 * Reading a location from a Google Maps link (or typed coordinates). Used by the customer form (in the
 * browser) and by /api/maplink (on the server, for short share links that must be followed first).
 *
 * The most exact point wins: a place link carries the shop's own pin as "!3d<lat>!4d<lng>", while the
 * "@lat,lng" in the same link is only where the map was centred (often a block or more away).
 */
export type Pin = { lat: number; lng: number; how: string };

const ok = (lat: number, lng: number) => isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
const pin = (lat: number | string, lng: number | string, how: string): Pin | null => (ok(+lat, +lng) ? { lat: +(+lat).toFixed(6), lng: +(+lng).toFixed(6), how } : null);
const N = '(-?\\d{1,3}(?:\\.\\d+)?)';

/** Short share links ("maps.app.goo.gl/…", "goo.gl/maps/…") hold no coordinates: they must be followed. */
export const isShortMapLink = (s: string) => /\b(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\//i.test(s);
/** Any Google Maps link (long or short). */
export const isGoogleMapLink = (s: string) => isShortMapLink(s) || /\bgoogle\.[a-z.]+\/maps|maps\.google\.[a-z.]+/i.test(s);
/** Google's own addresses (any country site), the only ones the link reader opens. */
export const GOOGLE_HOST = /^(?:(?:maps|preview)\.app\.goo\.gl|goo\.gl|g\.co|(?:www\.|maps\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2}))$/i;

/** Degrees, minutes, seconds: 11°33'48.6"N 104°55'01.2"E */
function dms(s: string): Pin | null {
  const m = s.match(/(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([NS])[\s,]+(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([EW])/i);
  if (!m) return null;
  const v = (d: string, mi: string, se: string, h: string) => (+d + +mi / 60 + +se / 3600) * (/[SW]/i.test(h) ? -1 : 1);
  return pin(v(m[1], m[2], m[3], m[4]), v(m[5], m[6], m[7], m[8]), 'coordinates');
}

/** The best point in a link or text, or null. */
export function pinFromText(raw: string): Pin | null {
  const s = (() => { try { return decodeURIComponent(raw); } catch { return raw; } })().replace(/\s+/g, ' ').trim();
  if (!s) return null;
  // 1. the place's own pin (the last one, for a link with several places)
  const places = [...s.matchAll(new RegExp(`!3d${N}!4d${N}`, 'g'))];
  if (places.length) { const p = places[places.length - 1]; const r = pin(p[1], p[2], 'shop pin'); if (r) return r; }
  // 1b. a directions link: the destination is the last "!1d<lng>!2d<lat>" point
  const way = [...s.matchAll(new RegExp(`!1d${N}!2d${N}`, 'g'))];
  if (way.length && /\/dir\//.test(s)) { const p = way[way.length - 1]; const r = pin(p[2], p[1], 'link'); if (r) return r; }
  // 2. a search or directions link with coordinates: ?q=, query=, destination=, daddr=, ll=, center=
  const q = s.match(new RegExp(`[?&](?:q|query|destination|daddr|ll|sll|center)=(?:loc:)?${N}\\s*,\\s*${N}`, 'i'));
  if (q) { const r = pin(q[1], q[2], 'link'); if (r) return r; }
  // 3. /place/11.55,104.92 or /search/11.55,+104.92
  const pl = s.match(new RegExp(`/(?:place|search|dir/[^/]*)/${N}\\s*,\\s*\\+?${N}`, 'i'));
  if (pl) { const r = pin(pl[1], pl[2], 'link'); if (r) return r; }
  // 4. the map centre "@11.55,104.92,17z" (close, but not the exact pin)
  const at = s.match(new RegExp(`@${N},${N}`));
  if (at) { const r = pin(at[1], at[2], 'map centre'); if (r) return r; }
  // 5. typed coordinates "11.5563, 104.9301" or degrees/minutes/seconds
  const plain = s.match(new RegExp(`^${N}\\s*[, ]\\s*${N}$`)) || s.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/);
  if (plain) { const r = pin(plain[1], plain[2], 'coordinates'); if (r) return r; }
  return dms(s);
}

/**
 * A Google Maps page (when its link has no coordinates): only an exact place pin counts. The page's map
 * centre is NOT used: for a search it is a default view (often in the USA), not the shop.
 */
export function pinFromGooglePage(html: string): Pin | null {
  const h = html.slice(0, 3_000_000);
  const a = [...h.matchAll(new RegExp(`!3d${N}!4d${N}`, 'g'))];
  if (a.length) { const r = pin(a[0][1], a[0][2], 'shop pin'); if (r) return r; }
  const mk = h.match(new RegExp(`markers=${N}(?:%2C|,)${N}`));
  if (mk) { const r = pin(mk[1], mk[2], 'shop pin'); if (r) return r; }
  return null;
}

/** The text a "?q=" link searches for (a name or address), when it has no coordinates. */
export function queryFromLink(s: string): string | null {
  try {
    const u = new URL(s);
    const q = u.searchParams.get('q') || u.searchParams.get('query');
    if (q && !pinFromText(q)) return q;
    // a place link without coordinates still names the place: /maps/place/<name or address>/data=…
    const m = u.pathname.match(/\/maps\/place\/([^/]+)/);
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null;
  } catch { return null; }
}

/** Google Maps links for a saved pin: open the place, or get directions there (opens the Google Maps app on a phone). */
export const googleMapsUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const googleDirectionsUrl = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
/** Google's own map of one place, to show inside a page (no key needed). */
export const googleEmbedUrl = (lat: number, lng: number, zoom = 17) => `https://maps.google.com/maps?q=${lat},${lng}&z=${zoom}&hl=en&output=embed`;
