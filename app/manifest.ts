import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Sales CRM',
    short_name: 'Sales CRM',
    description: 'Customers, quotations, orders and sales',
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
