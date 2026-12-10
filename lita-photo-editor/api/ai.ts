/**
 * Online AI tools for Lita: a Vercel Function that forwards jobs to fal.ai.
 * The same file runs inside `npm run dev` through a small Vite plugin (see vite.config.ts).
 *
 *   POST   /api/ai               { tool, image, ... }      → { id }
 *   GET    /api/ai?tool=…&id=…   → { status: 'queued' | 'working' | 'done' | 'failed', ... }
 *   DELETE /api/ai?tool=…&id=…   → { ok: true }
 *   GET    /api/ai?file=<url>    → result image bytes, only from fal.media (fallback for browsers
 *                                  that can't download the result directly)
 *
 * The fal.ai key (FAL_KEY) stays on the server. The browser picks a tool, never a model or a URL to call.
 *
 * Environment:
 *   FAL_KEY          fal.ai API key (required for real results)
 *   AI_MOCK=1        no key needed: fake jobs that return the photo unchanged, for local UI work
 *   ALLOWED_ORIGINS  comma-separated origins allowed to call this function (default: same host only)
 *   AI_RATE_LIMIT    jobs per visitor per 10 minutes, per server instance (default 20)
 */

export const config = { runtime: 'nodejs', maxDuration: 30 }

type Tool = 'erase' | 'extend' | 'style'
type Style = 'anime' | 'oil' | 'watercolor' | 'cartoon3d'

/** Which fal.ai endpoint each tool uses. Change models here; the browser never sees these ids. */
const ENDPOINTS: Record<Tool, string> = {
  erase: 'fal-ai/bria/eraser',
  extend: 'fal-ai/flux-2-pro/outpaint',
  style: 'fal-ai/flux-2-pro/edit',
}

const KEEP = 'Keep the exact composition, framing, poses, faces and expressions, and every person and object in the same place.'
const STYLE_PROMPTS: Record<Style, string> = {
  anime: `Redraw this photo as a hand-drawn anime illustration with clean line art, soft cel shading and a painted background. ${KEEP}`,
  oil: `Repaint this photo as a classical oil painting on canvas, with visible brush strokes, rich color and soft lighting. ${KEEP}`,
  watercolor: `Repaint this photo as a loose watercolor painting on textured paper, with soft washes, light pencil lines and gently bleeding edges. ${KEEP}`,
  cartoon3d: `Turn this photo into a 3D animated cartoon render with smooth stylized shapes, soft studio lighting and friendly, expressive features. ${KEEP}`,
}

const MAX_BODY = 4_400_000 // Vercel rejects request bodies over 4.5 MB
const MAX_SIDE = 2048
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const WINDOW_MS = 10 * 60 * 1000

const isTool = (t: unknown): t is Tool => t === 'erase' || t === 'extend' || t === 'style'
const isStyle = (s: unknown): s is Style => typeof s === 'string' && Object.hasOwn(STYLE_PROMPTS, s)
const appOf = (endpoint: string) => endpoint.split('/').slice(0, 2).join('/')

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

function fail(status: number, error: string, message: string) {
  return json({ error, message }, status)
}

// Read through globalThis so this file type-checks without Node's type package,
// which Vercel's function compiler can't load. Everything else here is web-standard.
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env

/** Blocks other websites from spending our credits through visitors' browsers. */
function originAllowed(req: Request) {
  const origin = req.headers.get('origin')
  if (!origin) return true
  const allowed = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (allowed.length) return allowed.includes(origin)
  try {
    const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
    return new URL(origin).host === host
  } catch {
    return false
  }
}

// A simple per-instance limit. It slows down casual abuse; use a shared store (or Vercel's
// firewall rate limiting) for a real public launch.
const hits = new Map<string, number[]>()
function rateLimited(req: Request) {
  const limit = Number(env.AI_RATE_LIMIT) || 20
  const ip = (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'local').split(',')[0].trim()
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS)
  if (recent.length >= limit) return true
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k)
  }
  return false
}

const mockMode = () => !env.FAL_KEY && env.AI_MOCK === '1'

async function fal(path: string, init: RequestInit = {}) {
  return fetch(`https://queue.fal.run/${path}`, {
    ...init,
    headers: {
      authorization: `Key ${env.FAL_KEY}`,
      'content-type': 'application/json',
      ...init.headers,
    },
  })
}

/** Reads fal's error text without ever echoing it to the browser (it can include internals). */
async function providerDetail(res: Response) {
  try {
    const body = (await res.json()) as { detail?: unknown; message?: unknown }
    const d = body.detail ?? body.message
    return typeof d === 'string' ? d : JSON.stringify(d ?? '')
  } catch {
    return ''
  }
}

function classify(status: number, detail: string) {
  if (/safety|nsfw|content|policy|moderat/i.test(detail) || status === 451) {
    return { error: 'rejected', message: 'The AI service declined this photo. Try a different photo.' }
  }
  if (status === 401 || status === 403) {
    return { error: 'provider_auth', message: 'Online AI tools are misconfigured on this server. Background removal and color match still work.' }
  }
  if (status === 429) {
    return { error: 'busy', message: 'The AI service is busy right now. Try again in a minute.' }
  }
  return { error: 'provider', message: 'The AI service couldn’t finish this edit. Try again in a moment.' }
}

function intIn(v: unknown, min: number, max: number) {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
}

/** Validates the request and turns it into the model input. Returns an error Response if invalid. */
function buildInput(body: Record<string, unknown>): { tool: Tool; input: Record<string, unknown> } | Response {
  const { tool, image } = body
  if (!isTool(tool)) return fail(400, 'bad_request', 'Unknown tool.')
  if (typeof image !== 'string' || !DATA_URL.test(image)) return fail(400, 'bad_request', 'The photo is missing or not an image.')

  if (tool === 'erase') {
    const { mask } = body
    if (typeof mask !== 'string' || !DATA_URL.test(mask)) return fail(400, 'bad_request', 'Paint over something to remove first.')
    return { tool, input: { image_url: image, mask_url: mask, mask_type: 'manual' } }
  }

  if (tool === 'extend') {
    const { left, right, top, bottom } = body
    const sides = [left, right, top, bottom]
    if (!sides.every((v) => intIn(v, 0, MAX_SIDE)) || !sides.some((v) => (v as number) > 0)) {
      return fail(400, 'bad_request', 'Choose how far to extend the photo.')
    }
    return {
      tool,
      input: { image_url: image, expand_left: left, expand_right: right, expand_top: top, expand_bottom: bottom, output_format: 'jpeg' },
    }
  }

  const { style, width, height } = body
  if (!isStyle(style)) return fail(400, 'bad_request', 'Unknown art style.')
  if (!intIn(width, 256, MAX_SIDE) || !intIn(height, 256, MAX_SIDE)) return fail(400, 'bad_request', 'The photo size isn’t supported.')
  const r16 = (v: number) => Math.max(256, Math.round(v / 16) * 16)
  return {
    tool,
    input: {
      prompt: STYLE_PROMPTS[style],
      image_urls: [image],
      image_size: { width: r16(width as number), height: r16(height as number) },
      output_format: 'jpeg',
    },
  }
}

// ---------------------------------------------------------------------------------------------
// Mock jobs (AI_MOCK=1, no key): lets the whole flow run locally without spending credits.

type MockJob = { image: string; created: number; cancelled?: boolean }
const g = globalThis as unknown as { __litaMockJobs?: Map<string, MockJob> }
const mockJobs = (g.__litaMockJobs ??= new Map<string, MockJob>())

function mockSubmit(image: string) {
  const id = crypto.randomUUID()
  mockJobs.set(id, { image, created: Date.now() })
  return json({ id })
}

function mockStatus(id: string) {
  const job = mockJobs.get(id)
  if (!job) return fail(404, 'not_found', 'This edit has expired. Try again.')
  if (job.cancelled) return json({ status: 'failed', error: 'cancelled', message: 'Cancelled.' })
  const t = Date.now() - job.created
  if (t < 1500) return json({ status: 'queued', position: t < 700 ? 2 : 1 })
  if (t < 4000) return json({ status: 'working' })
  mockJobs.delete(id)
  return json({ status: 'done', url: job.image, mock: true })
}

// ---------------------------------------------------------------------------------------------

export async function POST(req: Request) {
  if (!originAllowed(req)) return fail(403, 'forbidden', 'This site isn’t allowed to use these AI tools.')
  if (!env.FAL_KEY && !mockMode()) {
    return fail(503, 'not_configured', 'Online AI tools aren’t set up on this server yet. Background removal and color match still work.')
  }
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY) return fail(413, 'too_large', 'This photo is too large to send. Crop it or try a smaller photo.')
  const text = await req.text()
  if (text.length > MAX_BODY) return fail(413, 'too_large', 'This photo is too large to send. Crop it or try a smaller photo.')

  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    return fail(400, 'bad_request', 'The request couldn’t be read.')
  }
  if (!body || typeof body !== 'object') return fail(400, 'bad_request', 'The request couldn’t be read.')

  const built = buildInput(body)
  if (built instanceof Response) return built
  if (rateLimited(req)) return fail(429, 'rate_limited', 'You’ve made a lot of AI edits in a short time. Try again in a few minutes.')

  if (mockMode()) return mockSubmit(body.image as string)

  let res: Response
  try {
    res = await fal(ENDPOINTS[built.tool], { method: 'POST', body: JSON.stringify(built.input) })
  } catch (e) {
    console.error('[ai] submit network error', e)
    return fail(502, 'provider', 'The AI service couldn’t be reached. Try again in a moment.')
  }
  if (!res.ok) {
    const detail = await providerDetail(res)
    console.error('[ai] submit failed', built.tool, res.status, detail.slice(0, 500))
    const c = classify(res.status, detail)
    return fail(c.error === 'rejected' ? 422 : 502, c.error, c.message)
  }
  const data = (await res.json()) as { request_id?: string }
  if (!data.request_id) return fail(502, 'provider', 'The AI service couldn’t start this edit. Try again.')
  return json({ id: data.request_id })
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const file = url.searchParams.get('file')
  if (file) return proxyFile(file)

  const tool = url.searchParams.get('tool')
  const id = url.searchParams.get('id') ?? ''
  if (!isTool(tool) || !(REQUEST_ID.test(id))) return fail(400, 'bad_request', 'Unknown edit.')
  if (mockMode()) return mockStatus(id)
  if (!env.FAL_KEY) return fail(503, 'not_configured', 'Online AI tools aren’t set up on this server yet.')

  const app = appOf(ENDPOINTS[tool])
  let res: Response
  try {
    res = await fal(`${app}/requests/${id}/status`, { method: 'GET' })
  } catch (e) {
    console.error('[ai] status network error', e)
    return json({ status: 'working', retry: true })
  }
  if (res.status === 404) return fail(404, 'not_found', 'This edit has expired. Try again.')
  if (!res.ok) {
    console.error('[ai] status failed', tool, res.status)
    return json({ status: 'working', retry: true })
  }
  const s = (await res.json()) as { status?: string; queue_position?: number; error?: string }
  if (s.status === 'IN_QUEUE') return json({ status: 'queued', position: s.queue_position ?? null })
  if (s.status === 'IN_PROGRESS') return json({ status: 'working' })
  if (s.status !== 'COMPLETED') return json({ status: 'working' })

  const out = await fal(`${app}/requests/${id}`, { method: 'GET' })
  if (!out.ok) {
    const detail = s.error ?? (await providerDetail(out))
    console.error('[ai] job failed', tool, out.status, detail.slice(0, 500))
    return json({ status: 'failed', ...classify(out.status, detail) })
  }
  const result = (await out.json()) as {
    image?: { url?: string; width?: number; height?: number }
    images?: Array<{ url?: string; width?: number; height?: number }>
  }
  const img = result.image ?? result.images?.[0]
  if (!img?.url || !/^(https:|data:image\/)/.test(img.url)) {
    console.error('[ai] job returned no image', tool)
    return json({ status: 'failed', error: 'provider', message: 'The AI service didn’t return a photo. Try again.' })
  }
  return json({ status: 'done', url: img.url, width: img.width ?? null, height: img.height ?? null })
}

export async function DELETE(req: Request) {
  if (!originAllowed(req)) return fail(403, 'forbidden', 'This site isn’t allowed to use these AI tools.')
  const url = new URL(req.url)
  const tool = url.searchParams.get('tool')
  const id = url.searchParams.get('id') ?? ''
  if (!isTool(tool) || !REQUEST_ID.test(id)) return fail(400, 'bad_request', 'Unknown edit.')
  if (mockMode()) {
    const job = mockJobs.get(id)
    if (job) job.cancelled = true
    return json({ ok: true })
  }
  if (!env.FAL_KEY) return json({ ok: true })
  try {
    await fal(`${appOf(ENDPOINTS[tool])}/requests/${id}/cancel`, { method: 'PUT' })
  } catch {
    /* the job may already be done; nothing to undo */
  }
  return json({ ok: true })
}

/** Streams a finished result from fal's CDN. Only fal.media hosts are allowed, so this can't be used to fetch anything else. */
async function proxyFile(raw: string) {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return fail(400, 'bad_request', 'Unknown file.')
  }
  const okHost = u.hostname === 'fal.media' || u.hostname.endsWith('.fal.media')
  if (u.protocol !== 'https:' || !okHost || u.port || u.username || u.password) return fail(400, 'bad_request', 'Unknown file.')
  let res: Response
  try {
    res = await fetch(u, { redirect: 'error' })
  } catch {
    return fail(502, 'provider', 'The result couldn’t be downloaded. Try again.')
  }
  const type = res.headers.get('content-type') ?? ''
  if (!res.ok || !type.startsWith('image/') || !res.body) return fail(502, 'provider', 'The result couldn’t be downloaded. Try again.')
  return new Response(res.body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=3600' } })
}
