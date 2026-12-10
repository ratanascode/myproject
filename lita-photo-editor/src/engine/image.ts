/** A bitmap the editor works on: the full-resolution pixels plus a screen-sized copy. */
export type Raster = {
  id: string
  full: HTMLCanvasElement
  preview: HTMLCanvasElement
  w: number
  h: number
}

/** An error whose message is safe and helpful to show to people. */
export class FriendlyError extends Error {}

export const PREVIEW_MAX = 1600

const isIOS = typeof navigator !== 'undefined' && /iP(hone|ad|od)/.test(navigator.userAgent)
/** iOS Safari refuses canvases above ~16.7 megapixels. */
export const MAX_PIXELS = isIOS ? 16_000_000 : 40_000_000
export const MAX_SIDE = 8192

let seq = 0
export const uid = (p = 'r') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`

export function createCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

export function ctx2d(c: HTMLCanvasElement) {
  const ctx = c.getContext('2d')
  if (!ctx) throw new FriendlyError('Your browser ran out of memory for this photo. Close other tabs and try again.')
  return ctx
}

/** Fit (w,h) inside a size limit, keeping the aspect ratio. */
export function fitSize(w: number, h: number, maxSide: number, maxPixels = Infinity) {
  let s = Math.min(1, maxSide / Math.max(w, h))
  if (w * h * s * s > maxPixels) s = Math.sqrt(maxPixels / (w * h))
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) }
}

/** High-quality downscale by halving steps, then one final resample. */
export function resample(src: CanvasImageSource & { width: number; height: number }, w: number, h: number) {
  let cur: CanvasImageSource = src
  let cw = src.width
  let ch = src.height
  while (cw / 2 >= w * 1.05 && ch / 2 >= h * 1.05) {
    const nw = Math.round(cw / 2)
    const nh = Math.round(ch / 2)
    const tmp = createCanvas(nw, nh)
    const t = ctx2d(tmp)
    t.imageSmoothingQuality = 'high'
    t.drawImage(cur, 0, 0, nw, nh)
    cur = tmp
    cw = nw
    ch = nh
  }
  const out = createCanvas(w, h)
  const o = ctx2d(out)
  o.imageSmoothingQuality = 'high'
  o.drawImage(cur, 0, 0, w, h)
  return out
}

export function makeRaster(full: HTMLCanvasElement): Raster {
  const p = fitSize(full.width, full.height, PREVIEW_MAX)
  const preview = p.w === full.width && p.h === full.height ? full : resample(full, p.w, p.h)
  return { id: uid(), full, preview, w: full.width, h: full.height }
}

/** Free a raster's pixel memory (important on phones). */
export function releaseRaster(r: Raster) {
  if (r.preview !== r.full) {
    r.preview.width = 0
    r.preview.height = 0
  }
  r.full.width = 0
  r.full.height = 0
}

async function decodeToSource(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' })
    } catch {
      /* fall through to <img> decoding */
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Decode a photo file into a canvas, respecting EXIF rotation and memory limits. */
export async function decodeImage(blob: Blob, name = ''): Promise<HTMLCanvasElement> {
  const lower = `${name} ${blob.type}`.toLowerCase()
  if (blob.type && !blob.type.startsWith('image/')) {
    throw new FriendlyError('That file isn’t a photo. Choose a JPG, PNG or WebP image.')
  }
  let src: ImageBitmap | HTMLImageElement
  try {
    src = await decodeToSource(blob)
  } catch {
    if (lower.includes('heic') || lower.includes('heif')) {
      throw new FriendlyError(
        'This browser can’t open HEIC photos. On iPhone, open the photo in Safari, or set Camera › Formats to “Most Compatible”, then try again.',
      )
    }
    throw new FriendlyError('This photo couldn’t be opened. It may be damaged or in an unsupported format — try a JPG or PNG.')
  }
  const sw = 'naturalWidth' in src ? src.naturalWidth : src.width
  const sh = 'naturalHeight' in src ? src.naturalHeight : src.height
  if (!sw || !sh) throw new FriendlyError('This photo looks empty. Try another one.')
  const { w, h } = fitSize(sw, sh, MAX_SIDE, MAX_PIXELS)
  const out = w === sw && h === sh ? createCanvas(w, h) : null
  let canvas: HTMLCanvasElement
  if (out) {
    ctx2d(out).drawImage(src, 0, 0)
    canvas = out
  } else {
    const tmp = createCanvas(sw, sh)
    ctx2d(tmp).drawImage(src, 0, 0)
    canvas = resample(tmp, w, h)
    tmp.width = 0
  }
  if ('close' in src) src.close()
  return canvas
}

export async function decodeUrl(url: string): Promise<HTMLCanvasElement> {
  let res: Response
  try {
    res = await fetch(url)
  } catch {
    throw new FriendlyError('The photo couldn’t be downloaded. Check your connection and try again.')
  }
  if (!res.ok) throw new FriendlyError('The photo couldn’t be downloaded. Check your connection and try again.')
  return decodeImage(await res.blob(), url)
}

export function cloneCanvas(src: HTMLCanvasElement) {
  const c = createCanvas(src.width, src.height)
  ctx2d(c).drawImage(src, 0, 0)
  return c
}

export function canvasToBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new FriendlyError('The photo couldn’t be saved. Try PNG, or a smaller size.'))), type, quality),
  )
}
