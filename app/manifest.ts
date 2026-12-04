import type { MetadataRoute } from 'next';
import { getBranding } from '@/lib/branding-server';

export const revalidate = 300;

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const b = await getBranding();
  return {
    id: '/',
    name: b.name,
    short_name: b.shortName,
    description: b.tagline || 'Customers, quotations, orders and sales',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f2f2f2',
    theme_color: '#111111',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'New quotation', url: '/quotations/new' },
      { name: 'Orders', url: '/orders' },
      { name: 'Customers', url: '/customers' },
    ],
  };
}
