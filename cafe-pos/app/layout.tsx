import './globals.css';
import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/lib/store';

export const metadata: Metadata = { title: 'Acacia Cambodia Cafe', description: 'Coffee and a fabric library at the Acacia Cambodia showroom', manifest: '/manifest.webmanifest' };
export const viewport: Viewport = { themeColor: '#2e1828', width: 'device-width', initialScale: 1, maximumScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased"><AppProvider>{children}</AppProvider></body>
    </html>
  );
}
