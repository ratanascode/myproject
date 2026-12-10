import { cloneCanvas, createCanvas, ctx2d, fitSize } from '../engine/image'
import type { Layer } from '../editor/types'
import { boxBlur } from './blur'
import { stretch } from './client'

/** A brush stroke in base-image pixels. */
export type Stroke = { points: number[]; size: number; erase: boolean }

function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[], k: number, grow = 1) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#fff'
  ctx.fillStyle = '#fff'
  for (const s of strokes) {
    ctx.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'
    const width = s.size * k * (s.erase ? 1 : grow)
    const p = s.points
    if (p.length <= 2) {
      ctx.beginPath()
      ctx.arc(p[0] * k, p[1] * k, width / 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(p[0] * k, p[1] * k)
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * k, p[i + 1] * k)
    ctx.stroke()
  }
  ctx.globalCompositeOperation = 'source-over'
}

/** Black-and-white mask for the eraser model: white = remove. */
export function eraseMask(strokes: Stroke[], baseW: number, w: number, h: number) {
  const k = w / baseW
  const paint = createCanvas(w, h)
  drawStrokes(ctx2d(paint), strokes, k, 1.1)
  const out = createCanvas(w, h)
  const o = ctx2d(out)
  o.fillStyle = '#000'
  o.fillRect(0, 0, w, h)
  o.drawImage(paint, 0, 0)
  paint.width = 0
  return out
}

/** A soft-edged version of the strokes (alpha), small; scale it up when drawing. */
function featherMask(strokes: Stroke[], baseW: number, baseH: number) {
  const { w, h } = fitSize(baseW, baseH, 1024)
  const c = createCanvas(w, h)
  const ctx = ctx2d(c)
  drawStrokes(ctx, strokes, w / baseW, 1.25)
  const img = ctx.getImageData(0, 0, w, h)
  const a = new Float32Array(w * h)
  for (let i = 0; i < a.length; i++) a[i] = img.data[i * 4 + 3]
  boxBlur(a, w, h, 1, Math.max(1, 0.006 * Math.max(w, h)))
  for (let i = 0; i < a.length; i++) {
    const j = i * 4
    img.data[j] = img.data[j + 1] = img.data[j + 2] = 255
    img.data[j + 3] = a[i]
  }
  ctx.putImageData(img, 0, 0)
  return c
}

/** Put the model's result back only where the person painted, keeping full detail everywhere else. */
export function blendErase(full: HTMLCanvasElement, result: HTMLCanvasElement, strokes: Stroke[]) {
  const w = full.width
  const h = full.height
  const mask = featherMask(strokes, w, h)
  const patch = cloneCanvas(stretch(result, w, h))
  const p = ctx2d(patch)
  p.globalCompositeOperation = 'destination-in'
  p.imageSmoothingQuality = 'high'
  p.drawImage(mask, 0, 0, w, h)
  const out = cloneCanvas(full)
  ctx2d(out).drawImage(patch, 0, 0)
  patch.width = 0
  mask.width = 0
  return out
}

export type Sides = { left: number; right: number; top: number; bottom: number }

export const EXTEND_TARGETS = [
  { id: '1:1', label: 'Square', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: 'zoom', label: 'Zoom out', ratio: 0 },
] as const
export type ExtendTarget = (typeof EXTEND_TARGETS)[number]['id']

/** How many pixels to add on each side to reach a shape. Null when the photo already has it. */
export function extendSides(w: number, h: number, target: ExtendTarget): Sides | null {
  const t = EXTEND_TARGETS.find((x) => x.id === target)!
  if (!t.ratio) {
    const x = Math.round(w * 0.25)
    const y = Math.round(h * 0.25)
    return { left: x, right: x, top: y, bottom: y }
  }
  const r = w / h
  if (Math.abs(r - t.ratio) / t.ratio < 0.02) return null
  if (r < t.ratio) {
    const add = Math.round(h * t.ratio) - w
    const left = Math.floor(add / 2)
    return { left, right: add - left, top: 0, bottom: 0 }
  }
  const add = Math.round(w / t.ratio) - h
  const top = Math.floor(add / 2)
  return { left: 0, right: 0, top, bottom: add - top }
}

let stripes: HTMLCanvasElement | null = null
function stripePattern() {
  if (!stripes) {
    stripes = createCanvas(14, 14)
    const s = ctx2d(stripes)
    s.fillStyle = '#e8ecff'
    s.fillRect(0, 0, 14, 14)
    s.strokeStyle = '#c9d2ff'
    s.lineWidth = 3
    s.beginPath()
    s.moveTo(-2, 16)
    s.lineTo(16, -2)
    s.moveTo(-2, 2)
    s.lineTo(2, -2)
    s.moveTo(12, 16)
    s.lineTo(16, 12)
    s.stroke()
  }
  return stripes
}

/** Preview of the new frame: the photo with striped areas where AI will fill in. */
export function extendPreview(photo: HTMLCanvasElement, baseW: number, sides: Sides) {
  const k = photo.width / baseW
  const w = Math.round((baseW + sides.left + sides.right) * k)
  const h = Math.round((photo.height / k + sides.top + sides.bottom) * k)
  const c = createCanvas(w, h)
  const ctx = ctx2d(c)
  ctx.fillStyle = ctx.createPattern(stripePattern(), 'repeat')!
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(photo, Math.round(sides.left * k), Math.round(sides.top * k))
  return c
}

/**
 * Place the original, full-resolution photo inside the model's extended image, fading its edges
 * into the generated areas so there is no seam.
 */
export function blendExtend(full: HTMLCanvasElement, result: HTMLCanvasElement, sides: Sides, maxPixels: number, maxSide: number) {
  const fw = full.width + sides.left + sides.right
  const fh = full.height + sides.top + sides.bottom
  const f = Math.min(1, Math.sqrt(maxPixels / (fw * fh)), maxSide / Math.max(fw, fh))
  const W = Math.round(fw * f)
  const H = Math.round(fh * f)
  const out = cloneCanvas(stretch(result, W, H))
  const pw = Math.round(full.width * f)
  const ph = Math.round(full.height * f)
  const photo = f === 1 ? cloneCanvas(full) : cloneCanvas(stretch(full, pw, ph))
  const ctx = ctx2d(photo)
  const fade = Math.max(6, Math.round(Math.min(pw, ph) * 0.025))
  ctx.globalCompositeOperation = 'destination-out'
  const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0, 'rgba(0,0,0,1)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(rx, ry, rw, rh)
  }
  if (sides.left) edge(0, 0, fade, 0, 0, 0, fade, ph)
  if (sides.right) edge(pw, 0, pw - fade, 0, pw - fade, 0, fade, ph)
  if (sides.top) edge(0, 0, 0, fade, 0, 0, pw, fade)
  if (sides.bottom) edge(0, ph, 0, ph - fade, 0, ph - fade, pw, fade)
  ctx2d(out).drawImage(photo, Math.round(sides.left * f), Math.round(sides.top * f))
  photo.width = 0
  return { canvas: out, scale: f }
}

/** Move and scale text and stickers along with the photo. */
export function remapLayers(layers: Layer[], scale: number, dx = 0, dy = 0): Layer[] {
  return layers.map((l) => ({ ...l, x: (l.x + dx) * scale, y: (l.y + dy) * scale, scale: l.scale * scale }))
}
