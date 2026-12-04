import './globals.css';
import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/lib/store';
import { Toaster } from '@/components/Toast';
import { PwaSetup } from '@/components/PwaSetup';
import { AutoTranslate } from '@/components/AutoTranslate';
import { getBranding } from '@/lib/branding-server';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const b = await getBranding();
  return {
    title: b.name,
    description: b.tagline || 'CRM & sales management',
    applicationName: b.shortName,
    appleWebApp: { capable: true, title: b.shortName, statusBarStyle: 'default' },
    icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f2f2f2' }, { media: '(prefers-color-scheme: dark)', color: '#090909' }] };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem('pref:theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark');var k=localStorage.getItem('pref:skin')||localStorage.getItem('crm:skin-default');if(k)document.documentElement.dataset.skin=k}catch(e){}` }} />
      </head>
      <body><AppProvider>{children}<Toaster /><PwaSetup /><AutoTranslate /></AppProvider></body>
    </html>
  );
}
