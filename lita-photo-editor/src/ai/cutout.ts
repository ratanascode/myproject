import { createCanvas, ctx2d, fitSize, FriendlyError, resample } from '../engine/image'
import { boxBlur } from './blur'
import { drawCover } from './client'

/**
 * Where the background-removal model and runtime are downloaded from. By default IMG.LY's CDN
 * (the library's own setting); set VITE_BG_REMOVAL_ASSETS to self-host them.
 */
const ASSETS = import.meta.env.VITE_BG_REMOVAL_ASSETS as string | undefined

export type CutoutProgress = { stage: 'download'; progress: number } | { stage: 'working' }

let worker: Worker | null = null

function getWorker() {
  worker ??= new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' })
  return worker
}

/** The smaller model on phones (about 45 MB) and the sharper one on computers (about 90 MB). */
function pickModel(): 'isnet_quint8' | 'isnet_fp16' {
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
  return coarse || memory < 4 ? 'isnet_quint8' : 'isnet_fp16'
}

export const cutoutDownloadSize = () => (pickModel() === 'isnet_quint8' ? '45 MB' : '90 MB')

/**
 * Find the main subject. Returns a white canvas whose alpha is the subject mask,
 * the same size as `src` (pass a screen-sized copy; masks scale up smoothly).
 */
export function findSubject(src: HTMLCanvasElement, onProgress: (p: CutoutProgress) => void): Promise<HTMLCanvasElement> {
  const image = ctx2d(src).getImageData(0, 0, src.width, src.height)
  const w = getWorker()
  const files = new Map<string, { current: number; total: number }>()

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      w.removeEventListener('message', onMessage)
      w.removeEventListener('error', onError)
    }
    const onError = () => {
      cleanup()
      worker?.terminate()
      worker = null
      reject(new FriendlyError('Background removal couldn’t start in this browser. Try updating it, or use a computer.'))
    }
    const onMessage = (e: MessageEvent) => {
      const m = e.data as
        | { type: 'progress'; key: string; current: number; total: number }
        | { type: 'done'; alpha: Uint8ClampedArray; w: number; h: number }
        | { type: 'error'; message: string }
      if (m.type === 'progress') {
        if (!m.key.startsWith('fetch:')) return
        files.set(m.key, { current: m.current, total: m.total })
        let cur = 0
        let tot = 0
        for (const f of files.values()) {
          cur += f.current
          tot += f.total
        }
        if (cur >= tot) onProgress({ stage: 'working' })
        else onProgress({ stage: 'download', progress: tot ? cur / tot : 0 })
        return
      }
      cleanup()
      if (m.type === 'error') {
        console.error('[cutout]', m.message)
        reject(
          new FriendlyError(
            /fetch|network|resource|publicPath/i.test(m.message)
              ? 'The background tool couldn’t be downloaded. Check your connection and try again.'
              : 'The background couldn’t be removed from this photo. Try another photo.',
          ),
        )
        return
      }
      const mask = createCanvas(m.w, m.h)
      const data = new ImageData(m.w, m.h)
      for (let i = 0; i < m.alpha.length; i++) {
        const j = i * 4
        data.data[j] = 255
        data.data[j + 1] = 255
        data.data[j + 2] = 255
        data.data[j + 3] = m.alpha[i]
      }
      ctx2d(mask).putImageData(data, 0, 0)
      resolve(mask)
    }
    w.addEventListener('message', onMessage)
    w.addEventListener('error', onError)
    w.postMessage({ image, model: pickModel(), publicPath: ASSETS }, [image.data.buffer])
  })
}

export type Backdrop =
  | { kind: 'none' }
  | { kind: 'color'; color: string }
  | { kind: 'blur'; amount: number }
  | { kind: 'image'; image: HTMLCanvasElement }

/** Background-only blur: the subject's colors don't bleed into the blurred background. */
function blurredBackground(photo: HTMLCanvasElement, mask: HTMLCanvasElement, amount: number) {
  const { w, h } = fitSize(photo.width, photo.height, 960)
  const small = resample(photo, w, h)
  const m = createCanvas(w, h)
  const mc = ctx2d(m)
  mc.imageSmoothingQuality = 'high'
  mc.drawImage(mask, 0, 0, w, h)
  const px = ctx2d(small).getImageData(0, 0, w, h)
  const alpha = mc.getImageData(0, 0, w, h).data
  m.width = 0
  // Weight each pixel by how much it is background, blur colors and weights together, then divide.
  const buf = new Float32Array(w * h * 4)
  const plain = new Float32Array(w * h * 3)
  for (let i = 0, j = 0, k = 0; i < w * h; i++, j += 4, k += 3) {
    const bg = 1 - alpha[j + 3] / 255
    const wt = bg * bg
    buf[j] = px.data[j] * wt
    buf[j + 1] = px.data[j + 1] * wt
    buf[j + 2] = px.data[j + 2] * wt
    buf[j + 3] = wt
    plain[k] = px.data[j]
    plain[k + 1] = px.data[j + 1]
    plain[k + 2] = px.data[j + 2]
  }
  const radius = (amount / 100) * 0.035 * Math.max(w, h)
  boxBlur(buf, w, h, 4, radius)
  boxBlur(plain, w, h, 3, radius)
  for (let i = 0, j = 0, k = 0; i < w * h; i++, j += 4, k += 3) {
    const wt = buf[j + 3]
    // Deep inside the subject there may be no background nearby; it is hidden by the subject anyway.
    const mix = Math.min(1, wt * 8)
    for (let c = 0; c < 3; c++) {
      const bgOnly = wt > 1e-4 ? buf[j + c] / wt : plain[k + c]
      px.data[j + c] = bgOnly * mix + plain[k + c] * (1 - mix)
    }
    px.data[j + 3] = 255
  }
  ctx2d(small).putImageData(px, 0, 0)
  return small
}

/** The photo's subject over a new background, at the photo's size. */
export function composeCutout(photo: HTMLCanvasElement, mask: HTMLCanvasElement, backdrop: Backdrop) {
  const w = photo.width
  const h = photo.height
  const out = createCanvas(w, h)
  const o = ctx2d(out)
  o.imageSmoothingQuality = 'high'
  if (backdrop.kind === 'color') {
    o.fillStyle = backdrop.color
    o.fillRect(0, 0, w, h)
  } else if (backdrop.kind === 'image') {
    drawCover(o, backdrop.image, w, h)
  } else if (backdrop.kind === 'blur') {
    const bg = blurredBackground(photo, mask, backdrop.amount)
    o.drawImage(bg, 0, 0, w, h)
    bg.width = 0
  }
  const fg = createCanvas(w, h)
  const f = ctx2d(fg)
  f.drawImage(photo, 0, 0)
  f.globalCompositeOperation = 'destination-in'
  f.imageSmoothingQuality = 'high'
  f.drawImage(mask, 0, 0, w, h)
  o.drawImage(fg, 0, 0)
  fg.width = 0
  return out
}
