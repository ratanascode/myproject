import './globals.css';
import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/lib/store';
import { Toaster } from '@/components/Toast';
import { PwaSetup } from '@/components/PwaSetup';
import { AutoTranslate } from '@/components/AutoTranslate';
import { TextZoom } from '@/components/TextZoom';
import { getBranding } from '@/lib/branding-server';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const b = await getBranding();
  return {
    title: b.name,
    description: b.tagline || 'CRM & sales management',
    applicationName: b.shortName,
    appleWebApp: { capable: true, title: b.shortName, statusBarStyle: 'default' },
    icons: {
      icon: [{ url: `/app-icon/favicon-32.png?v=${b.logoV}`, sizes: '32x32', type: 'image/png' }, { url: `/app-icon/icon-192.png?v=${b.logoV}`, sizes: '192x192', type: 'image/png' }],
      apple: [{ url: `/app-icon/apple-touch-icon.png?v=${b.logoV}`, sizes: '180x180', type: 'image/png' }],
    },
    // older Windows "pin to Start" tiles
    other: { 'msapplication-TileImage': `/app-icon/tile-150.png?v=${b.logoV}`, 'msapplication-TileColor': '#ffffff' },
  };
}
// an app, not a web page: the page never zooms (pinch changes the text size instead, see TextZoom)
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f2f2f2' }, { media: '(prefers-color-scheme: dark)', color: '#090909' }] };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem('pref:theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark');var k=localStorage.getItem('pref:skin')||localStorage.getItem('crm:skin-default')||'lavender';document.documentElement.dataset.skin=k;var z=parseFloat(localStorage.getItem('pref:textScale')||'1');if(z>=0.9&&z<=1.3&&z!==1)document.documentElement.style.fontSize=(z*100)+'%'}catch(e){}` }} />
      </head>
      <body><AppProvider>{children}<Toaster /><PwaSetup /><AutoTranslate /><TextZoom /></AppProvider></body>
    </html>
  );
}
