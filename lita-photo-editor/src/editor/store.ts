import { create } from 'zustand'
import { ZERO_ADJUST } from '../engine/gl'
import { releaseRaster, type Raster } from '../engine/image'
import type { Doc, Layer, ToolId } from './types'

const HISTORY_LIMIT = 40

type EditorState = {
  doc: Doc | null
  /** The photo as first opened, for before/after compare. */
  original: Raster | null
  past: Doc[]
  future: Doc[]
  /** Doc snapshot taken when a gesture (slider drag, layer drag) started. */
  pending: Doc | null
  tool: ToolId
  selectedId: string | null
  comparing: boolean
  /** Non-null while a long task runs; shown as an overlay with progress. */
  busy: { label: string; progress?: number; onCancel?: () => void } | null
  /**
   * A temporary preview image shown instead of the base (e.g. a portrait retouch before Apply).
   * `frame` places it in base-image pixels when it covers a different area (Extend photo).
   */
  override: { canvas: HTMLCanvasElement; key: string; frame?: { x: number; y: number; w: number; h: number } } | null

  open: (base: Raster) => void
  setTool: (t: ToolId) => void
  select: (id: string | null) => void
  setComparing: (v: boolean) => void
  setBusy: (b: EditorState['busy']) => void
  setOverride: (o: EditorState['override']) => void
  /** Change the doc without creating an undo step (inside a gesture). */
  update: (fn: (d: Doc) => Doc) => void
  begin: () => void
  end: () => void
  /** A single undoable change. */
  commit: (fn: (d: Doc) => Doc) => void
  updateLayer: (id: string, patch: Partial<Layer>, commit?: boolean) => void
  undo: () => void
  redo: () => void
  close: () => void
}

function rastersOf(docs: Array<Doc | null | undefined>, extra: Array<Raster | null>) {
  const set = new Set<Raster>()
  for (const d of docs) if (d) set.add(d.base)
  for (const r of extra) if (r) set.add(r)
  return set
}

/** Free bitmaps no longer reachable from any history entry. */
function releaseDropped(before: Set<Raster>, after: Set<Raster>) {
  for (const r of before) if (!after.has(r)) releaseRaster(r)
}

export const useEditor = create<EditorState>((set, get) => {
  const replaceHistory = (next: Partial<EditorState>) => {
    const s = get()
    const before = rastersOf([s.doc, s.pending, ...s.past, ...s.future], [s.original])
    set(next)
    const n = get()
    const after = rastersOf([n.doc, n.pending, ...n.past, ...n.future], [n.original])
    releaseDropped(before, after)
  }

  return {
    doc: null,
    original: null,
    past: [],
    future: [],
    pending: null,
    tool: 'adjust',
    selectedId: null,
    comparing: false,
    busy: null,
    override: null,

    open: (base) =>
      replaceHistory({
        doc: { base, adjust: { ...ZERO_ADJUST }, filterId: 'none', filterAmt: 80, layers: [] },
        original: base,
        past: [],
        future: [],
        pending: null,
        selectedId: null,
        override: null,
      }),

    close: () => replaceHistory({ doc: null, original: null, past: [], future: [], pending: null, selectedId: null }),

    setTool: (tool) => set({ tool }),
    select: (selectedId) => set({ selectedId }),
    setComparing: (comparing) => set({ comparing }),
    setBusy: (busy) => set({ busy }),
    setOverride: (override) => set({ override }),

    update: (fn) => {
      const d = get().doc
      if (d) set({ doc: fn(d) })
    },

    begin: () => {
      const s = get()
      if (!s.pending && s.doc) set({ pending: s.doc })
    },

    end: () => {
      const s = get()
      if (!s.pending) return
      if (s.pending === s.doc) {
        set({ pending: null })
        return
      }
      const past = [...s.past, s.pending].slice(-HISTORY_LIMIT)
      replaceHistory({ past, future: [], pending: null })
    },

    commit: (fn) => {
      const s = get()
      if (!s.doc) return
      const next = fn(s.doc)
      if (next === s.doc) return
      const past = [...s.past, s.pending ?? s.doc].slice(-HISTORY_LIMIT)
      replaceHistory({ doc: next, past, future: [], pending: null })
    },

    updateLayer: (id, patch, commit = true) => {
      const fn = (d: Doc): Doc => ({
        ...d,
        layers: d.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)),
      })
      if (commit) get().commit(fn)
      else get().update(fn)
    },

    undo: () => {
      const s = get()
      if (!s.doc || !s.past.length) return
      const prev = s.past[s.past.length - 1]
      const selectedId = prev.layers.some((l) => l.id === s.selectedId) ? s.selectedId : null
      set({ doc: prev, past: s.past.slice(0, -1), future: [s.doc, ...s.future], pending: null, selectedId })
    },

    redo: () => {
      const s = get()
      if (!s.doc || !s.future.length) return
      const next = s.future[0]
      const selectedId = next.layers.some((l) => l.id === s.selectedId) ? s.selectedId : null
      set({ doc: next, past: [...s.past, s.doc], future: s.future.slice(1), pending: null, selectedId })
    },
  }
})
