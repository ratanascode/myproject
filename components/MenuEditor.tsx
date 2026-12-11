'use client';
import React, { useState } from 'react';
import { recommendedMenu, sectionize, type MenuLayout } from '@/lib/layout';
import { cls } from '@/lib/utils';
import { Icon, IconName } from './Icon';

export type MenuItem = { href: string; key: string; icon: IconName; group: string; hidden: boolean; custom?: string };
type Sec = { id: string; name?: string; hrefs: string[] };

/** The standard name of a section (translated), used when it has no name of its own. */
export const SECTION_KEY: Record<string, string> = { overview: 'nav_overview', customers: 'customers', selling: 'nav_selling', admin: 'nav_admin', daily: 'nav_daily', reports: 'nav_reports', office: 'nav_office' };
export const sectionLabel = (s: { id: string; name?: string }, t: (k: string) => string) => s.name || t(SECTION_KEY[s.id] || 'nav_section');

/**
 * Customize → the menu: sections you can name, add, move and remove, and pages you can drag (computer)
 * or move with the arrows (also between sections, so it works on a phone), rename and hide.
 */
export function MenuEditor({ items, layout, base, setMenu, name, t }: {
  items: MenuItem[]; layout?: MenuLayout; base: () => MenuLayout; setMenu: (m: MenuLayout) => void;
  name: (n: MenuItem) => string; t: (k: string) => string;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const secs = sectionize(items, layout);
  const flat = !secs;
  const model = (): Sec[] => (secs ? secs.map((s) => ({ id: s.id, name: s.name, hrefs: s.items.map((i) => i.href) })) : [{ id: '_all', hrefs: items.map((i) => i.href) }]);
  const commit = (m: Sec[]) => {
    const b = base();
    if (flat) { setMenu({ ...b, order: m[0].hrefs }); return; }
    const sectionOf = { ...(layout?.sectionOf || {}) };
    m.forEach((s) => s.hrefs.forEach((h) => { sectionOf[h] = s.id; }));
    setMenu({ ...b, order: m.flatMap((s) => s.hrefs), sections: m.map((s) => ({ id: s.id, ...(s.name ? { name: s.name } : {}) })), sectionOf });
  };
  const byHref = new Map(items.map((i) => [i.href, i]));
  const where = (m: Sec[], h: string) => { const si = m.findIndex((s) => s.hrefs.includes(h)); return [si, si >= 0 ? m[si].hrefs.indexOf(h) : -1]; };

  /** up/down: within the section, or across into the next section at its edge */
  const move = (h: string, dir: -1 | 1) => {
    const m = model(); const [si, pi] = where(m, h); const s = m[si];
    if (dir < 0 && pi > 0) [s.hrefs[pi - 1], s.hrefs[pi]] = [s.hrefs[pi], s.hrefs[pi - 1]];
    else if (dir > 0 && pi < s.hrefs.length - 1) [s.hrefs[pi + 1], s.hrefs[pi]] = [s.hrefs[pi], s.hrefs[pi + 1]];
    else if (dir < 0 && si > 0) { s.hrefs.splice(pi, 1); m[si - 1].hrefs.push(h); }
    else if (dir > 0 && si < m.length - 1) { s.hrefs.splice(pi, 1); m[si + 1].hrefs.unshift(h); }
    else return;
    commit(m);
  };
  /** drop a dragged page before another page, or at the top of a section */
  const drop = (target: { href?: string; sec?: string }) => {
    if (!drag || drag === target.href) return;
    const m = model(); const [si, pi] = where(m, drag); m[si].hrefs.splice(pi, 1);
    if (target.href) { const [ti, tp] = where(m, target.href); m[ti].hrefs.splice(tp, 0, drag); }
    else { const s = m.find((x) => x.id === target.sec); if (!s) return; s.hrefs.unshift(drag); }
    commit(m); setDrag(null); setOver(null);
  };
  const moveSection = (i: number, dir: -1 | 1) => { const m = model(); const j = i + dir; if (j < 0 || j >= m.length) return; [m[i], m[j]] = [m[j], m[i]]; commit(m); };
  const renameSection = (i: number, v: string) => { const m = model(); const std = t(SECTION_KEY[m[i].id] || 'nav_section'); m[i].name = v.trim() && v.trim() !== std ? v.trim() : undefined; commit(m); };
  const addSection = () => { const m = model(); m.push({ id: 's' + Date.now().toString(36), name: t('nav_section'), hrefs: [] }); commit(m); };
  const removeSection = (i: number) => { const m = model(); if (m.length < 2) return; const [gone] = m.splice(i, 1); m[Math.max(0, i - 1)].hrefs.push(...gone.hrefs); commit(m); };
  const toggle = (n: MenuItem) => { const b = base(); setMenu({ ...b, ...(layout?.sections ? { sections: layout.sections, sectionOf: layout.sectionOf } : {}), hidden: n.hidden ? b.hidden.filter((h) => h !== n.href) : [...b.hidden, n.href] }); };
  const rename = (n: MenuItem, v: string) => { const b = base(); setMenu({ ...b, ...(layout?.sections ? { sections: layout.sections, sectionOf: layout.sectionOf } : {}), names: { ...b.names, [n.href]: v && v !== t(n.key) ? v : '' } }); };
  const useRecommended = () => setMenu(recommendedMenu(items, base()));
  const noSections = () => { const b = base(); setMenu({ order: b.order, hidden: b.hidden, names: b.names, start: b.start }); };

  const btn = 'h-6 w-6 shrink-0 grid place-items-center rounded text-xs text-muted hover:text-fg hover:bg-panel disabled:opacity-30 disabled:hover:bg-transparent';
  const m = model();
  const first = m[0]?.hrefs[0], last = m[m.length - 1]?.hrefs.slice(-1)[0];
  const row = (h: string) => {
    const n = byHref.get(h)!;
    return (
      <li key={h} draggable onDragStart={(e) => { setDrag(h); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setDrag(null); setOver(null); }}
        onDragOver={(e) => { if (drag && drag !== h) { e.preventDefault(); setOver(h); } }} onDragLeave={() => over === h && setOver(null)}
        onDrop={(e) => { e.preventDefault(); drop({ href: h }); }}
        className={cls('flex items-center gap-1 rounded-lg border px-1.5 py-0.5 bg-bg cursor-grab', drag === h && 'opacity-40', over === h ? 'border-brand border-solid ring-1 ring-brand' : 'border-dashed', n.hidden ? 'border-line opacity-55' : 'border-brand/40')}>
        <Icon name="drag_indicator" size={16} className="text-muted shrink-0" />
        <Icon name={n.icon} size={18} className="text-muted shrink-0" />
        {editing === h
          ? <input autoFocus defaultValue={name(n)} aria-label={`Name for ${t(n.key)}`} onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 bg-panel text-[13px] px-1 h-7 rounded outline-none ring-1 ring-brand/60"
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== name(n)) rename(n, v); setEditing(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null); }} />
          : <button type="button" onClick={() => setEditing(h)} title="Click to rename" aria-label={`${name(n)}: rename`}
              className={cls('min-w-0 flex-1 text-left text-[13px] px-1 h-7 rounded truncate hover:bg-panel cursor-text', n.hidden && 'line-through')}>{name(n)}</button>}
        <button className={btn} disabled={h === first} onClick={() => move(h, -1)} aria-label={`Move ${name(n)} up`} title="Move up">↑</button>
        <button className={btn} disabled={h === last} onClick={() => move(h, 1)} aria-label={`Move ${name(n)} down`} title="Move down">↓</button>
        {h !== '/settings'
          ? <button className="h-6 w-11 shrink-0 rounded text-[11px] font-medium text-brand hover:bg-panel" onClick={() => toggle(n)} aria-label={`${n.hidden ? 'Show' : 'Hide'} ${name(n)}`}>{n.hidden ? 'Show' : 'Hide'}</button>
          : <span className="w-11 shrink-0" />}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg bg-panel/70 p-2 flex flex-col gap-1.5">
        <button onClick={useRecommended} className="btn-fx h-8 rounded-lg bg-brand text-brandfg text-[13px] font-medium">Use the recommended sections</button>
        <p className="text-[11px] text-muted leading-snug">Every day · Selling · Sales &amp; reports · Paperwork · Admin. Keeps your hidden pages, names and order.</p>
        {flat ? <button onClick={addSection} className="text-[11px] text-left underline text-muted hover:text-fg">Or make my own sections</button>
          : <button onClick={noSections} className="text-[11px] text-left underline text-muted hover:text-fg">No sections (one plain list)</button>}
      </div>
      {m.map((s, i) => (
        <section key={s.id} aria-label={flat ? 'Menu pages' : sectionLabel(s, t)} className="flex flex-col gap-1">
          {!flat && (
            <div onDragOver={(e) => { if (drag) { e.preventDefault(); setOver('sec:' + s.id); } }} onDragLeave={() => over === 'sec:' + s.id && setOver(null)} onDrop={(e) => { e.preventDefault(); drop({ sec: s.id }); }}
              className={cls('mt-1 flex items-center gap-1 rounded-lg px-1 py-0.5', over === 'sec:' + s.id && 'bg-brand/10 ring-1 ring-brand/50')}>
              {editing === 'sec:' + s.id
                ? <input autoFocus defaultValue={sectionLabel(s, t)} aria-label="Section name" onFocus={(e) => e.target.select()}
                    className="min-w-0 flex-1 bg-panel px-1 h-7 rounded text-[11px] font-semibold uppercase tracking-[0.1em] outline-none ring-1 ring-brand/60"
                    onBlur={(e) => { if (e.target.value.trim() !== sectionLabel(s, t)) renameSection(i, e.target.value); setEditing(null); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null); }} />
                : <button type="button" onClick={() => setEditing('sec:' + s.id)} title="Click to rename" aria-label={`Section ${sectionLabel(s, t)}: rename`}
                    className="min-w-0 flex-1 text-left px-1 h-7 rounded truncate text-[11px] font-semibold uppercase tracking-[0.1em] text-muted hover:bg-panel hover:text-fg cursor-text">{sectionLabel(s, t)}</button>}
              <button className={btn} disabled={i === 0} onClick={() => moveSection(i, -1)} aria-label={`Move section ${sectionLabel(s, t)} up`} title="Move section up">↑</button>
              <button className={btn} disabled={i === m.length - 1} onClick={() => moveSection(i, 1)} aria-label={`Move section ${sectionLabel(s, t)} down`} title="Move section down">↓</button>
              <button className={cls(btn, 'w-11')} disabled={m.length < 2} onClick={() => removeSection(i)} aria-label={`Remove section ${sectionLabel(s, t)}`}
                title={s.hrefs.length ? 'Remove this section (its pages join the section above)' : 'Remove this empty section'}><Icon name="close" size={15} /></button>
            </div>
          )}
          <ul className="flex flex-col gap-1">
            {s.hrefs.map(row)}
            {!flat && !s.hrefs.length && <li className="rounded-lg border border-dashed border-line px-2 py-2 text-[11px] text-muted">Empty: drag a page here, or move one with the arrows.</li>}
          </ul>
        </section>
      ))}
      {!flat && <button onClick={addSection} className="btn-fx h-8 rounded-lg border border-dashed border-line text-[13px] text-muted hover:text-fg hover:border-muted">+ Add a section</button>}
      <p className="px-1 text-[11px] text-muted leading-snug">Drag pages, or use ↑ ↓ (they also move a page into the next section). Click a name to rename it or a section. Hidden pages still open from links and search.</p>
    </div>
  );
}
