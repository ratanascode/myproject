import { createCanvas, ctx2d, decodeImage, fitSize, FriendlyError, resample } from '../engine/image'

/** Tools that run on the server (see api/ai.ts). */
export type OnlineTool = 'erase' | 'extend' | 'style'

export type JobUpdate = { label: string; progress?: number }

const API = '/api/ai'
/** Vercel's request limit is 4.5 MB; leave room for JSON and the mask. */
const MAX_UPLOAD = 3_600_000
/** Typical run time, used to move the progress bar while the model works. */
const EXPECTED_SECONDS: Record<OnlineTool, number> = { erase: 8, extend: 18, style: 22 }
const TIMEOUT_MS = 4 * 60 * 1000

const OFFLINE = 'Lita’s server couldn’t be reached. Check your connection and try again.'
const UNAVAILABLE = 'Online AI tools aren’t available on this site. Background removal and color match still work.'

export const isAbort = (e: unknown) => (e as Error)?.name === 'AbortError'
const abortError = () => new DOMException('Cancelled', 'AbortError')

/** Scale a canvas down so its long side is at most `max` (never up). */
export function limitSize(src: HTMLCanvasElement, max: number) {
  const { w, h } = fitSize(src.width, src.height, max)
  return w === src.width && h === src.height ? src : resample(src, w, h)
}

/** Encode as a data URL small enough to send, lowering JPEG quality (then size) if needed. */
export function toUploadUrl(src: HTMLCanvasElement, type: 'image/jpeg' | 'image/png' = 'image/jpeg') {
  let c = src
  for (let attempt = 0; attempt < 6; attempt++) {
    for (const q of type === 'image/jpeg' ? [0.92, 0.85, 0.75] : [1]) {
      const url = c.toDataURL(type, q)
      if (url.length <= MAX_UPLOAD) return url
    }
    c = resample(c, Math.round(c.width * 0.8), Math.round(c.height * 0.8))
  }
  throw new FriendlyError('This photo is too large to send. Crop it or try a smaller photo.')
}

type ApiError = { error?: string; message?: string }

/** A reply that isn't ours (no function deployed, a proxy page, a platform error). */
function notOurs(status: number) {
  if (status === 413) return new FriendlyError('This photo is too large to send. Crop it or try a smaller photo.')
  if (status >= 500) return new FriendlyError('Lita’s server had a problem. Try again in a moment.')
  return new FriendlyError(UNAVAILABLE)
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes('application/json')) throw notOurs(res.status)
  return (await res.json()) as Record<string, unknown>
}

function apiError(body: ApiError, fallback: string) {
  return new FriendlyError(typeof body.message === 'string' && body.message ? body.message : fallback)
}

/** POST with upload progress (fetch can't report it). */
function submit(body: string, onUpload: (p: number) => void, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', API)
    xhr.setRequestHeader('content-type', 'application/json')
    xhr.responseType = 'text'
    xhr.upload.onprogress = (e) => e.lengthComputable && onUpload(e.loaded / e.total)
    xhr.onerror = () => reject(new FriendlyError(OFFLINE))
    xhr.onabort = () => reject(abortError())
    xhr.onload = () => {
      const type = xhr.getResponseHeader('content-type') ?? ''
      if (!type.includes('application/json')) {
        reject(notOurs(xhr.status))
        return
      }
      let data: ApiError & { id?: string }
      try {
        data = JSON.parse(xhr.responseText)
      } catch {
        reject(new FriendlyError(OFFLINE))
        return
      }
      if (xhr.status >= 200 && xhr.status < 300 && typeof data.id === 'string') resolve(data.id)
      else reject(apiError(data, 'The AI edit couldn’t start. Try again.'))
    }
    signal.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(body)
  })
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        reject(abortError())
      },
      { once: true },
    )
  })
}

async function download(url: string, signal: AbortSignal): Promise<Blob> {
  try {
    const res = await fetch(url, { signal })
    if (res.ok) return await res.blob()
  } catch (e) {
    if (isAbort(e)) throw e
    // Usually CORS: fall through to the server copy.
  }
  if (url.startsWith('data:')) throw new FriendlyError('The result couldn’t be opened. Try again.')
  const res = await fetch(`${API}?file=${encodeURIComponent(url)}`, { signal }).catch((e) => {
    if (isAbort(e)) throw e
    throw new FriendlyError(OFFLINE)
  })
  if (!res.ok) throw new FriendlyError('The result couldn’t be downloaded. Try again.')
  return res.blob()
}

/**
 * Run one online AI job: upload, wait in the queue, then download the result.
 * `onUpdate` gets an overall 0..1 progress with a short label for each stage.
 */
export async function runJob(
  tool: OnlineTool,
  payload: Record<string, unknown>,
  onUpdate: (u: JobUpdate) => void,
  signal: AbortSignal,
): Promise<HTMLCanvasElement> {
  onUpdate({ label: 'Sending photo…', progress: 0 })
  const id = await submit(JSON.stringify({ tool, ...payload }), (p) => onUpdate({ label: 'Sending photo…', progress: p * 0.15 }), signal)

  const cancel = () => {
    void fetch(`${API}?tool=${tool}&id=${encodeURIComponent(id)}`, { method: 'DELETE', keepalive: true }).catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })

  const started = Date.now()
  let workingSince = 0
  let url = ''
  try {
    for (let i = 0; ; i++) {
      await sleep(i === 0 ? 600 : 1000, signal)
      if (Date.now() - started > TIMEOUT_MS) {
        cancel()
        throw new FriendlyError('This is taking much longer than usual. Try again in a few minutes.')
      }
      let body: Record<string, unknown>
      try {
        const res = await fetch(`${API}?tool=${tool}&id=${encodeURIComponent(id)}`, { signal, cache: 'no-store' })
        body = await readJson(res)
        if (!res.ok) throw apiError(body, 'The AI edit stopped unexpectedly. Try again.')
      } catch (e) {
        if (isAbort(e) || e instanceof FriendlyError) throw e
        continue // a dropped poll: try again next tick
      }
      const status = body.status
      if (status === 'queued') {
        const pos = typeof body.position === 'number' ? body.position : null
        onUpdate({ label: pos ? `Waiting in line · ${pos} ahead` : 'Waiting in line…', progress: 0.17 })
      } else if (status === 'working') {
        workingSince ||= Date.now()
        const t = (Date.now() - workingSince) / 1000 / EXPECTED_SECONDS[tool]
        onUpdate({ label: 'Working on it…', progress: 0.2 + 0.7 * (1 - Math.exp(-1.6 * t)) })
      } else if (status === 'done' && typeof body.url === 'string') {
        url = body.url
        break
      } else if (status === 'failed') {
        throw apiError(body, 'The AI service couldn’t finish this edit. Try again.')
      }
    }
    onUpdate({ label: 'Downloading result…', progress: 0.93 })
    const blob = await download(url, signal)
    return await decodeImage(blob, 'result')
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

/** Draw `src` to cover a w×h canvas (like CSS object-fit: cover). */
export function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }, w: number, h: number) {
  const s = Math.max(w / src.width, h / src.height)
  const dw = src.width * s
  const dh = src.height * s
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh)
}

/** Resize to exactly w×h, high quality. */
export function stretch(src: HTMLCanvasElement, w: number, h: number) {
  if (src.width === w && src.height === h) return src
  if (src.width >= w && src.height >= h) return resample(src, w, h)
  const out = createCanvas(w, h)
  const o = ctx2d(out)
  o.imageSmoothingQuality = 'high'
  o.drawImage(src, 0, 0, w, h)
  return out
}
