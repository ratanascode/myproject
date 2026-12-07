'use client';
import React, { useEffect } from 'react';
import Icon from './Icon';
import { cls } from '@/lib/utils';

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4 no-print" onMouseDown={onClose}>
      <div className={cls('bg-white w-full rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] flex flex-col', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100">
          <h3 className="font-semibold text-lg">{title}</h3>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-stone-100" aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-stone-100 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-stone-600 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-stone-400 mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100';

export function Btn({ kind = 'primary', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'ghost' | 'danger' | 'dark' }) {
  const k = {
    primary: 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-sm hover:brightness-105',
    dark: 'bg-ink text-white hover:bg-black',
    ghost: 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50',
    danger: 'bg-red-50 text-red-700 hover:bg-red-100',
  }[kind];
  return <button {...p} className={cls('inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold text-sm transition disabled:opacity-50 disabled:pointer-events-none', k, className)} />;
}

export function Card({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return <div className={cls('bg-white rounded-3xl shadow-card border border-stone-100', className)}>{children}</div>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-2xl font-bold text-ink">{title}</h1>
        {sub && <p className="text-stone-500 text-sm mt-0.5">{sub}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="text-center text-stone-400 py-12">{children}</div>;
}

export function Pill({ tone = 'stone', children }: { tone?: 'stone' | 'green' | 'red' | 'amber' | 'blue' | 'orange'; children: React.ReactNode }) {
  const t = { stone: 'bg-stone-100 text-stone-600', green: 'bg-green-50 text-green-700', red: 'bg-red-50 text-red-700', amber: 'bg-amber-50 text-amber-700', blue: 'bg-sky-50 text-sky-700', orange: 'bg-orange-50 text-orange-700' }[tone];
  return <span className={cls('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', t)}>{children}</span>;
}

/** Menu item picture, or the category emoji on a soft colour when there is no photo. */
export function Thumb({ photo, emoji, color, className = 'w-12 h-12', rounded = 'rounded-2xl' }: { photo?: string; emoji?: string; color?: string; className?: string; rounded?: string }) {
  if (photo) return <img src={photo} alt="" className={cls(className, rounded, 'object-cover')} />;
  return <div className={cls(className, rounded, 'grid place-items-center', className.includes('w-full') ? 'text-5xl' : 'text-2xl')} style={{ background: (color || '#f97316') + '1a' }}>{emoji || '☕'}</div>;
}

/** Acacia leaf (a stem with paired leaflets) above a coffee cup. */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <div style={{ width: size, height: size }} className="rounded-xl bg-gradient-to-br from-orange-400 to-pink-500 grid place-items-center text-white shadow shrink-0">
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 13h12v2.5A4.5 4.5 0 0 1 12.5 20h-3A4.5 4.5 0 0 1 5 15.5V13zM17 14h1.2a2 2 0 0 1 0 4H16.6" />
        <path d="M11 11V2.5" />
        <path d="M11 4.5c-1.4-.2-2.3-.9-2.6-1.9M11 4.5c1.4-.2 2.3-.9 2.6-1.9M11 7c-1.6-.1-2.7-.9-3.1-2M11 7c1.6-.1 2.7-.9 3.1-2M11 9.5c-1.7 0-2.9-.8-3.4-2M11 9.5c1.7 0 2.9-.8 3.4-2" />
      </svg>
    </div>
  );
}

export function Logo({ light }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <div className="leading-none">
        <div className={cls('text-xl font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>Acacia</div>
        <div className={cls('text-[10px] font-bold tracking-[.18em] mt-0.5', light ? 'text-orange-300' : 'text-orange-600')}>CAMBODIA CAFE</div>
      </div>
    </div>
  );
}
