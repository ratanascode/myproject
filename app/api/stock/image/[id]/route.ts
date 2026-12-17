import sharp from 'sharp';

export const runtime = 'nodejs';

const CDN = 'https://cdn.twinbru.com/ods/assets';
const get = (id: string, file: string) =>
  fetch(`${CDN}/${id}/${file}`, { headers: { 'User-Agent': 'Mozilla/5.0 (CRM stock card)' } }).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);

/**
 * A fabric picture from the Acacia picture server, passed through the CRM so it can go into a stock card PNG
 * (that server does not let other websites copy its pictures into an image). Only its swatch pictures are served.
 * GET /api/stock/image/<picture id>.jpg            the small picture (600 px), for lists on screen
 * GET /api/stock/image/<picture id>.jpg?size=card  a sharp picture for the stock card: the large one (1600 px)
 *                                                   made 1280 px, as big as the card's largest photo when it is saved
 */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const id = String(params.id || '').replace(/\.jpg$/i, '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not allowed', { status: 400 });
  const card = new URL(req.url).searchParams.get('size') === 'card';
  let body: ArrayBuffer | Buffer | null = null;
  if (card) {
    const big = await get(id, 'Preview.jpg');
    if (big) body = await sharp(Buffer.from(big)).resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toBuffer().catch(() => null);
  }
  if (!body) body = await get(id, 'Thumbnail.jpg');
  if (!body) return new Response('Picture not found', { status: 404 });
  return new Response(body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800, s-maxage=2592000, immutable' } });
}
