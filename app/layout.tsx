import './globals.css';
import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/lib/store';
import { Toaster } from '@/components/Toast';

export const metadata: Metadata = { title: 'Sales CRM', description: 'CRM & sales management' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem('pref:theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}` }} />
      </head>
      <body><AppProvider>{children}<Toaster /></AppProvider></body>
    </html>
  );
}
