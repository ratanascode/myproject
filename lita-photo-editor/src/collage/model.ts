import { create } from 'zustand'
import { createCanvas, ctx2d, fitSize, makeRaster, type Raster } from '../engine/image'

/** Cell rect [x, y, w, h] on a unit square. */
export type Cell = [number, number, number, number]
export type Template = { id: string; cells: Cell[] }

const t = 1 / 3
export const TEMPLATES: Template[] = [
  { id: '2-cols', cells: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] },
  { id: '2-rows', cells: [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] },
  { id: '2-big', cells: [[0, 0, 0.62, 1], [0.62, 0, 0.38, 1]] },
  { id: '3-cols', cells: [[0, 0, t, 1], [t, 0, t, 1], [2 * t, 0, t, 1]] },
  { id: '3-rows', cells: [[0, 0, 1, t], [0, t, 1, t], [0, 2 * t, 1, t]] },
  { id: '3-left', cells: [[0, 0, 0.6, 1], [0.6, 0, 0.4, 0.5], [0.6, 0.5, 0.4, 0.5]] },
  { id: '3-top', cells: [[0, 0, 1, 0.6], [0, 0.6, 0.5, 0.4], [0.5, 0.6, 0.5, 0.4]] },
  { id: '4-grid', cells: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
  { id: '4-top', cells: [[0, 0, 1, 0.62], [0, 0.62, t, 0.38], [t, 0.62, t, 0.38], [2 * t, 0.62, t, 0.38]] },
  { id: '4-left', cells: [[0, 0, 0.62, 1], [0.62, 0, 0.38, t], [0.62, t, 0.38, t], [0.62, 2 * t, 0.38, t]] },
  { id: '4-cols', cells: [[0, 0, 0.25, 1], [0.25, 0, 0.25, 1], [0.5, 0, 0.25, 1], [0.75, 0, 0.25, 1]] },
  { id: '5-2-3', cells: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, t, 0.5], [t, 0.5, t, 0.5], [2 * t, 0.5, t, 0.5]] },
  { id: '5-3-2', cells: [[0, 0, t, 0.5], [t, 0, t, 0.5], [2 * t, 0, t, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
  { id: '5-left', cells: [[0, 0, 0.5, 1], [0.5, 0, 0.25, 0.5], [0.75, 0, 0.25, 0.5], [0.5, 0.5, 0.25, 0.5], [0.75, 0.5, 0.25, 0.5]] },
  { id: '6-2x3', cells: [[0, 0, 0.5, t], [0.5, 0, 0.5, t], [0, t, 0.5, t], [0.5, t, 0.5, t], [0, 2 * t, 0.5, t], [0.5, 2 * t, 0.5, t]] },
  { id: '6-3x2', cells: [[0, 0, t, 0.5], [t, 0, t, 0.5], [2 * t, 0, t, 0.5], [0, 0.5, t, 0.5], [t, 0.5, t, 0.5], [2 * t, 0.5, t, 0.5]] },
  {
    id: '6-big',
    cells: [[0, 0, 2 * t, 2 * t], [2 * t, 0, t, t], [2 * t, t, t, t], [0, 2 * t, t, t], [t, 2 * t, t, t], [2 * t, 2 * t, t, t]],
  },
]
export const TEMPLATE_BY_ID: Record<string, Template> = Object.fromEntries(TEMPLATES.map((x) => [x.id, x]))
export const templatesFor = (n: number) => TEMPLATES.filter((x) => x.cells.length === n)

export type CollageAspect = '1:1' | '4:5' | '3:4' | '9:16' | '16:9'
export const COLLAGE_ASPECTS: Array<{ id: CollageAspect; ratio: number }> = [
  { id: '1:1', ratio: 1 },
  { id: '4:5', ratio: 4 / 5 },
  { id: '3:4', ratio: 3 / 4 },
  { id: '9:16', ratio: 9 / 16 },
  { id: '16:9', ratio: 16 / 9 },
]

export type Slot = { photo: Raster | null; zoom: number; ox: number; oy: number }
export type Collage = {
  templateId: string
  aspect: CollageAspect
  /** Outer border, spacing and corner radius in thousandths of the short side. */
  border: number
  gap: number
  radius: number
  bg: string
  slots: Slot[]
}

export const MAX_PHOTOS = 6
const emptySlot = (): Slot => ({ photo: null, zoom: 1, ox: 0, oy: 0 })

export function newCollage(): Collage {
  return { templateId: '2-cols', aspect: '4:5', border: 24, gap: 18, radius: 12, bg: '#FFFFFF', slots: Array.from({ length: MAX_PHOTOS }, emptySlot) }
}

export const COLLAGE_LONG_SIDE = 2400
/** Photos inside a collage never need more pixels than this. */
export const COLLAGE_PHOTO_MAX = 2400

export function collageSize(aspect: CollageAspect, long = COLLAGE_LONG_SIDE) {
  const r = COLLAGE_ASPECTS.find((a) => a.id === aspect)!.ratio
  return r >= 1 ? { w: long, h: Math.round(long / r) } : { w: Math.round(long * r), h: long }
}

export function cellRects(c: Collage, W: number, H: number) {
  const short = Math.min(W, H)
  const b = (c.border / 1000) * short
  const g = (c.gap / 1000) * short
  const cw = W - 2 * b
  const ch = H - 2 * b
  const e = 1e-3
  return TEMPLATE_BY_ID[c.templateId].cells.map(([x, y, w, h]) => {
    const x0 = b + x * cw + (x > e ? g / 2 : 0)
    const y0 = b + y * ch + (y > e ? g / 2 : 0)
    const x1 = b + (x + w) * cw - (x + w < 1 - e ? g / 2 : 0)
    const y1 = b + (y + h) * ch - (y + h < 1 - e ? g / 2 : 0)
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }
  })
}

/** Where a photo sits inside a cell (cover fit, then zoom and pan). */
export function photoPlacement(s: Slot, cell: { x: number; y: number; w: number; h: number }) {
  const p = s.photo!
  const k = Math.max(cell.w / p.w, cell.h / p.h) * s.zoom
  const dw = p.w * k
  const dh = p.h * k
  const maxX = (dw - cell.w) / 2
  const maxY = (dh - cell.h) / 2
  return { x: cell.x + (cell.w - dw) / 2 - s.ox * maxX, y: cell.y + (cell.h - dh) / 2 - s.oy * maxY, w: dw, h: dh, maxX, maxY }
}

export function drawCollage(ctx: CanvasRenderingContext2D, c: Collage, W: number, H: number, opts: { full: boolean; placeholders: boolean }) {
  ctx.save()
  ctx.fillStyle = c.bg
  ctx.fillRect(0, 0, W, H)
  const r = (c.radius / 1000) * Math.min(W, H)
  cellRects(c, W, H).forEach((cell, i) => {
    const s = c.slots[i]
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(cell.x, cell.y, cell.w, cell.h, Math.min(r, cell.w / 2, cell.h / 2))
    ctx.clip()
    if (s?.photo) {
      const p = photoPlacement(s, cell)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(opts.full ? s.photo.full : s.photo.preview, p.x, p.y, p.w, p.h)
    } else if (opts.placeholders) {
      ctx.fillStyle = '#E9ECF3'
      ctx.fillRect(cell.x, cell.y, cell.w, cell.h)
      const m = Math.min(cell.w, cell.h) * 0.12
      ctx.strokeStyle = '#8A90A6'
      ctx.lineWidth = Math.max(2, m * 0.18)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(cell.x + cell.w / 2 - m / 2, cell.y + cell.h / 2)
      ctx.lineTo(cell.x + cell.w / 2 + m / 2, cell.y + cell.h / 2)
      ctx.moveTo(cell.x + cell.w / 2, cell.y + cell.h / 2 - m / 2)
      ctx.lineTo(cell.x + cell.w / 2, cell.y + cell.h / 2 + m / 2)
      ctx.stroke()
    }
    ctx.restore()
  })
  ctx.restore()
}

export function renderCollage(c: Collage) {
  const { w, h } = collageSize(c.aspect)
  const out = createCanvas(w, h)
  drawCollage(ctx2d(out), c, w, h, { full: true, placeholders: false })
  return out
}

export function photoRaster(canvas: HTMLCanvasElement) {
  const { w, h } = fitSize(canvas.width, canvas.height, COLLAGE_PHOTO_MAX)
  if (w === canvas.width) return makeRaster(canvas)
  const small = createCanvas(w, h)
  const ctx = ctx2d(small)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, w, h)
  canvas.width = 0
  return makeRaster(small)
}

/* ---------------- store with undo ---------------- */

type State = {
  doc: Collage
  past: Collage[]
  future: Collage[]
  pending: Collage | null
  selected: number | null
  begin: () => void
  end: () => void
  update: (fn: (c: Collage) => Collage) => void
  commit: (fn: (c: Collage) => Collage) => void
  undo: () => void
  redo: () => void
  select: (i: number | null) => void
  /** Put photos into empty slots (or the given slot first) and pick a fitting layout. */
  addPhotos: (photos: Raster[], at?: number) => void
  reset: () => void
}

export function photoCount(c: Collage) {
  return c.slots.filter((s) => s.photo).length
}

export const useCollage = create<State>((set, get) => ({
  doc: newCollage(),
  past: [],
  future: [],
  pending: null,
  selected: null,
  begin: () => {
    if (!get().pending) set({ pending: get().doc })
  },
  end: () => {
    const { pending, doc, past } = get()
    if (!pending) return
    set(pending === doc ? { pending: null } : { past: [...past, pending].slice(-40), future: [], pending: null })
  },
  update: (fn) => set({ doc: fn(get().doc) }),
  commit: (fn) => {
    const { doc, past, pending } = get()
    const next = fn(doc)
    if (next === doc) return
    set({ doc: next, past: [...past, pending ?? doc].slice(-40), future: [], pending: null })
  },
  undo: () => {
    const { past, doc, future } = get()
    if (!past.length) return
    set({ doc: past[past.length - 1], past: past.slice(0, -1), future: [doc, ...future], pending: null })
  },
  redo: () => {
    const { past, doc, future } = get()
    if (!future.length) return
    set({ doc: future[0], past: [...past, doc], future: future.slice(1), pending: null })
  },
  select: (selected) => set({ selected }),
  addPhotos: (photos, at) =>
    get().commit((c) => {
      const slots = c.slots.map((s) => ({ ...s }))
      const queue = [...photos]
      if (at !== undefined && queue.length) slots[at] = { photo: queue.shift()!, zoom: 1, ox: 0, oy: 0 }
      const cells = TEMPLATE_BY_ID[c.templateId].cells.length
      // Fill visible empty cells first, then any empty slot.
      for (let i = 0; i < MAX_PHOTOS && queue.length; i++) if (i < cells && !slots[i].photo) slots[i] = { photo: queue.shift()!, zoom: 1, ox: 0, oy: 0 }
      for (let i = 0; i < MAX_PHOTOS && queue.length; i++) if (!slots[i].photo) slots[i] = { photo: queue.shift()!, zoom: 1, ox: 0, oy: 0 }
      // Compact so photos come first, then match the layout to the count.
      const filled = slots.filter((s) => s.photo)
      const compact = [...filled, ...slots.filter((s) => !s.photo)]
      const n = Math.max(2, Math.min(MAX_PHOTOS, filled.length))
      const templateId = TEMPLATE_BY_ID[c.templateId].cells.length >= filled.length && at !== undefined ? c.templateId : templatesFor(n)[0].id
      return { ...c, slots: at !== undefined ? slots : compact, templateId }
    }),
  reset: () => set({ doc: newCollage(), past: [], future: [], pending: null, selected: null }),
}))
