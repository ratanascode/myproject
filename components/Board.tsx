'use client';
import Link from 'next/link';
import React, { useRef, useState } from 'react';
import { cls } from '@/lib/utils';
import { useSlidingIndicator } from './motion';

export interface BoardColumn { id: string; label: string; hint?: string; locked?: boolean }

/** Columns of cards; drag a card to another column (or use its "Move to" menu on phones). */
export function Board<T>({ columns, items, column, rowKey, href, onOpen, onMove, card, canMove = true, total }: {
  columns: BoardColumn[]; items: T[]; column: (x: T) => string; rowKey: (x: T) => string; href?: (x: T) => string; onOpen?: (x: T) => void;
  onMove: (x: T, to: string) => void; card: (x: T) => React.ReactNode; canMove?: boolean | ((x: T) => boolean); total?: (xs: T[]) => React.ReactNode;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const movable = (x: T) => (typeof canMove === 'function' ? canMove(x) : canMove);
  return (
    <div className="flex gap-3 overflow-x-auto pb-3 snap-x snap-mandatory md:snap-none -mx-1 px-1">
      {columns.map((col) => {
        const list = items.filter((x) => column(x) === col.id);
        return (
          <section key={col.id} aria-label={col.label}
            onDragOver={(e) => { if (drag && !col.locked) { e.preventDefault(); setOver(col.id); } }} onDragLeave={() => setOver(null)}
            onDrop={(e) => { e.preventDefault(); setOver(null); const x = items.find((i) => rowKey(i) === drag); if (x && column(x) !== col.id && !col.locked) onMove(x, col.id); setDrag(null); }}
            className={cls('snap-start shrink-0 w-[82vw] sm:w-72 rounded-xl border bg-bg p-2 transition-colors', over === col.id ? 'border-fg bg-panel' : 'border-line/70')}>
            <header className="flex items-center justify-between px-2 py-1.5">
              <span className="text-sm font-medium">{col.label} <span className="text-muted font-normal">{list.length}</span></span>
              {total && <span className="text-xs text-muted tabular-nums">{total(list)}</span>}
            </header>
            {col.hint && <p className="px-2 pb-1 text-[11px] text-muted">{col.hint}</p>}
            <div className="space-y-2 min-h-[60px] max-h-[calc(100vh-280px)] overflow-y-auto">
              {list.map((x) => {
                const id = rowKey(x); const can = movable(x);
                return (
                  <div key={id} draggable={can} onDragStart={() => setDrag(id)} onDragEnd={() => { setDrag(null); setOver(null); }}
                    className={cls('surface !rounded-xl p-3 text-sm lift', can && 'cursor-grab active:cursor-grabbing', drag === id && 'opacity-40')}>
                    {onOpen || !href ? <button type="button" className="block w-full text-left" onClick={() => onOpen?.(x)}>{card(x)}</button> : <Link href={href(x)} className="block">{card(x)}</Link>}
                    {can && (
                      <select aria-label="Move to" value="" onChange={(e) => e.target.value && onMove(x, e.target.value)}
                        className="mt-2 w-full h-7 rounded-md border border-line bg-bg text-xs text-muted md:hidden">
                        <option value="">Move to…</option>{columns.filter((c) => c.id !== col.id && !c.locked).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                      </select>
                    )}
                  </div>
                );
              })}
              {!list.length && <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">{col.locked ? 'Nothing here' : 'Drop cards here'}</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export type ViewMode = 'list' | 'board' | 'gallery';
/** List / Board / Cards switch, remembered on this device. */
export function useViewMode<V extends ViewMode = 'list' | 'board'>(page: string): [V, (v: V) => void] {
  const [v, setV] = useState<V>(() => { try { return (localStorage.getItem('view:' + page) as V) || ('list' as V); } catch { return 'list' as V; } });
  return [v, (x) => { setV(x); try { localStorage.setItem('view:' + page, x); } catch {} }];
}

const VIEW_LABEL: Record<ViewMode, string> = { list: '☰ List', board: '▥ Board', gallery: '▦ Cards' };
export function ViewToggle<V extends ViewMode>({ value, onChange, options = ['list', 'board'] as V[] }: { value: V; onChange: (v: V) => void; options?: V[] }) {
  const box = useRef<HTMLDivElement>(null), ind = useRef<HTMLSpanElement>(null);
  useSlidingIndicator(box, ind, value);
  return (
    <div ref={box} className="relative inline-flex rounded-lg border border-line bg-bg overflow-hidden" role="group" aria-label="View">
      <span ref={ind} aria-hidden="true" className="seg-indicator bg-brand" />
      {options.map((v) => (
        <button key={v} aria-pressed={value === v} onClick={() => onChange(v)} className={cls('btn-fx relative z-[1] h-9 px-3 text-sm', value === v ? 'text-brandfg' : 'hover:bg-panel')}>{VIEW_LABEL[v]}</button>
      ))}
    </div>
  );
}
