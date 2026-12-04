import type { MetadataRoute } from 'next';
import { getBranding } from '@/lib/branding-server';

export const revalidate = 300;

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const b = await getBranding();
  const v = b.logoV, lav = b.skin === 'lavender';
  return {
    id: '/',
    name: b.name,
    short_name: b.shortName,
    description: b.tagline || 'Customers, quotations, orders and sales',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: lav ? '#eeedf8' : '#f2f2f2',
    theme_color: lav ? '#eeedf8' : '#111111',
    icons: [
      { src: `/app-icon/icon-192.png?v=${v}`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `/app-icon/icon-512.png?v=${v}`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `/app-icon/maskable-512.png?v=${v}`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // right-click the app on the Windows taskbar (or press and hold on Android) for these
    shortcuts: [
      { name: 'New quotation', short_name: 'Quotation', url: '/quotations/new', icons: [{ src: `/app-icon/icon-192.png?v=${v}`, sizes: '192x192' }] },
      { name: 'Record payment', short_name: 'Payment', url: '/orders?filter=unpaid', icons: [{ src: `/app-icon/icon-192.png?v=${v}`, sizes: '192x192' }] },
      { name: 'Customers', url: '/customers', icons: [{ src: `/app-icon/icon-192.png?v=${v}`, sizes: '192x192' }] },
      { name: 'Orders', url: '/orders', icons: [{ src: `/app-icon/icon-192.png?v=${v}`, sizes: '192x192' }] },
    ],
  };
}
