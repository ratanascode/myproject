import { create } from 'zustand'
import { decodeImage, fitSize, makeRaster, MAX_PIXELS, MAX_SIDE, resample } from '../engine/image'
import { useEditor } from '../editor/store'
import { errorText, nextFrame, toast } from '../editor/ui'
import { isAbort, limitSize, runJob, stretch, toUploadUrl, type JobUpdate, type OnlineTool } from './client'
import { colorTransfer, labStats, type LabStats } from './colorMatch'
import { blendErase, blendExtend, eraseMask, extendPreview, extendSides, remapLayers, type ExtendTarget, type Stroke } from './compose'
import { composeCutout, findSubject, type Backdrop } from './cutout'

export type AiMode = 'cutout' | 'erase' | 'extend' | 'style' | 'match'
export type ArtStyle = 'anime' | 'oil' | 'watercolor' | 'cartoon3d'
export type BackdropKind = Backdrop['kind']

type AiState = {
  mode: AiMode | null
  // Remove object
  strokes: Stroke[]
  brushSize: number
  brushErase: boolean
  // Remove background
  mask: { baseId: string; canvas: HTMLCanvasElement } | null
  bgKind: BackdropKind
  bgColor: string
  bgBlur: number
  bgImage: HTMLCanvasElement | null
  // Extend photo
  extendTo: ExtendTarget | null
  // Color match
  reference: { stats: LabStats; thumb: string } | null
  matchAmount: number
  /** Asks before the first online job; resolved by <AiDialogs/>. */
  consent: ((ok: boolean) => void) | null
}

const initial = {
  strokes: [] as Stroke[],
  mask: null,
  bgKind: 'none' as BackdropKind,
  bgColor: '#FFFFFF',
  bgBlur: 50,
  bgImage: null,
  extendTo: null,
  reference: null,
  matchAmount: 80,
}

export const useAi = create<AiState>(() => ({
  mode: null,
  brushSize: 40,
  brushErase: false,
  consent: null,
  ...initial,
}))

// ---------------------------------------------------------------------------------------------
// Live preview (shown through the editor's override slot while a tool has unapplied changes)

let seq = 0
let statsCache: { id: string; stats: LabStats; small: HTMLCanvasElement } | null = null
/** Color statistics of the current photo, plus a small copy for fast color-match previews. */
function baseStats() {
  const doc = useEditor.getState().doc!
  if (statsCache?.id !== doc.base.id) statsCache = { id: doc.base.id, stats: labStats(doc.base.preview), small: limitSize(doc.base.preview, 1000) }
  return statsCache
}

function backdrop(): Backdrop {
  const s = useAi.getState()
  if (s.bgKind === 'color') return { kind: 'color', color: s.bgColor }
  if (s.bgKind === 'blur') return { kind: 'blur', amount: s.bgBlur }
  if (s.bgKind === 'image' && s.bgImage) return { kind: 'image', image: s.bgImage }
  return { kind: 'none' }
}

function preview(): { canvas: HTMLCanvasElement; frame?: { x: number; y: number; w: number; h: number } } | null {
  const ed = useEditor.getState()
  const doc = ed.doc
  const s = useAi.getState()
  if (!doc || ed.tool !== 'ai') return null
  if (s.mode === 'cutout' && s.mask?.baseId === doc.base.id) return { canvas: composeCutout(doc.base.preview, s.mask.canvas, backdrop()) }
  if (s.mode === 'match' && s.reference) {
    const b = baseStats()
    return { canvas: colorTransfer(b.small, b.stats, s.reference.stats, s.matchAmount / 100) }
  }
  if (s.mode === 'extend' && s.extendTo) {
    const sides = extendSides(doc.base.w, doc.base.h, s.extendTo)
    if (!sides) return null
    return {
      canvas: extendPreview(doc.base.preview, doc.base.w, sides),
      frame: { x: -sides.left, y: -sides.top, w: doc.base.w + sides.left + sides.right, h: doc.base.h + sides.top + sides.bottom },
    }
  }
  return null
}

let queued = false
function refreshPreview() {
  if (queued) return
  queued = true
  requestAnimationFrame(() => {
    queued = false
    const ed = useEditor.getState()
    let next: ReturnType<typeof preview> = null
    try {
      next = preview()
    } catch (e) {
      console.error(e)
    }
    if (next) ed.setOverride({ ...next, key: `ai-${++seq}` })
    else if (ed.override?.key.startsWith('ai-')) ed.setOverride(null)
  })
}

useAi.subscribe((s, p) => {
  if (
    s.mode !== p.mode ||
    s.mask !== p.mask ||
    s.bgKind !== p.bgKind ||
    s.bgColor !== p.bgColor ||
    s.bgBlur !== p.bgBlur ||
    s.bgImage !== p.bgImage ||
    s.extendTo !== p.extendTo ||
    s.reference !== p.reference ||
    s.matchAmount !== p.matchAmount
  )
    refreshPreview()
})
useEditor.subscribe((s, p) => {
  if (s.original !== p.original) resetAi()
  // Coming back to AI tools later starts from the list. (Pending previews were already applied.)
  if (p.tool === 'ai' && s.tool !== 'ai') useAi.setState({ mode: null })
  if (s.doc?.base !== p.doc?.base || s.tool !== p.tool) refreshPreview()
})

// ---------------------------------------------------------------------------------------------
// Helpers

export function setMode(mode: AiMode | null) {
  useAi.setState({ mode })
}

/** Forget per-photo state (a new photo was opened). */
export function resetAi() {
  useAi.setState({ ...initial, mode: null })
}

const CONSENT_KEY = 'lita.online-ai'
function askConsent(): Promise<boolean> {
  try {
    if (localStorage.getItem(CONSENT_KEY) === 'yes') return Promise.resolve(true)
  } catch {
    /* private mode: ask every time */
  }
  return new Promise((resolve) =>
    useAi.setState({
      consent: (ok) => {
        useAi.setState({ consent: null })
        if (ok) {
          try {
            localStorage.setItem(CONSENT_KEY, 'yes')
          } catch {
            /* ignore */
          }
        }
        resolve(ok)
      },
    }),
  )
}

/** Run an online job with the progress overlay and a Cancel button. */
async function online(tool: OnlineTool, payload: () => Record<string, unknown>, fallback: string) {
  if (useEditor.getState().busy || useAi.getState().consent) return null // one job at a time
  if (!(await askConsent())) return null
  const ed = useEditor.getState()
  if (ed.busy) return null
  const ctrl = new AbortController()
  const show = (u: JobUpdate) => useEditor.getState().setBusy({ ...u, onCancel: () => ctrl.abort() })
  show({ label: 'Preparing photo…', progress: 0 })
  await nextFrame()
  try {
    return await runJob(tool, payload(), show, ctrl.signal)
  } catch (e) {
    if (isAbort(e)) toast('Cancelled. Nothing was changed.')
    else toast(errorText(e, fallback), 'error')
    return null
  } finally {
    ed.setBusy(null)
  }
}

async function finishing<T>(fn: () => T, fallback: string): Promise<T | null> {
  const ed = useEditor.getState()
  ed.setBusy({ label: 'Finishing…' })
  await nextFrame()
  try {
    return fn()
  } catch (e) {
    toast(errorText(e, fallback), 'error')
    return null
  } finally {
    ed.setBusy(null)
  }
}

// ---------------------------------------------------------------------------------------------
// Remove background (on device)

export async function removeBackground() {
  const ed = useEditor.getState()
  const doc = ed.doc
  if (!doc || ed.busy) return
  ed.setBusy({ label: 'Getting ready…' })
  try {
    const mask = await findSubject(doc.base.preview, (p) =>
      useEditor
        .getState()
        .setBusy(
          p.stage === 'download' ? { label: 'Downloading the background tool (first time only)…', progress: p.progress } : { label: 'Finding the subject…' },
        ),
    )
    if (useEditor.getState().doc?.base.id !== doc.base.id) return
    useAi.setState({ mask: { baseId: doc.base.id, canvas: mask }, bgKind: 'none' })
  } catch (e) {
    toast(errorText(e, 'The background couldn’t be removed. Try again.'), 'error')
  } finally {
    useEditor.getState().setBusy(null)
  }
}

export async function setBackgroundImage(file: File) {
  try {
    const c = await decodeImage(file, file.name)
    const { w, h } = fitSize(c.width, c.height, 4096)
    useAi.setState({ bgImage: w === c.width ? c : resample(c, w, h), bgKind: 'image' })
  } catch (e) {
    toast(errorText(e, 'That photo couldn’t be opened.'), 'error')
  }
}

async function applyCutout() {
  const s = useAi.getState()
  const doc = useEditor.getState().doc
  if (!doc || s.mask?.baseId !== doc.base.id) return false
  const canvas = await finishing(() => composeCutout(doc.base.full, s.mask!.canvas, backdrop()), 'The new background couldn’t be applied. Try a smaller photo.')
  if (!canvas) return false
  useEditor.getState().commit((d) => ({ ...d, base: makeRaster(canvas) }))
  useAi.setState({ mask: null, bgKind: 'none', bgImage: null })
  return true
}

// ---------------------------------------------------------------------------------------------
// Color match (on device)

export async function setReference(file: File) {
  try {
    const c = await decodeImage(file, file.name)
    const small = limitSize(c, 512)
    const stats = labStats(small)
    const t = limitSize(small, 160)
    useAi.setState({ reference: { stats, thumb: t.toDataURL('image/jpeg', 0.8) } })
    c.width = 0
  } catch (e) {
    toast(errorText(e, 'That photo couldn’t be opened.'), 'error')
  }
}

async function applyMatch() {
  const s = useAi.getState()
  const doc = useEditor.getState().doc
  if (!doc || !s.reference) return false
  const ref = s.reference
  const from = baseStats().stats
  const canvas = await finishing(() => colorTransfer(doc.base.full, from, ref.stats, s.matchAmount / 100), 'The colors couldn’t be applied. Try a smaller photo.')
  if (!canvas) return false
  useEditor.getState().commit((d) => ({ ...d, base: makeRaster(canvas) }))
  useAi.setState({ reference: null })
  return true
}

/** Apply a pending preview (when leaving the tool or saving). */
export async function applyAiPending() {
  const s = useAi.getState()
  if (s.mode === 'cutout' && s.mask) return applyCutout()
  if (s.mode === 'match' && s.reference) return applyMatch()
  return false
}

export function discardAi() {
  useAi.setState({ mask: null, bgKind: 'none', bgImage: null, reference: null, extendTo: null })
}

// ---------------------------------------------------------------------------------------------
// Online tools

const UPLOAD_SIDE = 2048

export async function eraseObjects() {
  const doc = useEditor.getState().doc
  const strokes = useAi.getState().strokes
  if (!doc || !strokes.some((s) => !s.erase)) return
  const result = await online(
    'erase',
    () => {
      const img = limitSize(doc.base.full, UPLOAD_SIDE)
      return {
        image: toUploadUrl(img),
        mask: eraseMask(strokes, doc.base.w, img.width, img.height).toDataURL('image/png'),
      }
    },
    'The object couldn’t be removed. Try again.',
  )
  if (!result) return
  const canvas = await finishing(() => blendErase(doc.base.full, result, strokes), 'The result couldn’t be applied. Try a smaller photo.')
  if (!canvas || useEditor.getState().doc?.base.id !== doc.base.id) return
  useEditor.getState().commit((d) => ({ ...d, base: makeRaster(canvas) }))
  useAi.setState({ strokes: [] })
  toast('Removed. Not quite right? Undo, or paint over it again.')
}

export async function extendPhoto() {
  const doc = useEditor.getState().doc
  const target = useAi.getState().extendTo
  if (!doc || !target) return
  const sides = extendSides(doc.base.w, doc.base.h, target)
  if (!sides) return
  const fw = doc.base.w + sides.left + sides.right
  const fh = doc.base.h + sides.top + sides.bottom
  const k = Math.min(1, UPLOAD_SIDE / Math.max(fw, fh))
  const result = await online(
    'extend',
    () => {
      const img = stretch(doc.base.full, Math.round(doc.base.w * k), Math.round(doc.base.h * k))
      return {
        image: toUploadUrl(img),
        left: Math.round(sides.left * k),
        right: Math.round(sides.right * k),
        top: Math.round(sides.top * k),
        bottom: Math.round(sides.bottom * k),
      }
    },
    'The photo couldn’t be extended. Try again.',
  )
  if (!result) return
  const out = await finishing(
    () => blendExtend(doc.base.full, result, sides, Math.min(MAX_PIXELS, 24_000_000), MAX_SIDE),
    'The result couldn’t be applied. Try a smaller photo.',
  )
  if (!out || useEditor.getState().doc?.base.id !== doc.base.id) return
  useEditor.getState().commit((d) => ({ ...d, base: makeRaster(out.canvas), layers: remapLayers(d.layers, out.scale, sides.left, sides.top) }))
  useAi.setState({ extendTo: null })
  toast('Photo extended.')
}

export async function stylePhoto(style: ArtStyle) {
  const doc = useEditor.getState().doc
  if (!doc) return
  const long = Math.min(1536, Math.max(doc.base.w, doc.base.h))
  const k = long / Math.max(doc.base.w, doc.base.h)
  const result = await online(
    'style',
    () => {
      const img = limitSize(doc.base.full, UPLOAD_SIDE)
      return {
        image: toUploadUrl(img),
        style,
        width: Math.max(256, Math.round(doc.base.w * k)),
        height: Math.max(256, Math.round(doc.base.h * k)),
      }
    },
    'The art style couldn’t be applied. Try again.',
  )
  if (!result) return
  // Keep the photo's exact shape so text and stickers stay where they were.
  const scale = Math.max(result.width, result.height) / Math.max(doc.base.w, doc.base.h)
  const w = Math.round(doc.base.w * scale)
  const h = Math.round(doc.base.h * scale)
  const canvas = await finishing(() => stretch(result, w, h), 'The result couldn’t be applied.')
  if (!canvas || useEditor.getState().doc?.base.id !== doc.base.id) return
  useEditor.getState().commit((d) => ({ ...d, base: makeRaster(canvas), layers: remapLayers(d.layers, scale) }))
  toast('Style applied. Hold the compare button to see your original.')
}
