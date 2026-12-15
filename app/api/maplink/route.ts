import { NextResponse } from 'next/server';
import { GOOGLE_HOST, pinFromGooglePage, pinFromText, queryFromLink } from '@/lib/mapLink';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 15;

/**
 * Reads the location of a Google Maps share link. Short links (maps.app.goo.gl/…) carry no coordinates,
 * so they are followed to the full Google Maps link; if that has none either, the Google Maps page is read
 * once for its pin. Only Google Maps addresses are ever opened.
 * GET /api/maplink?u=https://maps.app.goo.gl/AbCd → { lat, lng, how, url } or { error, query? }
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'; // a computer browser: Google sends it straight to the full link (no app preview page)

export async function GET(req: Request) {
  const raw = (new URL(req.url).searchParams.get('u') || '').trim().slice(0, 2000);
  let url: URL;
  try { url = new URL(raw); } catch { return NextResponse.json({ error: 'That is not a link.' }, { status: 400 }); }
  const direct = pinFromText(url.toString());
  if (direct) return NextResponse.json({ ...direct, url: url.toString() });
  try {
    for (let hop = 0; hop < 6; hop++) {
      if (url.protocol !== 'https:' || !GOOGLE_HOST.test(url.hostname)) return NextResponse.json({ error: 'Only Google Maps links can be read.' }, { status: 400 });
      const r = await fetch(url, { redirect: 'manual', cache: 'no-store', headers: { 'User-Agent': UA, 'Accept-Language': 'en', Accept: 'text/html' }, signal: AbortSignal.timeout(8000) });
      const loc = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && loc) {
        url = new URL(loc, url);
        const p = pinFromText(url.toString());
        if (p) return NextResponse.json({ ...p, url: url.toString() });
        // a link that only names the place: Google's page would not give its pin either, so answer at once
        const q = queryFromLink(url.toString());
        if (q && GOOGLE_HOST.test(url.hostname) && /google\./.test(url.hostname)) return NextResponse.json({ error: 'This link has no exact location.', query: q, url: url.toString() });
        continue;
      }
      if (!r.ok) break;
      const p = pinFromGooglePage(await r.text());
      if (p) return NextResponse.json({ ...p, url: url.toString() });
      break;
    }
  } catch {
    return NextResponse.json({ error: 'Google Maps did not answer. Try again, or paste the full link.', query: queryFromLink(url.toString()) }, { status: 502 });
  }
  return NextResponse.json({ error: 'No location found in that link.', query: queryFromLink(url.toString()) });
}
