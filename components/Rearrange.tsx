'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { BlockDef, Layouts, MenuLayout, PageLayout, resolveBlocks, same, Size, toLayout } from '@/lib/layout';
import { cls } from '@/lib/utils';
import { useFlip } from './motion';
import { Icon } from './Icon';
import { toast } from './Toast';

type Draft = { pages: Record<string, PageLayout | null>; menu?: MenuLayout | null };
interface Ctx {
  editing: boolean;
  page: { id: string; label: string } | null;
  register: (id: string, label: string) => () => void;
  start: () => void; cancel: () => void; undo: () => void; reset: () => void;
  saveMine: () => Promise<void>; saveAll: () => Promise<void>;
  canUndo: boolean; dirty: boolean;
  pageLayout: (id: string) => PageLayout | undefined;
  setPage: (id: string, l: PageLayout) => void;
  menu: MenuLayout | undefined;
  setMenu: (m: MenuLayout) => void;
}
const C = createContext<Ctx | null>(null);
export const useLayout = () => useContext(C)!;

/** Holds the layouts (company default + my own), and the unsaved changes while rearranging. */
export function LayoutProvider({ children }: { children: React.ReactNode }) {
  const { me, settings, savePrefs, saveSettings, audit } = useApp();
  const [editing, setEditing] = useState(false);
  const [page, setPageInfo] = useState<{ id: string; label: string } | null>(null);
  const [draft, setDraft] = useState<Draft>({ pages: {} });
  const history = useRef<Draft[]>([]);
  const [, bump] = useState(0);

  const company: Layouts = settings.layouts || {};
  const mine: Layouts = me?.prefs?.layouts || {};
  // the old dashboard arrangement (before rearrange mode existed) counts as my Home layout
  const legacyHome: PageLayout | undefined = me?.prefs?.dashboard?.order ? { order: me.prefs.dashboard.order, hidden: [...(me.prefs.dashboard.hidden || []), 'supporters', 'goals'], size: {} } : undefined;
  const saved = useCallback((id: string): PageLayout | undefined => mine.pages?.[id] || (id === 'home' ? legacyHome : undefined) || company.pages?.[id], [mine, company, legacyHome]);

  const register = useCallback((id: string, label: string) => {
    setPageInfo({ id, label });
    return () => setPageInfo((p) => (p?.id === id ? null : p));
  }, []);
  const push = (d: Draft) => { history.current.push(draft); if (history.current.length > 50) history.current.shift(); setDraft(d); };

  const value: Ctx = {
    editing, page, register,
    start: () => { history.current = []; setDraft({ pages: {} }); setEditing(true); },
    cancel: () => { setEditing(false); setDraft({ pages: {} }); history.current = []; },
    undo: () => { const p = history.current.pop(); if (p) { setDraft(p); bump((n) => n + 1); } },
    reset: () => {
      // back to the company default (or the app's own layout when there is none)
      const d: Draft = { pages: { ...draft.pages }, menu: company.menu || null };
      if (page) d.pages[page.id] = company.pages?.[page.id] || null;
      push(d); toast(company.pages?.[page?.id || ''] || company.menu ? 'Back to the company layout. Save to keep it.' : 'Back to the standard layout. Save to keep it.');
    },
    saveMine: async () => {
      const pages = { ...(mine.pages || {}) };
      Object.entries(draft.pages).forEach(([id, l]) => { if (!l || same(l, company.pages?.[id])) delete pages[id]; else pages[id] = l; });
      let menu = mine.menu;
      if (draft.menu !== undefined) menu = !draft.menu || same(draft.menu, company.menu) ? undefined : draft.menu;
      await savePrefs({ layouts: { pages, ...(menu ? { menu } : {}) }, ...(draft.pages.home !== undefined ? { dashboard: undefined } : {}) });
      setEditing(false); setDraft({ pages: {} }); toast('Saved. This layout is yours.');
    },
    saveAll: async () => {
      const pages = { ...(company.pages || {}) };
      Object.entries(draft.pages).forEach(([id, l]) => { if (!l) delete pages[id]; else pages[id] = l; });
      let menu = company.menu;
      if (draft.menu !== undefined) menu = draft.menu || undefined;
      await saveSettings({ ...settings, layouts: { pages, ...(menu ? { menu } : {}) } });
      // my own copy of what I just saved would hide future changes to the default
      const myPages = { ...(mine.pages || {}) };
      Object.keys(draft.pages).forEach((id) => delete myPages[id]);
      await savePrefs({ layouts: { pages: myPages, ...(draft.menu === undefined && mine.menu ? { menu: mine.menu } : {}) }, ...(draft.pages.home !== undefined ? { dashboard: undefined } : {}) });
      await audit('edit', 'settings', 'app', `Default layout: ${Object.keys(draft.pages).join(', ') || 'menu'}`);
      setEditing(false); setDraft({ pages: {} }); toast('Saved as the layout for everyone. People who changed their own layout can press Reset to get it.');
    },
    canUndo: history.current.length > 0,
    dirty: Object.keys(draft.pages).length > 0 || draft.menu !== undefined,
    pageLayout: (id) => (editing && id in draft.pages ? draft.pages[id] || undefined : saved(id)),
    setPage: (id, l) => push({ ...draft, pages: { ...draft.pages, [id]: l } }),
    menu: editing && draft.menu !== undefined ? draft.menu || undefined : mine.menu || company.menu,
    setMenu: (m) => push({ ...draft, menu: m }),
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}

/** The dark bar at the top while rearranging. */
export function EditBar() {
  const L = useLayout();
  const { me } = useApp();
  const [busy, setBusy] = useState('');
  if (!L.editing) return null;
  const run = async (k: string, f: () => Promise<void>) => { setBusy(k); try { await f(); } catch (e: any) { toast('Could not save: ' + (e?.message || e), 'bad'); } finally { setBusy(''); } };
  const b = 'btn-fx h-8 px-3 rounded-lg text-sm whitespace-nowrap disabled:opacity-40';
  return (
    <div className="no-print sticky top-12 md:top-2 z-30 mb-4 rounded-xl bg-fg text-bg shadow-xl px-4 py-2.5 flex flex-wrap items-center gap-2 modal-in" role="toolbar" aria-label="Rearrange">
      <div className="min-w-0 flex-1">
        <div className="font-medium text-sm flex items-center gap-1.5"><Icon name="edit" size={17} />Rearranging {L.page ? L.page.label : 'the menu'}</div>
        <div className="text-[11px] opacity-70 hidden sm:block">{L.page ? 'Drag blocks, change their width or hide them. ' : ''}In the menu: drag, rename or hide pages.</div>
      </div>
      <button className={cls(b, 'bg-bg/15 hover:bg-bg/25')} onClick={L.undo} disabled={!L.canUndo}>Undo</button>
      <button className={cls(b, 'bg-bg/15 hover:bg-bg/25')} onClick={L.reset}>Reset</button>
      <button className={cls(b, 'hover:bg-bg/15')} onClick={L.cancel}>Cancel</button>
      <button className={cls(b, 'bg-bg text-fg font-medium')} disabled={!!busy} onClick={() => run('me', L.saveMine)}>{busy === 'me' ? 'Saving…' : 'Save for me'}</button>
      {me?.role === 'admin' && <button className={cls(b, 'bg-brand text-brandfg font-medium ring-1 ring-bg/30')} disabled={!!busy} onClick={() => run('all', L.saveAll)}>{busy === 'all' ? 'Saving…' : 'Save for everyone'}</button>}
    </div>
  );
}

/** A page made of blocks. While rearranging, blocks can be dragged, moved, resized and hidden. */
/** Pages whose blocks fade up as you scroll to them (dashboards). */
const REVEAL = new Set(['home', 'reports']);

export function Blocks({ page, label, blocks, className }: { page: string; label: string; blocks: BlockDef[]; className?: string }) {
  const L = useLayout();
  useEffect(() => L.register(page, label), [page, label]); // eslint-disable-line react-hooks/exhaustive-deps
  const defs = blocks.filter((b) => b.node !== null && b.node !== undefined && b.node !== false);
  const items = useMemo(() => resolveBlocks(defs, L.pageLayout(page)), [defs.map((d) => d.id).join(), L.pageLayout(page)]); // eslint-disable-line react-hooks/exhaustive-deps
  const editing = L.editing && L.page?.id === page;
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  useFlip(box, [items.map((i) => `${i.id}:${i.size}:${i.hidden}`).join(), editing]);
  const byId = new Map(defs.map((d) => [d.id, d.node]));
  const set = (fn: (xs: typeof items) => typeof items) => L.setPage(page, toLayout(fn(items.map((x) => ({ ...x })))));
  const move = (id: string, d: number) => set((xs) => {
    const vis = xs.filter((x) => !x.hidden); const k = vis.findIndex((x) => x.id === id); const t = vis[k + d]; if (!t) return xs;
    const a = xs.findIndex((x) => x.id === id), b = xs.findIndex((x) => x.id === t.id); [xs[a], xs[b]] = [xs[b], xs[a]]; return xs;
  });
  const dropOn = (target: string) => {
    if (!drag || drag === target) return;
    set((xs) => { const from = xs.findIndex((x) => x.id === drag); const to = xs.findIndex((x) => x.id === target); const [m] = xs.splice(from, 1); xs.splice(from < to ? xs.findIndex((x) => x.id === target) + 1 : xs.findIndex((x) => x.id === target), 0, m); return xs; });
    setDrag(null); setOver(null);
  };
  const visible = items.filter((x) => !x.hidden);
  const hidden = items.filter((x) => x.hidden);
  return (
    <div className={className}>
      <div ref={box} className={cls('grid grid-cols-1 lg:grid-cols-2 gap-4', editing ? 'gap-y-8 pt-3' : '')}>
        {visible.map((b) => (
          <div key={b.id} data-flip={b.id} className={cls('min-w-0', b.size === 'full' && 'lg:col-span-2', !editing && REVEAL.has(page) && 'reveal')}>
            {editing ? (
              <div draggable onDragStart={(e) => { setDrag(b.id); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', b.id); } catch {} }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onDragOver={(e) => { if (drag && drag !== b.id) { e.preventDefault(); setOver(b.id); } }}
                onDrop={(e) => { e.preventDefault(); dropOn(b.id); }}
                className={cls('relative rounded-[calc(var(--radius)+6px)] outline-dashed outline-2 outline-offset-4 transition-[outline-color,opacity] cursor-grab active:cursor-grabbing',
                  over === b.id ? 'outline-brand' : 'outline-brand/50', drag === b.id && 'opacity-40')}>
                <div className="absolute -top-4 left-3 right-3 z-10 flex items-center gap-1">
                  <span className="mr-auto inline-flex items-center gap-1.5 rounded-full bg-brand text-brandfg text-xs font-medium pl-2 pr-3 h-7 shadow-md select-none"><Icon name="drag_indicator" size={16} />{b.label}</span>
                  <BlockBtn onClick={() => move(b.id, -1)} label={`Move ${b.label} earlier`}>‹</BlockBtn>
                  <BlockBtn onClick={() => move(b.id, 1)} label={`Move ${b.label} later`}>›</BlockBtn>
                  <BlockBtn onClick={() => set((xs) => xs.map((x) => (x.id === b.id ? { ...x, size: (x.size === 'full' ? 'half' : 'full') as Size } : x)))} label={`Make ${b.label} ${b.size === 'full' ? 'half' : 'full'} width`} wide>{b.size === 'full' ? '½ width' : 'Full width'}</BlockBtn>
                  <BlockBtn onClick={() => set((xs) => xs.map((x) => (x.id === b.id ? { ...x, hidden: true } : x)))} label={`Hide ${b.label}`} wide>Hide</BlockBtn>
                </div>
                <div className="in-edit pointer-events-none select-none" aria-hidden="true" {...({ inert: '' } as any)}>{byId.get(b.id)}</div>
              </div>
            ) : byId.get(b.id)}
          </div>
        ))}
      </div>
      {editing && (
        <div className="no-print mt-6 rounded-xl border-2 border-dashed border-line p-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted mr-1">Hidden blocks:</span>
          {hidden.length ? hidden.map((h) => (
            <button key={h.id} onClick={() => set((xs) => xs.map((x) => (x.id === h.id ? { ...x, hidden: false } : x)))} className="btn-fx rounded-full bg-soft text-brand font-medium px-3 h-8">+ {h.label}</button>
          )) : <span className="text-muted">none. Hide a block to keep it here.</span>}
        </div>
      )}
    </div>
  );
}

function BlockBtn({ children, onClick, label, wide }: { children: React.ReactNode; onClick: () => void; label: string; wide?: boolean }) {
  return <button type="button" onClick={onClick} aria-label={label} title={label} className={cls('btn-fx h-7 rounded-full bg-bg border border-line shadow-sm text-xs font-medium', wide ? 'px-2.5' : 'w-7')}>{children}</button>;
}
