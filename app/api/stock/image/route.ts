export const runtime = 'nodejs';

/**
 * A fabric picture from the Acacia picture server, passed through the CRM so it can go into a stock card PNG
 * (that server does not let other websites copy its pictures into an image). Only its swatch pictures are served.
 * GET /api/stock/image?url=https://cdn.twinbru.com/ods/assets/<id>/Thumbnail.jpg
 */
const OK = /^https:\/\/cdn\.twinbru\.com\/ods\/assets\/[0-9a-f-]{36}\/(Thumbnail|Preview)\.jpg$/i;

export async function GET(req: Request) {
  const url = new URL(req.url).searchParams.get('url') || '';
  if (!OK.test(url)) return new Response('Not allowed', { status: 400 });
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (CRM stock card)' } }).catch(() => null);
  if (!r || !r.ok) return new Response('Picture not found', { status: 404 });
  return new Response(await r.arrayBuffer(), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800, immutable' } });
}
