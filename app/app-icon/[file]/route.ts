import { render } from '@/lib/appIcon';
import { getBranding } from '@/lib/branding-server';

export const runtime = 'nodejs';
export const revalidate = 300;

/**
 * App icons made from the company logo (Settings → Appearance → Your brand):
 * the logo, centred on a plain square, in the sizes iPhone, Android and Windows ask for.
 * Without a logo, the built-in icons are used.
 */
const FILES: Record<string, { size: number; pad: number; fallback: string }> = {
  'icon-192.png': { size: 192, pad: 0.14, fallback: '/icons/icon-192.png' },
  'icon-512.png': { size: 512, pad: 0.14, fallback: '/icons/icon-512.png' },
  // Android crops "maskable" icons to a circle or squircle, so keep the logo inside the middle 60%
  'maskable-512.png': { size: 512, pad: 0.22, fallback: '/icons/icon-maskable-512.png' },
  'apple-touch-icon.png': { size: 180, pad: 0.14, fallback: '/icons/apple-touch-icon.png' },
  'favicon-32.png': { size: 32, pad: 0.04, fallback: '/icons/icon-192.png' },
  'tile-150.png': { size: 150, pad: 0.16, fallback: '/icons/icon-192.png' },
};

export async function GET(req: Request, { params }: { params: { file: string } }) {
  const f = FILES[params.file];
  if (!f) return new Response('Not found', { status: 404 });
  const b = await getBranding();
  if (!b.logo) return Response.redirect(new URL(f.fallback, req.url), 307);
  try {
    const png = await render(b.logo, f.size, f.pad);
    return new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch {
    return Response.redirect(new URL(f.fallback, req.url), 307);
  }
}

