'use client';
import { useApp } from '@/lib/store';
import { cls } from '@/lib/utils';

/** “© 2026 Company. All rights reserved.” Uses the legal name from Settings → Company and documents, else the company name. */
export function Copyright({ className }: { className?: string }) {
  const { settings } = useApp();
  const c = (settings.company || {}) as any;
  const name = String(c.legal_name || c.name || '').trim().replace(/\.+$/, '');
  return <footer className={cls('no-print text-[11px] text-muted', className)}>© {new Date().getFullYear()}{name ? ` ${name}` : ''}. All rights reserved.</footer>;
}
