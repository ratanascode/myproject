'use client';
import Link from 'next/link';
import React, { useEffect, useRef, useState } from 'react';
import { cls } from '@/lib/utils';

export const Btn = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'ghost' | 'danger' }>(function Btn({ variant = 'default', className, ...p }, ref) {
  return (
    <button
      ref={ref}
      {...p}
      className={cls(
        'btn-fx inline-flex items-center justify-center gap-1.5 rounded-lg px-3 h-8 text-sm whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed',
        variant === 'primary' && 'bg-brand text-brandfg hover:opacity-90',
        variant === 'default' && 'border border-line bg-bg hover:bg-panel',
        variant === 'ghost' && 'hover:bg-panel',
        variant === 'danger' && 'border border-bad/50 text-bad hover:bg-bad/10',
        className,
      )}
    />
  );
});

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} {...p} className={cls('h-8 rounded-lg border border-line bg-bg px-2.5 text-sm outline-none focus:border-fg w-full min-w-0', className)} />;
});

export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cls('rounded-lg border border-line bg-bg px-2.5 py-1.5 text-sm outline-none focus:border-fg w-full', className)} />;
}

export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cls('h-8 rounded-lg border border-line bg-bg px-2 text-sm outline-none focus:border-fg min-w-0', className)}>{children}</select>;
}

export function Field({ label, children, className }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cls('flex flex-col gap-1 text-xs text-muted', className)}>
      <span>{label}</span>
      <span className="text-fg">{children}</span>
    </label>
  );
}

export function Card({ title, actions, children, className, bodyClass }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cls('surface', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-line/70 px-5 py-3">
          <h3 className="text-sm font-medium truncate">{title}</h3>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={cls('p-5', bodyClass)}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

/** Breadcrumb path, e.g. Customers › Sokha Mini Mart */
export function Crumbs({ items }: { items: { label: React.ReactNode; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="no-print mb-2 text-xs text-muted">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1 min-w-0">
            {i > 0 && <span aria-hidden="true">›</span>}
            {it.href ? <Link href={it.href} className="hover:text-fg hover:underline truncate">{it.label}</Link>
              : <span className="text-fg truncate" aria-current="page">{it.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Badge({ tone = 'gray', children, pulse }: { tone?: 'gray' | 'ok' | 'warn' | 'bad' | 'solid'; children: React.ReactNode; pulse?: boolean }) {
  return (
    <span className={cls('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium border whitespace-nowrap',
      tone === 'gray' && 'border-line text-muted',
      tone === 'ok' && 'border-ok/40 text-ok bg-ok/10',
      tone === 'warn' && 'border-warn/40 text-warn bg-warn/10',
      tone === 'bad' && 'border-bad/40 text-bad bg-bad/10',
      tone === 'solid' && 'border-fg bg-fg text-bg', pulse && 'gap-1.5')}>{pulse && <span className="pulse-dot" aria-hidden="true" />}{children}</span>
  );
}

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="backdrop-in fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/40 backdrop-blur-[2px] p-3 overflow-y-auto no-print" onMouseDown={onClose}>
      <div className={cls('modal-in w-full rounded-2xl border border-line bg-bg shadow-2xl my-6', wide ? 'max-w-4xl' : 'max-w-lg')} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="font-medium">{title}</h3>
          <button onClick={onClose} className="text-muted hover:text-fg text-lg leading-none" aria-label="Close">×</button>
        </header>
        <div className="p-4 max-h-[75vh] overflow-y-auto">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

/** Dropdown with checkboxes. Empty selection = all. */
export function MultiSelect({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const txt = value.length === 0 ? `${label}: All` : value.length === 1 ? `${label}: ${options.find((o) => o.value === value[0])?.label ?? value[0]}` : `${label}: ${value.length}`;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="h-8 rounded-lg border border-line bg-bg px-2.5 text-sm flex items-center gap-1 max-w-[220px] hover:bg-panel">
        <span className="truncate">{txt}</span><span className="text-muted text-xs">▾</span>
      </button>
      {open && (
        <div className="modal-in absolute z-40 mt-1 w-64 max-h-72 overflow-auto rounded-xl border border-line bg-bg shadow-xl p-1">
          <div className="flex justify-between px-2 py-1 text-xs">
            <button className="underline" onClick={() => onChange([])}>All</button>
            <button className="underline" onClick={() => onChange(options.map((o) => o.value))}>Select all</button>
          </div>
          {options.map((o) => (
            <label key={o.value} className="flex items-center gap-2 px-2 py-1 text-sm hover:bg-panel rounded cursor-pointer">
              <input type="checkbox" checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((x) => x !== o.value))} />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function Empty({ children, action, icon = 'list' }: { children: React.ReactNode; action?: React.ReactNode; icon?: 'list' | 'search' | 'box' | 'lock' }) {
  return (
    <div className="py-12 px-4 flex flex-col items-center gap-3 text-center text-sm text-muted">
      <EmptyArt kind={icon} />
      <div className="max-w-sm">{children}</div>
      {action}
    </div>
  );
}

function EmptyArt({ kind }: { kind: string }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 72 56" className="w-20 h-16 opacity-70" aria-hidden="true">
      {kind === 'search' ? (<><circle cx="30" cy="26" r="13" {...common} /><path d="M40 36l11 11" {...common} /><path d="M24 26h12" {...common} /></>)
        : kind === 'box' ? (<><path d="M12 20l24-10 24 10-24 10z" {...common} /><path d="M12 20v20l24 10 24-10V20M36 30v20" {...common} /></>)
        : kind === 'lock' ? (<><rect x="22" y="24" width="28" height="22" rx="3" {...common} /><path d="M28 24v-6a8 8 0 0116 0v6" {...common} /><path d="M36 33v5" {...common} /></>)
        : (<><rect x="10" y="8" width="42" height="36" rx="4" {...common} /><path d="M18 19h26M18 26h20M18 33h14" {...common} /><circle cx="55" cy="40" r="9" fill="rgb(var(--bg))" stroke="currentColor" strokeWidth={1.5} /><path d="M55 36v8M51 40h8" {...common} /></>)}
    </svg>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cls('skeleton', className)} style={style} aria-hidden="true" />;
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return <div className="p-5 space-y-3" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-3.5" style={{ width: `${96 - (i % 4) * 9}%` }} />)}</div>;
}

/** Placeholder page while data loads. */
export function PageSkeleton({ rows = 6, kpis = false }: { rows?: number; kpis?: boolean }) {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      {kpis && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="surface p-4 space-y-2"><Skeleton className="h-3 w-1/2" /><Skeleton className="h-6 w-3/4" /><Skeleton className="h-3 w-1/3" /></div>)}</div>}
      <div className="surface p-5 space-y-3">
        <Skeleton className="h-4 w-40" />
        {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-3" style={{ width: `${92 - (i % 3) * 14}%` }} />)}
      </div>
    </div>
  );
}

/** Growth from `prev` to `cur`: arrow + %, "New" when there was nothing before, "—" when both are zero. */
export function Growth({ cur, prev }: { cur: number; prev: number }) {
  if (!prev && !cur) return <span className="text-muted">—</span>;
  if (!prev) return <span className="text-ok text-xs font-medium">New</span>;
  const g = ((cur - prev) / Math.abs(prev)) * 100;
  if (Math.abs(g) < 0.05) return <span className="text-muted">0.0%</span>;
  return <span className={g > 0 ? 'text-ok' : 'text-bad'}>{g > 0 ? '▲' : '▼'} {g > 0 ? '+' : ''}{g.toFixed(1)}%</span>;
}

export function Arrow({ v }: { v: number | null }) {
  if (v === null || !isFinite(v) || v === 0) return <span className="text-muted">–</span>;
  return v > 0 ? <span className="text-ok">▲</span> : <span className="text-bad">▼</span>;
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: React.ReactNode }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div role="tablist" className="no-print mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-line/70 bg-bg/85 backdrop-blur p-1 shadow-sm">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cls('btn-fx px-3 h-8 rounded-lg text-sm whitespace-nowrap', value === t.id ? 'bg-brand text-brandfg font-medium shadow-sm' : 'text-muted hover:text-fg hover:bg-panel')}>{t.label}</button>
      ))}
    </div>
  );
}

export function Denied() {
  return <Empty icon="lock">You don’t have permission to view this page. Ask the Admin for access.</Empty>;
}
