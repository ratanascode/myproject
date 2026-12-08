'use client';
import { useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { cls } from '@/lib/utils';
import { Btn, CardSkeleton, Input, Modal, TableSkeleton } from './ui';
import { goWithTransition } from '@/lib/viewTransition';
import { useMedia } from '@/lib/useVirtual';
import { toast } from './Toast';

export interface Column<T> {
  key: string;
  label: React.ReactNode;
  render: (r: T) => React.ReactNode;
  /** value used for sorting; leave out to make the column unsortable */
  sort?: (r: T) => string | number;
  num?: boolean;
  /** shown on the phone card under the title (default true for all but the first column) */
  card?: boolean;
  className?: string;
  /** click the cell to change it in place (tables only) */
  edit?: { value: (r: T) => string; save: (r: T, v: string) => Promise<unknown> | void; options?: { value: string; label: string }[]; placeholder?: string; type?: string };
}

/**
 * The app's standard list: sortable columns, click a row to open it, tick rows for bulk actions,
 * loads more rows as you scroll, and turns into tidy cards on phones.
 */
export function DataList<T>({ rows, columns, rowKey, href, onRowClick, loading, empty, bulk, initialSort, pageSize = 50, rowClass, cardFooter }: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; href?: (r: T) => string; onRowClick?: (r: T) => void;
  loading?: boolean; empty?: React.ReactNode;
  /** bulk actions for ticked rows; leave out to hide the tick boxes */
  bulk?: (selected: T[], clear: () => void) => React.ReactNode;
  initialSort?: { key: string; dir: 1 | -1 };
  pageSize?: number;
  rowClass?: (r: T) => string | false | undefined;
  cardFooter?: (r: T) => React.ReactNode;
}) {
  const router = useRouter();
  const [sort, setSort] = useState(initialSort || null);
  const [limit, setLimit] = useState(pageSize);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const more = useRef<HTMLDivElement>(null);
  const isDesk = useMedia('(min-width: 768px)');   // draw only the layout in use (table or cards), not both

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const f = col.sort;
    return [...rows].sort((a, b) => { const x = f(a), y = f(b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; });
  }, [rows, sort, columns]);
  const shown = sorted.slice(0, limit);

  useEffect(() => { setLimit(pageSize); }, [rows.length, pageSize]);
  useEffect(() => { // keep selection to rows that still exist
    setSel((s) => { const ids = new Set(rows.map(rowKey)); const n = new Set(Array.from(s).filter((x) => ids.has(x))); return n.size === s.size ? s : n; });
  }, [rows, rowKey]);
  useEffect(() => { // load more as you scroll
    const el = more.current; if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((l) => l + pageSize); }, { rootMargin: '400px' });
    io.observe(el); return () => io.disconnect();
  }, [shown.length, sorted.length, pageSize]);

  const open = (r: T, e?: React.MouseEvent) => {
    if (e && (e.target as HTMLElement).closest('a,button,input,select,label,textarea,[data-edit]')) return;
    if (e && href && (e.ctrlKey || e.metaKey)) { window.open(href(r), '_blank'); return; }
    if (onRowClick) onRowClick(r); else if (href) goWithTransition(router, href(r), e?.currentTarget as HTMLElement | undefined);
  };
  const clickable = !!(href || onRowClick);
  /** Enter or Space on a focused row / card opens it, like a click. */
  const key = (r: T) => (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); open(r);
  };
  const focusable = (r: T) => clickable ? { tabIndex: 0, onKeyDown: key(r) } : {};
  const selected = sorted.filter((r) => sel.has(rowKey(r)));
  const toggle = (id: string, on: boolean) => setSel((s) => { const n = new Set(s); on ? n.add(id) : n.delete(id); return n; });
  const allOn = shown.length > 0 && shown.every((r) => sel.has(rowKey(r)));

  return (
    <div className="space-y-3">
      {bulk && selected.length > 0 && (
        <div className="surface px-4 py-2.5 flex flex-wrap items-center gap-2 text-sm sticky top-14 md:top-2 z-20">
          <span><b>{selected.length}</b> selected</span>
          {selected.length < sorted.length && allOn && <button type="button" className="underline text-brand" onClick={() => setSel(new Set(sorted.map(rowKey)))}>Select all {sorted.length.toLocaleString()}</button>}
          {bulk(selected, () => setSel(new Set()))}
          <Btn variant="ghost" onClick={() => setSel(new Set())}>Clear</Btn>
        </div>
      )}
      {/* table: tablets and computers */}
      {isDesk && <div className="hidden md:block overflow-x-auto surface">
        <table className="tbl">
          <thead><tr>
            {bulk && <th className="w-8"><input type="checkbox" aria-label="Select all shown" checked={allOn} onChange={(e) => setSel(e.target.checked ? new Set(shown.map(rowKey)) : new Set())} /></th>}
            {columns.map((c) => (
              <th key={c.key} className={cls(c.num && 'num', c.sort && 'cursor-pointer select-none hover:text-fg', c.className)}
                aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                onClick={() => c.sort && setSort(sort?.key === c.key ? { key: c.key, dir: (-sort.dir) as 1 | -1 } : { key: c.key, dir: 1 })}>
                {c.label}{sort?.key === c.key && <span aria-hidden="true"> {sort.dir === 1 ? '↑' : '↓'}</span>}
              </th>
            ))}
          </tr></thead>
          <tbody>{shown.map((r) => {
            const id = rowKey(r);
            return (
              <tr key={id} onClick={(e) => open(r, e)} {...focusable(r)} className={cls(clickable && 'cursor-pointer', sel.has(id) && 'is-selected', rowClass?.(r))}>
                {bulk && <td><input type="checkbox" aria-label="Select row" checked={sel.has(id)} onChange={(e) => toggle(id, e.target.checked)} /></td>}
                {columns.map((c) => c.edit ? <EditCell key={c.key} r={r} col={c} /> : <td key={c.key} className={cls(c.num && 'num', c.className)}>{c.render(r)}</td>)}
              </tr>
            );
          })}</tbody>
        </table>
        {loading && !rows.length && <TableSkeleton cols={columns.length} />}
        {!loading && !rows.length && empty}
      </div>}
      {/* cards: phones */}
      {!isDesk && <div className="md:hidden space-y-2">
        {shown.map((r) => {
          const id = rowKey(r);
          const [first, ...rest] = columns;
          return (
            <div key={id} onClick={(e) => open(r, e)} {...focusable(r)} className={cls('surface p-3.5 flex gap-3', clickable && 'card-link cursor-pointer', sel.has(id) && 'ring-2 ring-brand', rowClass?.(r))}>
              {bulk && <input type="checkbox" className="mt-1" aria-label="Select" checked={sel.has(id)} onChange={(e) => toggle(id, e.target.checked)} />}
              <div className="min-w-0 flex-1">
                <div className="font-medium">{first.render(r)}</div>
                <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                  {rest.filter((c) => c.card !== false).map((c) => (
                    <React.Fragment key={c.key}><dt className="text-xs text-muted pt-0.5">{c.label}</dt><dd className={cls('min-w-0 break-words', c.num && 'tabular-nums')}>{c.render(r)}</dd></React.Fragment>
                  ))}
                </dl>
                {cardFooter && <div className="mt-2">{cardFooter(r)}</div>}
              </div>
              {clickable && <span className="self-center text-muted" aria-hidden="true">›</span>}
            </div>
          );
        })}
        {loading && !rows.length && <CardSkeleton />}
        {!loading && !rows.length && <div className="surface">{empty}</div>}
      </div>}
      {shown.length < sorted.length && (
        <div ref={more} className="text-center">
          <Btn onClick={() => setLimit(limit + pageSize)}>Show more ({sorted.length - shown.length} more)</Btn>
        </div>
      )}
      {sorted.length > pageSize && <p className="text-center text-xs text-muted">{Math.min(shown.length, sorted.length)} of {sorted.length}</p>}
    </div>
  );
}

/** Active filters as removable chips. */
export function FilterChips({ chips, onClearAll }: { chips: { label: string; onRemove: () => void }[]; onClearAll?: () => void }) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 -mt-1 mb-3">
      {chips.map((c) => (
        <span key={c.label} className="inline-flex items-center gap-1 rounded-full bg-brand/15 text-fg ring-1 ring-inset ring-brand/30 text-xs pl-2.5 pr-1 h-6">
          {c.label}
          <button onClick={c.onRemove} className="h-5 w-5 grid place-items-center rounded-full text-muted hover:text-fg hover:bg-brand/20" aria-label={`Remove filter ${c.label}`}>×</button>
        </span>
      ))}
      {chips.length > 1 && onClearAll && <button className="text-xs underline text-muted hover:text-fg ml-1" onClick={onClearAll}>Clear all</button>}
    </div>
  );
}

/** Save the current filters as a named view, e.g. "My overdue orders". Stored on your account. */
export function SavedViews<S>({ page, state, apply }: { page: string; state: S; apply: (s: S) => void }) {
  const { me, savePrefs } = useApp();
  const views: { name: string; state: S }[] = me?.prefs?.views?.[page] || [];
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const save = (list: { name: string; state: S }[]) => savePrefs({ views: { ...(me?.prefs?.views || {}), [page]: list } });
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {views.map((v) => (
        <span key={v.name} className="inline-flex items-center rounded-full border border-line bg-bg text-xs h-7 overflow-hidden">
          <button className="px-2.5 h-full hover:bg-panel" onClick={() => apply(v.state)}>★ {v.name}</button>
          <button className="px-1.5 h-full text-muted hover:text-bad hover:bg-panel" aria-label={`Delete view ${v.name}`} onClick={() => { save(views.filter((x) => x.name !== v.name)); toast(`View “${v.name}” removed`); }}>×</button>
        </span>
      ))}
      <button className="text-xs h-7 px-2.5 rounded-full border border-dashed border-line text-muted hover:text-fg hover:border-fg" onClick={() => { setName(''); setNaming(true); }}>+ Save view</button>
      {naming && (
        <Modal open onClose={() => setNaming(false)} title="Save this view" footer={<><Btn onClick={() => setNaming(false)}>Cancel</Btn><Btn variant="primary" onClick={() => {
          if (!name.trim()) return; save([...views.filter((x) => x.name !== name.trim()), { name: name.trim(), state }]); setNaming(false); toast(`View “${name.trim()}” saved`);
        }}>Save</Btn></>}>
          <p className="text-sm text-muted mb-3">Saves the current search and filters so you can come back with one click.</p>
          <Input autoFocus placeholder="e.g. My overdue orders" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.form, null)} />
        </Modal>
      )}
    </div>
  );
}

/** A table cell you can click to change; saves on Enter or when you click away, Esc cancels. */
function EditCell<T>({ r, col }: { r: T; col: Column<T> }) {
  const e = col.edit!;
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState('');
  const [flash, setFlash] = useState(0);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  const start = () => { setV(e.value(r)); done.current = false; setEditing(true); };
  const finish = async (save: boolean, value = v) => {
    if (done.current) return; done.current = true;
    setEditing(false);
    if (!save || value === e.value(r)) return;
    setBusy(true);
    try { await e.save(r, value.trim()); setFlash(Date.now()); } catch (err: any) { toast('Could not save: ' + (err?.message || err), 'bad'); } finally { setBusy(false); }
  };
  const key = (ev: React.KeyboardEvent) => { if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } if (ev.key === 'Escape') { ev.preventDefault(); finish(false); } };
  return (
    <td data-edit className={cls(col.num && 'num', col.className, 'cell-edit', flash && 'cell-saved', busy && 'opacity-60')} key={flash}
      onClick={(ev) => { ev.stopPropagation(); if (!editing && !(ev.target as HTMLElement).closest('a,button')) start(); }}
      title={editing ? undefined : 'Click to change'}>
      {editing ? (e.options
        ? <select autoFocus className="cell-input" value={v} onChange={(ev) => finish(true, ev.target.value)} onBlur={() => finish(false)} onKeyDown={key}>
            <option value="">—</option>{e.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        : <input autoFocus type={e.type || 'text'} className="cell-input" value={v} placeholder={e.placeholder} onChange={(ev) => setV(ev.target.value)} onBlur={() => finish(true)} onKeyDown={key} onFocus={(ev) => ev.target.select()} />)
        : (e.value(r) ? col.render(r) : <span className="text-muted/60">{e.placeholder || 'Add…'}</span>)}
    </td>
  );
}
