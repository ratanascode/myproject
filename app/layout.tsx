import './globals.css';
import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/lib/store';
import { Toaster } from '@/components/Toast';
import { PwaSetup } from '@/components/PwaSetup';

export const metadata: Metadata = {
  title: 'Sales CRM',
  description: 'CRM & sales management',
  applicationName: 'Sales CRM',
  appleWebApp: { capable: true, title: 'Sales CRM', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f2f2f2' }, { media: '(prefers-color-scheme: dark)', color: '#090909' }] };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem('pref:theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}` }} />
      </head>
      <body><AppProvider>{children}<Toaster /><PwaSetup /></AppProvider></body>
    </html>
  );
}
