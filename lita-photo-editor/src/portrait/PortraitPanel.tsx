import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { Icon } from '../components/Icon'
import { Slider } from '../components/Slider'
import { makeRaster } from '../engine/image'
import { useEditor } from '../editor/store'
import { errorText, nextFrame, toast, useIsDesktop } from '../editor/ui'
import { detectFaces, type Face } from './detect'
import { bakePortrait, isZeroPortrait, previewPortrait, ZERO_PORTRAIT, type PortraitParams } from './pipeline'

type Status = 'idle' | 'loading' | 'ready' | 'none' | 'error'

type PortraitState = {
  baseId: string | null
  status: Status
  progress: number | null
  faces: Face[]
  params: PortraitParams
  message: string
  setParam: (k: keyof PortraitParams, v: number) => void
  reset: () => void
}

export const usePortrait = create<PortraitState>((set, get) => ({
  baseId: null,
  status: 'idle',
  progress: null,
  faces: [],
  params: { ...ZERO_PORTRAIT },
  message: '',
  setParam: (k, v) => set({ params: { ...get().params, [k]: v } }),
  reset: () => set({ params: { ...ZERO_PORTRAIT } }),
}))

let previewSeq = 0
function refreshPreview() {
  const { status, faces, params, baseId } = usePortrait.getState()
  const ed = useEditor.getState()
  const doc = ed.doc
  if (!doc || ed.tool !== 'portrait' || status !== 'ready' || baseId !== doc.base.id || isZeroPortrait(params)) {
    // Only clear our own preview; other tools (AI) may be showing theirs.
    if (ed.override?.key.startsWith('portrait-')) ed.setOverride(null)
    return
  }
  try {
    const canvas = previewPortrait(doc.base.preview, faces, params)
    ed.setOverride({ canvas, key: `portrait-${++previewSeq}` })
  } catch (e) {
    console.error(e)
  }
}
usePortrait.subscribe((s, prev) => {
  if (s.params !== prev.params || s.status !== prev.status) refreshPreview()
})
// A different base photo (undo, crop…) invalidates the preview.
useEditor.subscribe((s, prev) => {
  if (s.doc?.base !== prev.doc?.base) refreshPreview()
})

async function ensureFaces() {
  const doc = useEditor.getState().doc
  const st = usePortrait.getState()
  if (!doc || (st.baseId === doc.base.id && st.status !== 'error') || st.status === 'loading') return
  usePortrait.setState({ status: 'loading', progress: null, baseId: doc.base.id, faces: [] })
  try {
    const faces = await detectFaces(doc.base.preview, (p) => usePortrait.setState({ progress: p }))
    if (useEditor.getState().doc?.base.id !== doc.base.id) return
    usePortrait.setState({ faces, status: faces.length ? 'ready' : 'none', progress: null })
  } catch (e) {
    usePortrait.setState({ status: 'error', message: errorText(e, 'Face detection couldn’t run. Try again.'), progress: null })
  }
}

/** Bake the retouch into the photo. Returns false when there was nothing to apply. */
export async function applyPortrait() {
  const { params, faces, status, baseId, reset } = usePortrait.getState()
  const ed = useEditor.getState()
  const doc = ed.doc
  if (!doc || status !== 'ready' || baseId !== doc.base.id || isZeroPortrait(params)) {
    if (ed.override?.key.startsWith('portrait-')) ed.setOverride(null)
    return false
  }
  ed.setBusy({ label: 'Applying retouch…' })
  await nextFrame()
  try {
    const raster = makeRaster(bakePortrait(doc.base, faces, params))
    ed.commit((d) => ({ ...d, base: raster }))
    reset()
    ed.setOverride(null)
    return true
  } catch (e) {
    toast(errorText(e, 'The retouch couldn’t be applied. Try a smaller photo.'), 'error')
    return false
  } finally {
    useEditor.getState().setBusy(null)
  }
}

const EFFECTS: Array<{ key: keyof PortraitParams; label: string }> = [
  { key: 'smooth', label: 'Smooth skin' },
  { key: 'teeth', label: 'Whiten teeth' },
  { key: 'eyes', label: 'Brighten eyes' },
  { key: 'slim', label: 'Slim face' },
]

export function PortraitPanel() {
  const baseId = useEditor((s) => s.doc?.base.id)
  const { status, progress, faces, params, message, setParam, reset } = usePortrait()
  const desktop = useIsDesktop()
  const [active, setActive] = useState<keyof PortraitParams>('smooth')

  useEffect(() => {
    void ensureFaces()
  }, [baseId])

  if (status === 'loading' || status === 'idle') {
    return (
      <div className="flex flex-col gap-2 py-1" role="status" aria-live="polite">
        <p className="text-sm font-medium">{progress !== null && progress < 1 ? 'Loading face detection (first time only)…' : 'Finding faces…'}</p>
        <div className="h-2 overflow-hidden rounded-full bg-mist">
          <div
            className={`h-full rounded-full bg-lita transition-[width] duration-300 ${progress === null ? 'w-1/3 animate-pulse' : ''}`}
            style={progress !== null ? { width: `${Math.round(progress * 100)}%` } : undefined}
          />
        </div>
        <p className="text-xs text-ink-2">Faces are found on your device. Your photo isn’t uploaded.</p>
      </div>
    )
  }
  if (status === 'error') {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-ink-2">{message}</p>
        <button
          className="btn-quiet"
          onClick={() => {
            usePortrait.setState({ baseId: null, status: 'idle' })
            void ensureFaces()
          }}
        >
          Try again
        </button>
      </div>
    )
  }
  if (status === 'none') {
    return (
      <div className="flex items-start gap-3 rounded-2xl bg-mist p-4">
        <Icon name="portrait" className="mt-0.5 shrink-0 text-ink-2" />
        <p className="text-sm text-ink-2">
          No face found in this photo. Portrait tools work best on a clear, front-facing face that isn’t too small. Try another photo, or use Adjust and
          Filters instead.
        </p>
      </div>
    )
  }

  const slider = (e: (typeof EFFECTS)[number]) => (
    <Slider
      key={e.key}
      label={e.label}
      value={params[e.key]}
      min={0}
      max={100}
      resetTo={0}
      onChange={(v) => setParam(e.key, v)}
    />
  )
  const dirty = !isZeroPortrait(params)
  const facesLabel = faces.length === 1 ? '1 face found' : `${faces.length} faces found`
  const actions = (
    <div className="flex gap-2">
      <button className="btn-quiet flex-1" onClick={reset} disabled={!dirty}>
        Reset
      </button>
      <button className="btn-primary flex-[1.4] whitespace-nowrap px-4" onClick={() => applyPortrait()} disabled={!dirty} data-testid="apply-portrait">
        <Icon name="check" size={20} /> Apply retouch
      </button>
    </div>
  )

  if (desktop) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-2">{facesLabel}. Changes apply to every face.</p>
        {EFFECTS.map(slider)}
        <div className="mt-2">{actions}</div>
      </div>
    )
  }
  const a = EFFECTS.find((x) => x.key === active)!
  return (
    <div className="flex flex-col gap-2">
      {slider(a)}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar" role="group" aria-label="Portrait effect">
        {EFFECTS.map((x) => (
          <button key={x.key} className="chip" aria-pressed={active === x.key} onClick={() => setActive(x.key)}>
            {x.label}
            {params[x.key] > 0 && <span className="size-1.5 rounded-full bg-lita" aria-label="changed" />}
          </button>
        ))}
      </div>
      {actions}
    </div>
  )
}
