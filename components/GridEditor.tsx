'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cell, CellStyle, Fmt, Grid, computeAll, deleteCol, deleteRow, formatValue, insertCol, insertRow, key, mergeAt, parseNum, ref, retailPrice } from '@/lib/grid';
import { cls } from '@/lib/utils';

type Sel = { r0: number; c0: number; r1: number; c1: number };
const norm = (s: Sel) => ({ rmin: Math.min(s.r0, s.r1), rmax: Math.max(s.r0, s.r1), cmin: Math.min(s.c0, s.c1), cmax: Math.max(s.c0, s.c1) });
const SHADES = [
  { v: '', label: 'None' }, { v: '#f5f5f5', label: 'Gray 5%' }, { v: '#e5e5e5', label: 'Gray 10%' }, { v: '#d4d4d4', label: 'Gray 20%' },
  { v: '#a3a3a3', label: 'Gray 40%' }, { v: '#525252', label: 'Gray 70%' }, { v: '#000000', label: 'Black' },
];
const FONTS = ['Inter', 'Kantumruy Pro', 'Georgia', 'Courier New', 'Arial'];
const SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28];
const darkShade = (s?: string) => !!s && ['#a3a3a3', '#525252', '#000000'].includes(s) && s !== '#a3a3a3';

export interface GridEditorHandle { focus: () => void; insertItem: (it: { sku: string; name: string; unit: string; qty: number; price: number }) => void }

export const GridEditor = React.forwardRef<GridEditorHandle, {
  value: Grid; onChange: (g: Grid) => void; rate: number; readOnly?: boolean; pageRef?: React.Ref<HTMLDivElement>; toolbarExtra?: React.ReactNode;
}>(function GridEditor({ value: g, onChange, rate, readOnly, pageRef, toolbarExtra }, handle) {
  const [sel, setSel] = useState<Sel>({ r0: 0, c0: 0, r1: 0, c1: 0 });
  const [editing, setEditing] = useState<{ r: number; c: number; draft: string } | null>(null);
  const [zoom, setZoom] = useState(1);
  const past = useRef<Grid[]>([]);
  const future = useRef<Grid[]>([]);
  const clip = useRef<{ text: string; cells: (Cell | undefined)[][] } | null>(null);
  const dragging = useRef(false);
  const wrap = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const commit = useCallback((next: Grid) => {
    past.current.push(g); if (past.current.length > 200) past.current.shift();
    future.current = [];
    onChange(next);
  }, [g, onChange]);
  const undo = () => { const p = past.current.pop(); if (p) { future.current.push(g); onChange(p); } };
  const redo = () => { const f = future.current.pop(); if (f) { past.current.push(g); onChange(f); } };

  const { get, errs } = useMemo(() => computeAll(g, { RATE: rate }), [g, rate]);
  const n = norm(sel);
  const active = g.cells[key(sel.r0, sel.c0)];
  const st: CellStyle = active?.s || {};

  // ---- cell writes ----
  const setCells = (fn: (r: number, c: number, cell: Cell | undefined) => Cell | undefined, s: Sel = sel) => {
    const { rmin, rmax, cmin, cmax } = norm(s);
    const cells = { ...g.cells };
    for (let r = rmin; r <= rmax; r++) for (let c = cmin; c <= cmax; c++) {
      const v = fn(r, c, cells[key(r, c)]);
      if (v) cells[key(r, c)] = v; else delete cells[key(r, c)];
    }
    commit({ ...g, cells });
  };
  const setStyle = (patch: Partial<CellStyle>) => setCells((_r, _c, cell) => ({ v: cell?.v ?? '', s: { ...(cell?.s || {}), ...patch } }));
  const toggle = (k: 'b' | 'i' | 'u' | 'wrap') => setStyle({ [k]: !st[k] });
  const setValue = (r: number, c: number, v: string) => {
    const cells = { ...g.cells };
    const old = cells[key(r, c)];
    let s = old?.s;
    // typing "10%" / "$5" sets the number format automatically
    if (!v.startsWith('=') && (!s?.fmt || s.fmt === 'text')) {
      if (/^\s*-?[\d,.]+\s*%\s*$/.test(v)) s = { ...(s || {}), fmt: 'pct' };
      else if (/^\s*\$\s*-?[\d,.]+\s*$/.test(v)) s = { ...(s || {}), fmt: 'usd' };
      else if (/^\s*៛\s*-?[\d,.]+\s*$/.test(v)) s = { ...(s || {}), fmt: 'khr' };
    }
    if (s?.fmt && ['usd', 'khr', 'num', 'pct', 'n2', 'acct'].includes(s.fmt) && !v.startsWith('=')) { const nn = parseNum(v); if (nn !== null) v = String(nn); }
    cells[key(r, c)] = { v, s };
    commit({ ...g, cells });
  };

  function borders(mode: string) {
    const { rmin, rmax, cmin, cmax } = n;
    const w = mode.includes('thick') ? 2 : 1;
    setCells((r, c, cell) => {
      const s = { ...(cell?.s || {}) };
      if (mode === 'none') { s.bt = s.bb = s.bl = s.br = 0; }
      else if (mode.startsWith('all')) { s.bt = s.bb = s.bl = s.br = w as any; }
      else if (mode.startsWith('outline')) { if (r === rmin) s.bt = w as any; if (r === rmax) s.bb = w as any; if (c === cmin) s.bl = w as any; if (c === cmax) s.br = w as any; }
      else if (mode === 'top') { if (r === rmin) s.bt = 1; } else if (mode === 'bottom') { if (r === rmax) s.bb = 1; }
      else if (mode === 'left') { if (c === cmin) s.bl = 1; } else if (mode === 'right') { if (c === cmax) s.br = 1; }
      else if (mode === 'bottom-thick') { if (r === rmax) s.bb = 2; }
      return { v: cell?.v ?? '', s };
    });
  }

  function merge() {
    const { rmin, rmax, cmin, cmax } = n;
    if (rmin === rmax && cmin === cmax) return;
    const merges = g.merges.filter((m) => m.r + m.rs - 1 < rmin || m.r > rmax || m.c + m.cs - 1 < cmin || m.c > cmax);
    merges.push({ r: rmin, c: cmin, rs: rmax - rmin + 1, cs: cmax - cmin + 1 });
    const cells = { ...g.cells };
    const keep = [] as string[];
    for (let r = rmin; r <= rmax; r++) for (let c = cmin; c <= cmax; c++) { const v = cells[key(r, c)]?.v; if (v && !(r === rmin && c === cmin)) keep.push(v); }
    if (keep.length) cells[key(rmin, cmin)] = { ...(cells[key(rmin, cmin)] || {}), v: [cells[key(rmin, cmin)]?.v, ...keep].filter(Boolean).join(' ') } as Cell;
    commit({ ...g, merges, cells });
    setSel({ r0: rmin, c0: cmin, r1: rmax, c1: cmax });
  }
  function unmerge() {
    const { rmin, rmax, cmin, cmax } = n;
    commit({ ...g, merges: g.merges.filter((m) => m.r + m.rs - 1 < rmin || m.r > rmax || m.c + m.cs - 1 < cmin || m.c > cmax) });
  }

  // ---- navigation ----
  const clampR = (r: number) => Math.max(0, Math.min(g.rows.length - 1, r));
  const clampC = (c: number) => Math.max(0, Math.min(g.cols.length - 1, c));
  function move(dr: number, dc: number, extend = false) {
    let r = extend ? sel.r1 : sel.r0, c = extend ? sel.c1 : sel.c0;
    const m = mergeAt(g, r, c);
    if (m && !extend) { if (dr > 0) r = m.r + m.rs - 1; if (dc > 0) c = m.c + m.cs - 1; if (dr < 0) r = m.r; if (dc < 0) c = m.c; }
    r = clampR(r + dr); c = clampC(c + dc);
    const m2 = mergeAt(g, r, c);
    if (m2 && !extend) { r = m2.r; c = m2.c; }
    setSel(extend ? { ...sel, r1: r, c1: c } : { r0: r, c0: c, r1: r, c1: c });
  }

  function startEdit(initial?: string) {
    if (readOnly) return;
    setEditing({ r: sel.r0, c: sel.c0, draft: initial ?? (g.cells[key(sel.r0, sel.c0)]?.v || '') });
  }
  function finishEdit(dr = 0, dc = 0) {
    if (!editing) return;
    if ((g.cells[key(editing.r, editing.c)]?.v || '') !== editing.draft) setValue(editing.r, editing.c, editing.draft);
    setEditing(null);
    if (dr || dc) move(dr, dc);
    wrap.current?.focus();
  }

  useEffect(() => { if (editing) { const t = taRef.current; t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); } }, [editing?.r, editing?.c]); // eslint-disable-line

  function copy(cut = false) {
    const { rmin, rmax, cmin, cmax } = n;
    const cells: (Cell | undefined)[][] = [];
    const lines: string[] = [];
    for (let r = rmin; r <= rmax; r++) {
      const row: (Cell | undefined)[] = []; const txt: string[] = [];
      for (let c = cmin; c <= cmax; c++) { const cell = g.cells[key(r, c)]; row.push(cell); txt.push(cell?.v?.startsWith('=') ? String(get(r, c)) : cell?.v || ''); }
      cells.push(row); lines.push(txt.join('\t'));
    }
    const text = lines.join('\n');
    clip.current = { text, cells };
    navigator.clipboard?.writeText(text).catch(() => {});
    if (cut) setCells((_r, _c, cell) => (cell?.s ? { v: '', s: cell.s } : undefined));
  }
  function paste(text: string) {
    if (readOnly) return;
    const cells = { ...g.cells };
    if (clip.current && clip.current.text === text) {
      clip.current.cells.forEach((row, i) => row.forEach((cell, j) => {
        const r = sel.r0 + i, c = sel.c0 + j; if (r >= g.rows.length || c >= g.cols.length) return;
        if (cell) cells[key(r, c)] = { ...cell }; else delete cells[key(r, c)];
      }));
    } else {
      text.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, i) => line.split('\t').forEach((v, j) => {
        const r = sel.r0 + i, c = sel.c0 + j; if (r >= g.rows.length || c >= g.cols.length) return;
        cells[key(r, c)] = { v, s: cells[key(r, c)]?.s };
      }));
    }
    commit({ ...g, cells });
  }

  function onKey(e: React.KeyboardEvent) {
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (mod && e.key.toLowerCase() === 'c') { copy(); return; }
    if (mod && e.key.toLowerCase() === 'x') { if (!readOnly) copy(true); return; }
    if (mod && ['b', 'i', 'u'].includes(e.key.toLowerCase())) { e.preventDefault(); if (!readOnly) toggle(e.key.toLowerCase() as any); return; }
    if (mod) return;
    switch (e.key) {
      case 'ArrowUp': e.preventDefault(); move(-1, 0, e.shiftKey); return;
      case 'ArrowDown': e.preventDefault(); move(1, 0, e.shiftKey); return;
      case 'ArrowLeft': e.preventDefault(); move(0, -1, e.shiftKey); return;
      case 'ArrowRight': e.preventDefault(); move(0, 1, e.shiftKey); return;
      case 'Tab': e.preventDefault(); move(0, e.shiftKey ? -1 : 1); return;
      case 'Enter': case 'F2': e.preventDefault(); startEdit(); return;
      case 'Delete': case 'Backspace': e.preventDefault(); if (!readOnly) setCells((_r, _c, cell) => (cell?.s ? { v: '', s: cell.s } : undefined)); return;
      case 'Escape': setSel({ r0: sel.r0, c0: sel.c0, r1: sel.r0, c1: sel.c0 }); return;
    }
    if (e.key.length === 1 && !readOnly) { e.preventDefault(); startEdit(e.key); }
  }

  // ---- resizing ----
  function startResize(e: React.MouseEvent, axis: 'col' | 'row', idx: number) {
    if (readOnly) return;
    e.preventDefault(); e.stopPropagation();
    const pxPerMm = page.current!.getBoundingClientRect().width / 210;
    const start = axis === 'col' ? e.clientX : e.clientY;
    const orig = axis === 'col' ? [...g.cols] : [...g.rows];
    const base = g;
    let last = g;
    const mm = (ev: MouseEvent) => {
      const d = ((axis === 'col' ? ev.clientX : ev.clientY) - start) / pxPerMm;
      const arr = [...orig];
      if (axis === 'col') {
        // keep total width: take from neighbour on the right
        const nb = idx + 1 < arr.length ? idx + 1 : null;
        const dd = Math.max(3 - arr[idx], nb !== null ? Math.min(d, arr[nb] - 3) : d);
        arr[idx] = +(arr[idx] + dd).toFixed(1); if (nb !== null) arr[nb] = +(arr[nb] - dd).toFixed(1);
        last = { ...base, cols: arr };
      } else { arr[idx] = Math.max(2, +(arr[idx] + d).toFixed(1)); last = { ...base, rows: arr }; }
      onChange(last);
    };
    const up = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', up); past.current.push(base); future.current = []; onChange(last); };
    window.addEventListener('mousemove', mm); window.addEventListener('mouseup', up);
  }

  // ---- product insertion (from parent) ----
  React.useImperativeHandle(handle, () => ({
    focus() { setTimeout(() => wrap.current?.focus(), 0); },
    insertItem(it) {
      let grid = g;
      const { itemStart, col } = grid.meta;
      const empty = (r: number) => !grid.cells[key(r, col.name)]?.v && !grid.cells[key(r, col.sku)]?.v;
      let r = -1;
      if (sel.r0 >= itemStart && sel.r0 <= grid.meta.itemEnd && empty(sel.r0)) r = sel.r0;
      for (let i = itemStart; r < 0 && i <= grid.meta.itemEnd; i++) if (empty(i)) r = i;
      let cells = { ...grid.cells };
      if (r < 0) {
        // insert inside the item range (so SUM ranges grow), then move the old last item up one row
        grid = insertRow(grid, grid.meta.itemEnd);
        const e = grid.meta.itemEnd - 1; cells = { ...grid.cells };
        for (let c = 0; c < grid.cols.length; c++) cells[key(e, c)] = { ...(cells[key(e + 1, c)] || { v: '' }) };
        if (col.amount >= 0 && col.price >= 0) cells[key(e, col.amount)] = { v: `=${ref(e, col.qty)}*${ref(e, col.price)}`, s: cells[key(e, col.amount)]?.s };
        for (let c = 0; c < grid.cols.length; c++) cells[key(e + 1, c)] = { v: '', s: cells[key(e + 1, c)]?.s };
        r = e + 1;
      }
      const put = (c: number, v: string) => { if (c >= 0) cells[key(r, c)] = { v, s: cells[key(r, c)]?.s }; };
      put(col.no, String(r - itemStart + 1));
      if (col.amount >= 0) cells[key(r, col.amount)] = { v: '', s: cells[key(r, col.amount)]?.s }; put(col.sku, it.sku); put(col.name, it.name); put(col.unit, it.unit || ''); put(col.qty, String(it.qty));
      if (col.retail !== undefined && col.retail >= 0) { put(col.retail, String(it.price)); put(col.price, `=${ref(r, col.retail)}*(1-DISC)`); } else put(col.price, retailPrice(it.price));
      if (col.amount >= 0 && col.price >= 0 && !cells[key(r, col.amount)]?.v) put(col.amount, `=${ref(r, col.qty)}*${ref(r, col.price)}`);
      commit({ ...grid, cells });
      setSel({ r0: r, c0: col.qty, r1: r, c1: col.qty });
    },
  }), [g, sel, commit]);

  // ---- render ----
  const covered = useMemo(() => {
    const s = new Set<string>();
    g.merges.forEach((m) => { for (let r = m.r; r < m.r + m.rs; r++) for (let c = m.c; c < m.c + m.cs; c++) if (r !== m.r || c !== m.c) s.add(key(r, c)); });
    return s;
  }, [g.merges]);
  const colX = g.cols.reduce<number[]>((a, w) => [...a, a[a.length - 1] + w], [0]);
  const rowY = g.rows.reduce<number[]>((a, h) => [...a, a[a.length - 1] + h], [0]);
  const usedH = rowY[rowY.length - 1];
  const usedW = colX[colX.length - 1];
  const bw = (w?: number) => (w === 2 ? '0.6mm solid #000' : w === 1 ? '0.2mm solid #000' : undefined);
  const inSel = (r: number, c: number) => r >= n.rmin && r <= n.rmax && c >= n.cmin && c <= n.cmax;

  const cellsEls: JSX.Element[] = [];
  for (let r = 0; r < g.rows.length; r++) for (let c = 0; c < g.cols.length; c++) {
    const k = key(r, c); if (covered.has(k)) continue;
    const m = g.merges.find((x) => x.r === r && x.c === c);
    const cell = g.cells[k]; const s = cell?.s || {};
    const isF = cell?.v?.startsWith('=');
    const shown = cell ? (errs.has(k) ? '#ERR' : s.hz && isF && !get(r, c) ? '' : formatValue(cell.v, isF || (s.fmt && s.fmt !== 'text' && s.fmt !== 'dmy') ? (isF ? get(r, c) : parseNum(cell.v)) : null, s.fmt, s.dp)) : '';
    const isEdit = editing && editing.r === r && editing.c === c;
    cellsEls.push(
      <div key={k}
        onMouseDown={(e) => { if (isEdit) return; if (editing) finishEdit(); dragging.current = true; setSel(e.shiftKey ? { ...sel, r1: r, c1: c } : { r0: r, c0: c, r1: m ? r + m.rs - 1 : r, c1: m ? c + m.cs - 1 : c }); wrap.current?.focus(); }}
        onMouseEnter={() => dragging.current && setSel((x) => ({ ...x, r1: m ? r + m.rs - 1 : r, c1: m ? c + m.cs - 1 : c }))}
        onDoubleClick={() => startEdit()}
        style={{
          gridRow: `${r + 1} / span ${m?.rs || 1}`, gridColumn: `${c + 1} / span ${m?.cs || 1}`,
          borderTop: bw(s.bt), borderBottom: bw(s.bb), borderLeft: bw(s.bl), borderRight: bw(s.br),
          background: s.shade || undefined, color: s.color || (darkShade(s.shade) ? '#fff' : '#000'),
          fontWeight: s.b ? 700 : 400, fontStyle: s.i ? 'italic' : undefined, textDecoration: s.u ? 'underline' : undefined,
          fontSize: `${s.size || 9}pt`, fontFamily: s.font ? `'${s.font}', ${/times|georgia|garamond|cambria|serif/i.test(s.font) ? "'Noto Serif Khmer', Georgia, serif" : "'Kantumruy Pro', sans-serif"}` : undefined,
          display: 'flex', alignItems: s.va === 'top' ? 'flex-start' : s.va === 'bottom' ? 'flex-end' : 'center',
          justifyContent: s.ha === 'center' ? 'center' : s.ha === 'right' ? 'flex-end' : 'flex-start',
          textAlign: s.ha || 'left', padding: '0 1.2mm', overflow: 'hidden', position: 'relative', lineHeight: 1.2,
          whiteSpace: s.wrap ? 'pre-wrap' : 'pre', wordBreak: s.wrap ? 'break-word' : undefined, minWidth: 0, minHeight: 0,
        }}>
        {s.fmt === 'acct' && shown
          ? <span style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: '1mm' }}><span>{s.sym ?? '$'}</span><span>{shown}</span></span>
          : <span style={{ overflow: 'hidden', textOverflow: s.wrap ? undefined : 'clip', maxWidth: '100%' }}>{shown}</span>}
        {isEdit && (
          <textarea ref={taRef} value={editing!.draft} onChange={(e) => setEditing({ ...editing!, draft: e.target.value })}
            onBlur={() => finishEdit()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.altKey) { e.preventDefault(); finishEdit(1, 0); }
              else if (e.key === 'Tab') { e.preventDefault(); finishEdit(0, e.shiftKey ? -1 : 1); }
              else if (e.key === 'Escape') { e.preventDefault(); setEditing(null); wrap.current?.focus(); }
            }}
            className="no-print absolute inset-0 z-20 resize-none outline-none"
            style={{ font: 'inherit', fontSize: 'inherit', padding: '0.5mm 1.2mm', background: '#fff', color: '#000', boxShadow: '0 0 0 2px #2563eb', minHeight: '100%', minWidth: '100%', width: 'max-content' }} />
        )}
      </div>,
    );
  }

  const fmtSel = (f: Fmt) => setStyle({ fmt: f });
  const tb = 'h-7 min-w-7 px-1.5 rounded text-xs border border-line hover:bg-panel disabled:opacity-40';
  const on = (b?: boolean) => (b ? 'bg-fg text-bg hover:bg-fg' : '');
  const formula = editing ? editing.draft : active?.v || '';

  return (
    <div className="flex flex-col gap-2">
      {!readOnly && (
        <div className="no-print sticky top-0 z-30 bg-bg border border-line rounded-lg p-1.5 flex flex-wrap gap-1 items-center">
          <button className={tb} title="Undo (Ctrl+Z)" onClick={undo} disabled={!past.current.length}>↶</button>
          <button className={tb} title="Redo (Ctrl+Y)" onClick={redo} disabled={!future.current.length}>↷</button>
          <span className="w-px h-5 bg-line mx-0.5" />
          <select className="h-7 rounded border border-line bg-bg text-xs" value={st.font || 'Inter'} onChange={(e) => setStyle({ font: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select>
          <select className="h-7 rounded border border-line bg-bg text-xs" value={st.size || 9} onChange={(e) => setStyle({ size: +e.target.value })}>{SIZES.map((s) => <option key={s} value={s}>{s}pt</option>)}</select>
          <button className={cls(tb, 'font-bold', on(st.b))} onClick={() => toggle('b')} title="Bold">B</button>
          <button className={cls(tb, 'italic', on(st.i))} onClick={() => toggle('i')} title="Italic">I</button>
          <button className={cls(tb, 'underline', on(st.u))} onClick={() => toggle('u')} title="Underline">U</button>
          <span className="w-px h-5 bg-line mx-0.5" />
          {(['left', 'center', 'right'] as const).map((a) => <button key={a} className={cls(tb, on((st.ha || 'left') === a))} onClick={() => setStyle({ ha: a })} title={`Align ${a}`}>{a === 'left' ? '⇤' : a === 'center' ? '↔' : '⇥'}</button>)}
          {(['top', 'middle', 'bottom'] as const).map((a) => <button key={a} className={cls(tb, on((st.va || 'middle') === a))} onClick={() => setStyle({ va: a })} title={`Vertical ${a}`}>{a === 'top' ? '⤒' : a === 'middle' ? '↕' : '⤓'}</button>)}
          <button className={cls(tb, on(st.wrap))} onClick={() => toggle('wrap')} title="Wrap text">⤶ Wrap</button>
          <span className="w-px h-5 bg-line mx-0.5" />
          <select className="h-7 rounded border border-line bg-bg text-xs" value="" onChange={(e) => { borders(e.target.value); e.target.value = ''; }}>
            <option value="">Borders…</option><option value="none">None</option><option value="all">All thin</option><option value="all-thick">All thick</option>
            <option value="outline">Outline thin</option><option value="outline-thick">Outline thick</option><option value="top">Top only</option><option value="bottom">Bottom only</option>
            <option value="bottom-thick">Bottom thick</option><option value="left">Left only</option><option value="right">Right only</option>
          </select>
          <select className="h-7 rounded border border-line bg-bg text-xs" value={st.shade || ''} onChange={(e) => setStyle({ shade: e.target.value })}>{SHADES.map((s) => <option key={s.v} value={s.v}>Shade: {s.label}</option>)}</select>
          <select className="h-7 rounded border border-line bg-bg text-xs" value={st.fmt || 'text'} onChange={(e) => fmtSel(e.target.value as Fmt)}>
            <option value="text">Text</option><option value="num">Number</option><option value="usd">USD $</option><option value="khr">KHR ៛</option><option value="pct">%</option><option value="date">Date</option><option value="n2">0.00</option><option value="acct">$ accounting</option><option value="dmy">03-Dec-2026</option>
          </select>
          <span className="w-px h-5 bg-line mx-0.5" />
          <button className={tb} onClick={merge} title="Merge cells">Merge</button>
          <button className={tb} onClick={unmerge} title="Unmerge">Unmerge</button>
          <span className="w-px h-5 bg-line mx-0.5" />
          <button className={tb} onClick={() => { commit(insertRow(g, n.rmin)); }} title="Insert row above">+Row↑</button>
          <button className={tb} onClick={() => { commit(insertRow(g, n.rmax + 1)); }} title="Insert row below">+Row↓</button>
          <button className={tb} onClick={() => { commit(deleteRow(g, n.rmin)); setSel({ r0: clampR(n.rmin), c0: sel.c0, r1: clampR(n.rmin), c1: sel.c0 }); }} title="Delete row">−Row</button>
          <button className={tb} onClick={() => commit(insertCol(g, n.cmin))} title="Insert column left">+Col←</button>
          <button className={tb} onClick={() => commit(insertCol(g, n.cmax + 1))} title="Insert column right">+Col→</button>
          <button className={tb} onClick={() => { commit(deleteCol(g, n.cmin)); setSel({ r0: sel.r0, c0: 0, r1: sel.r0, c1: 0 }); }} title="Delete column">−Col</button>
          <span className="w-px h-5 bg-line mx-0.5" />
          {toolbarExtra}
          <span className="ml-auto flex items-center gap-1 text-xs">
            <button className={tb} onClick={() => setZoom(Math.max(0.4, +(zoom - 0.1).toFixed(1)))}>−</button>
            <span className="w-10 text-center">{Math.round(zoom * 100)}%</span>
            <button className={tb} onClick={() => setZoom(Math.min(2, +(zoom + 0.1).toFixed(1)))}>+</button>
          </span>
        </div>
      )}
      {!readOnly && (
        <div className="no-print flex items-center gap-2 text-xs">
          <span className="w-16 h-7 grid place-items-center rounded border border-line font-mono">{ref(n.rmin, n.cmin)}{(n.rmax !== n.rmin || n.cmax !== n.cmin) && ':' + ref(n.rmax, n.cmax)}</span>
          <span className="text-muted italic">fx</span>
          <input className="flex-1 h-7 rounded border border-line bg-bg px-2 font-mono outline-none focus:border-fg" value={formula}
            onFocus={() => !editing && setEditing({ r: sel.r0, c: sel.c0, draft: active?.v || '' })}
            onChange={(e) => setEditing({ r: editing?.r ?? sel.r0, c: editing?.c ?? sel.c0, draft: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); finishEdit(1, 0); } if (e.key === 'Escape') { setEditing(null); wrap.current?.focus(); } }}
            onBlur={() => editing && finishEdit()} placeholder="Value or formula, e.g. =SUM(G12:G25) or =G30*RATE" />
          {usedH > 297 - 2 * g.margin + 0.5 && <span className="text-bad">Content taller than A4 ({usedH.toFixed(0)} mm)</span>}
          {Math.abs(usedW - (210 - 2 * g.margin)) > 1 && <span className="text-warn">Width {usedW.toFixed(0)} / {210 - 2 * g.margin} mm</span>}
        </div>
      )}

      <div ref={wrap} tabIndex={0} onKeyDown={onKey} onMouseUp={() => (dragging.current = false)} onMouseLeave={() => (dragging.current = false)}
        onPaste={(e) => { if (editing) return; e.preventDefault(); paste(e.clipboardData.getData('text/plain')); }}
        className="outline-none overflow-auto bg-panel rounded-lg p-4 sm:p-8 print-root">
        <div className="print-zoom mx-auto" style={{ width: `${210 * zoom}mm`, height: `${297 * zoom}mm` }}>
          <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left', width: '210mm' }} className="print-zoom-inner">
            <div ref={(el) => { (page as any).current = el; if (typeof pageRef === 'function') pageRef(el); else if (pageRef) (pageRef as any).current = el; }}
              className="paper shadow-lg relative select-none" style={{ width: '210mm', height: '297mm', padding: `${g.margin}mm`, boxSizing: 'border-box', overflow: 'hidden' }}>
              <div style={{ display: 'grid', gridTemplateColumns: g.cols.map((w) => `${w}mm`).join(' '), gridTemplateRows: g.rows.map((h) => `${h}mm`).join(' '), position: 'relative' }}>
                {cellsEls}
                {/* selection overlay */}
                <div className="no-print pointer-events-none absolute z-10" style={{
                  left: `${colX[n.cmin]}mm`, top: `${rowY[n.rmin]}mm`, width: `${colX[n.cmax + 1] - colX[n.cmin]}mm`, height: `${rowY[n.rmax + 1] - rowY[n.rmin]}mm`,
                  boxShadow: '0 0 0 2px #2563eb', background: n.rmax !== n.rmin || n.cmax !== n.cmin ? 'rgba(37,99,235,0.08)' : undefined,
                }} />
                {!readOnly && g.cols.map((_, i) => (
                  <div key={'cr' + i} className="no-print absolute z-20 cursor-col-resize hover:bg-blue-500/40" title="Drag to resize column"
                    onMouseDown={(e) => startResize(e, 'col', i)}
                    style={{ left: `calc(${colX[i + 1]}mm - 1.5px)`, top: `-${g.margin}mm`, width: 3, height: `${g.margin - 1}mm`, background: 'rgba(0,0,0,0.15)' }} />
                ))}
                {!readOnly && g.rows.map((_, i) => (
                  <div key={'rr' + i} className="no-print absolute z-20 cursor-row-resize hover:bg-blue-500/40" title="Drag to resize row"
                    onMouseDown={(e) => startResize(e, 'row', i)}
                    style={{ top: `calc(${rowY[i + 1]}mm - 1.5px)`, left: `-${g.margin}mm`, height: 3, width: `${g.margin - 1}mm`, background: 'rgba(0,0,0,0.15)' }} />
                ))}
              </div>
              {/* faint grid guides on screen only */}
              {!readOnly && <div className="no-print pointer-events-none absolute" style={{ left: `${g.margin}mm`, top: `${g.margin}mm`, width: `${usedW}mm`, height: `${usedH}mm`,
                backgroundImage: [...colX.slice(1, -1).map((x) => `linear-gradient(to right, transparent calc(${x}mm - 0.5px), rgba(0,0,0,0.06) calc(${x}mm - 0.5px), rgba(0,0,0,0.06) calc(${x}mm + 0.5px), transparent calc(${x}mm + 0.5px))`)].join(',') || undefined }} />}
            </div>
          </div>
        </div>
      </div>
      {!readOnly && <p className="no-print text-xs text-muted">Click a cell and type · Enter/F2 edit · Tab/arrows move · Shift+click/drag to select · Ctrl+C/X/V, Ctrl+Z/Y, Ctrl+B/I/U · drag the gray marks in the page margin to resize columns/rows · formulas: =E12*F12, =SUM(G12:G25), RATE = exchange rate.</p>}
    </div>
  );
});
