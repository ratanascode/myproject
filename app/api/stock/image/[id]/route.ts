export const runtime = 'nodejs';

/**
 * A fabric picture from the Acacia picture server, passed through the CRM so it can go into a stock card PNG
 * (that server does not let other websites copy its pictures into an image). Only its swatch pictures are served.
 * GET /api/stock/image/<picture id>  (the id from a link like https://cdn.twinbru.com/ods/assets/<id>/Thumbnail.jpg)
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const id = String(params.id || '').replace(/\.jpg$/i, '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not allowed', { status: 400 });
  const r = await fetch(`https://cdn.twinbru.com/ods/assets/${id}/Thumbnail.jpg`, { headers: { 'User-Agent': 'Mozilla/5.0 (CRM stock card)' } }).catch(() => null);
  if (!r || !r.ok) return new Response('Picture not found', { status: 404 });
  return new Response(await r.arrayBuffer(), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800, immutable' } });
}
