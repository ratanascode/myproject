'use client';
import Link from 'next/link';
import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { cls } from '@/lib/utils';
import { useSlidingIndicator } from './motion';

export const Btn = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'ghost' | 'danger' }>(function Btn({ variant = 'default', className, ...p }, ref) {
  return (
    <button
      ref={ref}
      {...p}
      className={cls(
        'btn-fx inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 h-9 text-sm font-medium whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed',
        variant === 'primary' && 'bg-brand text-brandfg hover:opacity-90',
        variant === 'default' && 'border border-line bg-bg hover:bg-panel hover:border-muted/40',
        variant === 'ghost' && 'hover:bg-panel',
        variant === 'danger' && 'border border-bad/50 text-bad hover:bg-bad/10',
        className,
      )}
    />
  );
});

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} {...p} className={cls('field h-9 rounded-lg border border-line bg-bg px-3 text-sm w-full min-w-0 placeholder:text-muted/70', className)} />;
});

export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cls('field rounded-lg border border-line bg-bg px-3 py-2 text-sm w-full placeholder:text-muted/70', className)} />;
}

export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cls('field h-9 rounded-lg border border-line bg-bg pl-3 text-sm min-w-0 cursor-pointer', className)}>{children}</select>;
}

/** The same chevron every drop-down uses. */
export function Chevron({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={cls('shrink-0 text-muted', className)} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>;
}

/** A checkbox with a small muted label (turns full colour when ticked). */
export function Check({ checked, onChange, children, title, className, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; title?: string; className?: string; disabled?: boolean }) {
  return <label className={cls('check-label', className)} title={title}><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />{children}</label>;
}

export function Field({ label, children, className, group }: { label: React.ReactNode; children: React.ReactNode; className?: string; group?: boolean }) {
  // group: several controls (or a drop-down with its own ticks) under one heading, so no <label> around them
  if (group) return (
    <div role="group" aria-label={typeof label === 'string' ? label : undefined} className={cls('flex flex-col gap-1 text-xs text-muted', className)}>
      <span>{label}</span>
      <div className="text-fg">{children}</div>
    </div>
  );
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

export type Tone = 'gray' | 'ok' | 'warn' | 'bad' | 'info' | 'brand' | 'solid';

/** A soft status pill: tinted background, dark readable text. 'solid' is the old name for 'brand'. */
export function Badge({ tone = 'gray', children, pulse, dot, className, title }: { tone?: Tone; children: React.ReactNode; pulse?: boolean; dot?: boolean; className?: string; title?: string }) {
  const t = tone === 'solid' ? 'brand' : tone;
  return (
    <span title={title} className={cls('pill', `pill-${t}`, className)}>
      {pulse ? <span className="pulse-dot" aria-hidden="true" /> : dot ? <span className="pill-dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/** A record's status ("draft", "accepted"…) as a pill with a coloured dot and a capital first letter. */
export function StatusPill({ status, tone, label }: { status: string; tone?: Tone; label?: React.ReactNode }) {
  return <Badge tone={tone || 'gray'} dot>{label ?? (status ? status[0].toUpperCase() + status.slice(1).replace(/_/g, ' ') : '—')}</Badge>;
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
    <div className="backdrop-in fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/50 p-3 overflow-y-auto no-print" onMouseDown={onClose}>
      <div className={cls('modal-in surface w-full !shadow-2xl my-6', wide ? 'max-w-4xl' : 'max-w-lg')} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="font-medium">{title}</h3>
          <button onClick={onClose} className="h-8 w-8 -mr-1.5 grid place-items-center rounded-lg text-muted hover:text-fg hover:bg-panel text-lg leading-none transition-colors" aria-label="Close">×</button>
        </header>
        <div className="p-4 max-h-[75vh] overflow-y-auto">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

/** Dropdown with checkboxes. Empty selection = all. */
export function MultiSelect({ label, options, value, onChange, wide, bare, className }: { label: string; options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; wide?: boolean; bare?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const txt = value.length === 0 ? `${label}: All` : value.length === 1 ? `${label}: ${options.find((o) => o.value === value[0])?.label ?? value[0]}` : `${label}: ${value.length}`;
  return (
    <div className={cls('relative', wide && 'w-full', className)} ref={ref}>
      {bare
        // inside a filter bar: no border of its own, muted name + value
        ? <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={txt} className="h-full w-full pl-3 pr-2.5 flex items-center gap-1.5 bg-transparent outline-none text-[13px] max-w-[220px]">
            <span className="text-muted shrink-0">{label}</span><span className={cls('truncate', value.length ? 'text-fg font-medium' : 'text-fg/80')}>{txt.slice(label.length + 2)}</span><Chevron className="ml-0.5" />
          </button>
        : <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={cls('field h-9 rounded-lg border border-line bg-bg pl-3 pr-2.5 text-sm flex items-center gap-2 hover:bg-panel', wide ? 'w-full justify-between' : 'max-w-[240px]')}>
        <span className="truncate">{txt}</span><Chevron />
      </button>}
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

/** Plain text of children when it is only words and numbers (so a message can be split into a title and a line). */
function plainText(children: React.ReactNode): string | null {
  const parts = React.Children.toArray(children);
  return parts.length && parts.every((x) => typeof x === 'string' || typeof x === 'number') ? parts.join('') : null;
}

/**
 * An empty state: a soft icon, a short title, one line of help and (best) one primary button that fixes it.
 * A plain message like "No quotations yet. Create one and it will appear here." is split into title + line.
 */
export function Empty({ children, action, secondary, icon = 'list', title }: { children?: React.ReactNode; action?: React.ReactNode; secondary?: React.ReactNode; icon?: 'list' | 'search' | 'box' | 'lock'; title?: React.ReactNode }) {
  let head = title, body: React.ReactNode = children;
  const txt = !title ? plainText(children) : null;
  if (txt) {
    const m = txt.match(/^(.{3,70}?[.!?])\s+([\s\S]+)$/);
    if (m) { head = m[1].replace(/\.$/, ''); body = m[2]; } else if (txt.length <= 70) { head = txt.replace(/\.$/, ''); body = null; }
  }
  return (
    <div className="py-12 px-6 flex flex-col items-center text-center">
      <div className="mb-4 grid place-items-center h-16 w-16 rounded-xl bg-soft text-brand ring-1 ring-line/60"><EmptyArt kind={icon} /></div>
      {head && <h3 className="text-[15px] font-semibold text-fg">{head}</h3>}
      {body && <div className={cls('max-w-sm text-sm text-muted leading-relaxed', head && 'mt-1')}>{body}</div>}
      {(action || secondary) && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}{secondary}</div>}
    </div>
  );
}

function EmptyArt({ kind }: { kind: string }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 72 56" className="w-10 h-8" aria-hidden="true">
      {kind === 'search' ? (<><circle cx="30" cy="26" r="13" {...common} /><path d="M40 36l11 11" {...common} /><path d="M24 26h12" {...common} /></>)
        : kind === 'box' ? (<><path d="M12 20l24-10 24 10-24 10z" {...common} /><path d="M12 20v20l24 10 24-10V20M36 30v20" {...common} /></>)
        : kind === 'lock' ? (<><rect x="22" y="24" width="28" height="22" rx="3" {...common} /><path d="M28 24v-6a8 8 0 0116 0v6" {...common} /><path d="M36 33v5" {...common} /></>)
        : (<><rect x="10" y="8" width="42" height="36" rx="4" {...common} /><path d="M18 19h26M18 26h20M18 33h14" {...common} /><circle cx="55" cy="40" r="9" fill="rgb(var(--soft))" stroke="currentColor" strokeWidth={1.75} /><path d="M55 36v8M51 40h8" {...common} /></>)}
    </svg>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cls('skeleton', className)} style={style} aria-hidden="true" />;
}

/** Fixed, varied widths so placeholders look like real rows (no jumping between renders). */
const w = (seed: number, min: number, span: number) => `${min + ((seed * 37) % span)}%`;

/** Loading placeholder shaped like a table: a header and rows of cells, the first with an avatar dot. */
export function TableSkeleton({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  const n = Math.max(2, Math.min(cols, 7));
  const tpl = { gridTemplateColumns: `minmax(0,2fr) repeat(${n - 1}, minmax(0,1fr))` };
  return (
    <div className="px-4 py-3" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div className="grid gap-4 pb-3 border-b border-line/70" style={tpl}>
        {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-2.5" style={{ width: i ? '50%' : '30%', marginLeft: i === n - 1 ? 'auto' : undefined }} />)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-4 py-3 items-center border-b border-line/40 last:border-0" style={tpl}>
          {Array.from({ length: n }, (_, i) => i === 0
            ? <div key={i} className="flex items-center gap-2.5 min-w-0"><Skeleton className="h-7 w-7 !rounded-full shrink-0" /><Skeleton className="h-3" style={{ width: w(r + 1, 45, 40) }} /></div>
            : <Skeleton key={i} className="h-3" style={{ width: w(r * 3 + i, 35, 50), marginLeft: i === n - 1 ? 'auto' : undefined }} />)}
        </div>
      ))}
    </div>
  );
}

/** Loading placeholder shaped like the phone list cards. */
export function CardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-2" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="surface p-3.5 space-y-2.5">
          <Skeleton className="h-3.5" style={{ width: w(i + 2, 40, 35) }} />
          <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 gap-y-2">
            <Skeleton className="h-2.5" /><Skeleton className="h-2.5" style={{ width: w(i + 5, 30, 40) }} />
            <Skeleton className="h-2.5" /><Skeleton className="h-2.5" style={{ width: w(i + 7, 20, 30) }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A few lines of text still loading (small panels, previews). */
export function LinesSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cls('space-y-2.5', className)} role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className="h-3" style={{ width: i === 0 ? '55%' : w(i + 3, 60, 35) }} />)}
    </div>
  );
}

/** An A4 page still loading (shared quotations): letterhead, a table, totals. */
export function PaperSkeleton() {
  return (
    <div className="paper-skel bg-white shadow-lg rounded-sm w-[min(92vw,620px)] max-w-full aspect-[210/297] p-[6%] flex flex-col gap-5" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div className="flex justify-between"><div className="space-y-2 w-1/2"><Skeleton className="h-5 w-4/5" /><Skeleton className="h-2.5 w-3/5" /><Skeleton className="h-2.5 w-2/5" /></div><Skeleton className="h-7 w-24" /></div>
      <Skeleton className="h-8 w-full !rounded-none" />
      <div className="space-y-3">{Array.from({ length: 7 }, (_, i) => <div key={i} className="flex gap-4"><Skeleton className="h-2.5 flex-[3]" style={{ maxWidth: w(i + 1, 40, 30) }} /><Skeleton className="h-2.5 flex-1" /><Skeleton className="h-2.5 flex-1" /></div>)}</div>
      <div className="ml-auto w-2/5 space-y-2"><Skeleton className="h-2.5" /><Skeleton className="h-2.5" /><Skeleton className="h-4" /></div>
    </div>
  );
}

/** Placeholder page while data loads: title, optional number tiles, then a table. */
export function PageSkeleton({ rows = 6, kpis = false }: { rows?: number; kpis?: boolean }) {
  return (
    <div className="space-y-4" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div className="flex items-end justify-between gap-3 mb-1">
        <div className="space-y-2"><Skeleton className="h-5 w-40" /><Skeleton className="h-3 w-56" /></div>
        <Skeleton className="h-8 w-28 !rounded-lg" />
      </div>
      {kpis && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="surface p-4 space-y-2.5"><Skeleton className="h-2.5 w-1/2" /><Skeleton className="h-6" style={{ width: w(i + 1, 55, 30) }} /><Skeleton className="h-2.5 w-1/3" /></div>)}</div>}
      <div className="surface hidden md:block"><TableSkeleton rows={rows} cols={5} /></div>
      <div className="md:hidden"><CardSkeleton count={Math.min(rows, 5)} /></div>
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

/**
 * A <select> that builds its full option list only when it is about to open (focus or press).
 * Until then it holds just the chosen option, so long tables with a drop-down per row stay light.
 */
export function LazySelect({ current, options, ...p }: { current: React.ReactNode; options: () => React.ReactNode } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const [open, setOpen] = useState(false);
  const wake = () => { if (!open) flushSync(() => setOpen(true)); };
  return <select {...p} onFocus={(e) => { wake(); p.onFocus?.(e); }} onPointerDown={(e) => { wake(); p.onPointerDown?.(e); }}>{open ? options() : current}</select>;
}

/** A small segmented control (radio buttons) with a sliding highlight. */
export function Segmented<V extends string>({ label, value, onChange, options, size = 'md' }: { label: string; value: V; onChange: (v: V) => void; options: readonly (readonly [V, React.ReactNode])[]; size?: 'sm' | 'md' }) {
  const box = useRef<HTMLDivElement>(null), ind = useRef<HTMLSpanElement>(null);
  useSlidingIndicator(box, ind, value);
  return (
    <div ref={box} role="radiogroup" aria-label={label} className="relative inline-flex rounded-lg border border-line bg-bg overflow-hidden">
      <span ref={ind} aria-hidden="true" className="seg-indicator bg-brand" />
      {options.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}
        className={cls('btn-fx relative z-[1] px-3 text-sm whitespace-nowrap', size === 'sm' ? 'h-[32px] text-[13px]' : 'h-9', value === k ? 'text-brandfg font-medium' : 'text-muted hover:text-fg hover:bg-panel')}>{l}</button>)}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: React.ReactNode }[]; value: string; onChange: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), ind = useRef<HTMLSpanElement>(null);
  useSlidingIndicator(box, ind, value);
  return (
    <div ref={box} role="tablist" className="no-print relative mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-line/70 bg-bg p-1 shadow-sm">
      <span ref={ind} aria-hidden="true" className="seg-indicator rounded-lg bg-brand shadow-sm" />
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cls('btn-fx relative z-[1] px-3 h-8 rounded-lg text-sm whitespace-nowrap', value === t.id ? 'text-brandfg font-medium' : 'text-muted hover:text-fg hover:bg-panel')}>{t.label}</button>
      ))}
    </div>
  );
}

/** "Not found" page with a way back, e.g. a deleted quotation or an old link. */
export function NotFound({ title, children, href, back }: { title: string; children?: React.ReactNode; href: string; back: string }) {
  return <Empty icon="search" title={title} action={<Link href={href}><Btn variant="primary">← {back}</Btn></Link>}>{children ?? 'It may have been deleted, or the link is out of date.'}</Empty>;
}

export function Denied() {
  return <Empty icon="lock" title="You don’t have access to this page" action={<Link href="/"><Btn variant="primary">Go to Dashboard</Btn></Link>}>Ask the Admin to give your role access.</Empty>;
}
