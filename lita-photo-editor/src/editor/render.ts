import Konva from 'konva'
import { FILTER_BY_ID, FILTERS } from '../engine/filters'
import { isIdentity, sharedRenderer, type RenderParams } from '../engine/gl'
import { canvasToBlob, cloneCanvas, createCanvas, ctx2d } from '../engine/image'
import { loadFonts } from './fonts'
import { createNode } from './layerNodes'
import type { Doc, Layer } from './types'

export function paramsOf(doc: Pick<Doc, 'adjust' | 'filterId' | 'filterAmt'>): RenderParams {
  return { adjust: doc.adjust, filter: FILTER_BY_ID[doc.filterId] ?? null, amount: doc.filterAmt / 100 }
}

/** Run the adjust/filter pipeline over a full-size image in GPU-sized tiles. */
export function renderPixels(src: HTMLCanvasElement, params: RenderParams): HTMLCanvasElement {
  if (isIdentity(params)) return cloneCanvas(src)
  const r = sharedRenderer()
  const W = src.width
  const H = src.height
  const out = createCanvas(W, H)
  const octx = ctx2d(out)
  const T = Math.min(r.maxTexture, 4096)
  if (W <= T && H <= T) {
    r.setSource(src)
    r.render(params)
    octx.drawImage(r.canvas, 0, 0)
    return out
  }
  const pad = Math.ceil(Math.max(W, H) / 1400) + 2
  const step = T - 2 * pad
  const tile = createCanvas(1, 1)
  const tctx = ctx2d(tile)
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const tw = Math.min(step, W - x)
      const th = Math.min(step, H - y)
      const rx = Math.max(0, x - pad)
      const ry = Math.max(0, y - pad)
      const rw = Math.min(W, x + tw + pad) - rx
      const rh = Math.min(H, y + th + pad) - ry
      tile.width = rw
      tile.height = rh
      tctx.drawImage(src, rx, ry, rw, rh, 0, 0, rw, rh)
      r.setSource(tile)
      r.render(params, [rx, ry], [W, H])
      octx.drawImage(r.canvas, x - rx, y - ry, tw, th, x, y, tw, th)
    }
  }
  tile.width = 0
  return out
}

/** Draw text and sticker layers onto a canvas whose pixels match the layer coordinates. */
export async function drawLayers(target: HTMLCanvasElement, layers: Layer[]) {
  if (!layers.length) return
  await loadFonts()
  const stage = new Konva.Stage({ container: document.createElement('div'), width: target.width, height: target.height })
  const layer = new Konva.Layer()
  stage.add(layer)
  for (const l of layers) layer.add((await createNode(l)) as Konva.Shape)
  const c = layer.toCanvas({ pixelRatio: 1, x: 0, y: 0, width: target.width, height: target.height })
  ctx2d(target).drawImage(c, 0, 0)
  stage.destroy()
}

/** The finished photo at full resolution. */
export async function renderDoc(doc: Doc) {
  const out = renderPixels(doc.base.full, paramsOf(doc))
  await drawLayers(out, doc.layers)
  return out
}

/** Small square previews of every filter on the given image. */
export function filterThumbs(src: HTMLCanvasElement, size = 132): Record<string, string> {
  const s = Math.min(src.width, src.height)
  const tmp = createCanvas(size, size)
  const t = ctx2d(tmp)
  t.imageSmoothingQuality = 'high'
  t.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, size, size)
  const r = sharedRenderer()
  r.setSource(tmp)
  const out: Record<string, string> = {}
  const copy = createCanvas(size, size)
  const cctx = ctx2d(copy)
  for (const f of FILTERS) {
    r.render({ adjust: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, sharpness: 0, vignette: 0 }, filter: f, amount: 1 })
    cctx.clearRect(0, 0, size, size)
    cctx.drawImage(r.canvas, 0, 0)
    out[f.id] = copy.toDataURL('image/jpeg', 0.82)
  }
  return out
}

export type SaveFormat = 'jpeg' | 'png'

export async function encode(canvas: HTMLCanvasElement, format: SaveFormat, quality = 0.92) {
  if (format === 'jpeg') {
    // JPG has no transparency: put the photo on white.
    const flat = createCanvas(canvas.width, canvas.height)
    const ctx = ctx2d(flat)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, flat.width, flat.height)
    ctx.drawImage(canvas, 0, 0)
    const blob = await canvasToBlob(flat, 'image/jpeg', quality)
    flat.width = 0
    return blob
  }
  return canvasToBlob(canvas, 'image/png')
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export function canShareFiles() {
  try {
    const f = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })
    return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [f] })
  } catch {
    return false
  }
}

export function fileName(format: SaveFormat) {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `lita-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${format === 'jpeg' ? 'jpg' : 'png'}`
}
