import { useEffect, useRef, type PointerEvent as RPointerEvent } from 'react'
import { create } from 'zustand'
import { Icon } from '../components/Icon'
import { Slider } from '../components/Slider'
import { bakeCrop, defaultCrop, fitAspect, frameSize, isNoopCrop, mapThroughCrop, drawFramed, type CropSpec, type Rect } from '../engine/geometry'
import { ctx2d, makeRaster } from '../engine/image'
import { paramsOf } from './render'
import { useEditor } from './store'
import { errorText, nextFrame, toast, useElementSize, useIsDesktop } from './ui'
import { fitInto, previewRenderer } from './Viewport'

export type AspectId = 'free' | 'original' | '1:1' | '4:5' | '9:16' | '16:9'
export const ASPECTS: Array<{ id: AspectId; label: string; ratio?: number }> = [
  { id: 'free', label: 'Free' },
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
]

type CropState = {
  spec: CropSpec
  aspect: AspectId
  set: (patch: Partial<CropSpec>) => void
  setAspect: (a: AspectId) => void
  reset: () => void
}

function baseDims() {
  const d = useEditor.getState().doc
  return d ? { w: d.base.w, h: d.base.h } : { w: 1, h: 1 }
}

function ratioFor(a: AspectId, fw: number, fh: number) {
  if (a === 'free') return null
  if (a === 'original') return fw / fh
  return ASPECTS.find((x) => x.id === a)!.ratio!
}

export const useCrop = create<CropState>((set, get) => ({
  spec: defaultCrop(),
  aspect: 'free',
  set: (patch) => set({ spec: { ...get().spec, ...patch } }),
  setAspect: (aspect) => {
    const { spec } = get()
    const { w, h } = baseDims()
    const { fw, fh } = frameSize(w, h, spec.rot)
    const r = ratioFor(aspect, fw, fh)
    set({ aspect, spec: { ...spec, rect: r ? fitAspect(fw, fh, r) : { x: 0, y: 0, w: 1, h: 1 } } })
  },
  reset: () => set({ spec: defaultCrop(), aspect: 'free' }),
}))

/** Bake the pending crop into the photo. Returns false if nothing changed. */
export async function applyCrop() {
  const { spec, reset } = useCrop.getState()
  const s = useEditor.getState()
  const doc = s.doc
  if (!doc || isNoopCrop(spec)) return false
  s.setBusy({ label: 'Applying crop…' })
  await nextFrame()
  try {
    const raster = makeRaster(bakeCrop(doc.base.full, spec))
    const layers = doc.layers.map((l) => {
      const m = mapThroughCrop(l.x, l.y, doc.base.w, doc.base.h, spec)
      return { ...l, x: m.x, y: m.y, scale: l.scale * m.scale, rotation: (m.mirror ? -l.rotation : l.rotation) + m.rotation }
    })
    s.commit((d) => ({ ...d, base: raster, layers }))
    reset()
    return true
  } catch (e) {
    toast(errorText(e, 'The crop couldn’t be applied. Try a smaller photo.'), 'error')
    return false
  } finally {
    useEditor.getState().setBusy(null)
  }
}

type Drag = {
  mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
  startX: number
  startY: number
  rect: Rect // in display px
}

/** Canvas view of the whole rotated photo with a draggable crop box. */
export function CropView() {
  const doc = useEditor((s) => s.doc)!
  const { spec, aspect } = useCrop()
  const desktop = useIsDesktop()
  const [wrapRef, size] = useElementSize<HTMLDivElement>()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drag = useRef<Drag | null>(null)

  const { fw, fh } = frameSize(doc.base.w, doc.base.h, spec.rot)
  const fit = fitInto(fw, fh, size.w, size.h, desktop ? 40 : 24)
  const FW = fw * fit.s
  const FH = fh * fit.s

  useEffect(() => {
    const c = canvasRef.current
    if (!c || !size.w) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = Math.round(FW * dpr)
    c.height = Math.round(FH * dpr)
    const r = previewRenderer()
    r.setSource(doc.base.preview, doc.base.id)
    r.render(paramsOf(doc))
    const ctx = ctx2d(c)
    ctx.clearRect(0, 0, c.width, c.height)
    drawFramed(ctx, r.canvas, doc.base.w, doc.base.h, spec, fit.s * dpr)
  }, [doc, spec, FW, FH, fit.s, size.w])

  const rect = { x: spec.rect.x * FW, y: spec.rect.y * FH, w: spec.rect.w * FW, h: spec.rect.h * FH }
  const ratio = ratioFor(aspect, fw, fh)
  const MIN = 40

  const onDown = (e: RPointerEvent) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-h]')
    if (!t) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { mode: t.dataset.h as Drag['mode'], startX: e.clientX, startY: e.clientY, rect }
  }

  const onMove = (e: RPointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    let { x, y, w, h } = d.rect
    if (d.mode === 'move') {
      x = Math.min(Math.max(0, x + dx), FW - w)
      y = Math.min(Math.max(0, y + dy), FH - h)
    } else if (d.mode.length === 2) {
      // corner: the opposite corner stays put
      const ax = d.mode.includes('w') ? x + w : x
      const ay = d.mode.includes('n') ? y + h : y
      const px = (d.mode.includes('w') ? x : x + w) + dx
      const py = (d.mode.includes('n') ? y : y + h) + dy
      const maxW = d.mode.includes('w') ? ax : FW - ax
      const maxH = d.mode.includes('n') ? ay : FH - ay
      let nw = Math.min(Math.max(MIN, Math.abs(px - ax)), maxW)
      let nh = Math.min(Math.max(MIN, Math.abs(py - ay)), maxH)
      if (ratio) {
        const r = ratio
        if (nw / nh > r) nw = nh * r
        else nh = nw / r
        if (nw > maxW) {
          nw = maxW
          nh = nw / r
        }
        if (nh > maxH) {
          nh = maxH
          nw = nh * r
        }
      }
      w = nw
      h = nh
      x = d.mode.includes('w') ? ax - nw : ax
      y = d.mode.includes('n') ? ay - nh : ay
    } else {
      if (d.mode === 'e') w = Math.min(Math.max(MIN, w + dx), FW - x)
      if (d.mode === 's') h = Math.min(Math.max(MIN, h + dy), FH - y)
      if (d.mode === 'w') {
        const nx = Math.min(Math.max(0, x + dx), x + w - MIN)
        w += x - nx
        x = nx
      }
      if (d.mode === 'n') {
        const ny = Math.min(Math.max(0, y + dy), y + h - MIN)
        h += y - ny
        y = ny
      }
    }
    useCrop.getState().set({ rect: { x: x / FW, y: y / FH, w: w / FW, h: h / FH } })
  }

  const onUp = () => {
    drag.current = null
  }

  const corners: Array<[Drag['mode'], string]> = [
    ['nw', '-left-1 -top-1 border-l-4 border-t-4 cursor-nwse-resize'],
    ['ne', '-right-1 -top-1 border-r-4 border-t-4 cursor-nesw-resize'],
    ['sw', '-left-1 -bottom-1 border-l-4 border-b-4 cursor-nesw-resize'],
    ['se', '-right-1 -bottom-1 border-r-4 border-b-4 cursor-nwse-resize'],
  ]

  return (
    <div ref={wrapRef} className="absolute inset-0 touch-none select-none overflow-hidden" data-testid="crop-view">
      <div
        className="absolute"
        style={{ left: fit.x, top: fit.y, width: FW, height: FH }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <canvas ref={canvasRef} style={{ width: FW, height: FH }} className="block" />
        <div
          data-h="move"
          className="absolute cursor-move outline outline-2 outline-white"
          style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, boxShadow: '0 0 0 9999px rgb(22 26 46 / 0.55)' }}
        >
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/60" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/60" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/60" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/60" />
          </div>
          {corners.map(([h, cls]) => (
            <div key={h} data-h={h} className={`absolute size-7 border-white ${cls}`} style={{ margin: -2 }}>
              <span className="absolute -inset-3" data-h={h} />
            </div>
          ))}
          {!ratio &&
            (['n', 's', 'e', 'w'] as const).map((h) => (
              <div
                key={h}
                data-h={h}
                className={`absolute ${
                  h === 'n' || h === 's' ? 'left-1/2 h-6 w-12 -translate-x-1/2 cursor-ns-resize' : 'top-1/2 h-12 w-6 -translate-y-1/2 cursor-ew-resize'
                } ${h === 'n' ? '-top-3' : h === 's' ? '-bottom-3' : h === 'e' ? '-right-3' : '-left-3'}`}
              >
                <span
                  className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ${
                    h === 'n' || h === 's' ? 'h-1 w-7' : 'h-7 w-1'
                  }`}
                />
              </div>
            ))}
        </div>
      </div>
    </div>
  )
}

export function CropPanel() {
  const { spec, aspect, set, setAspect, reset } = useCrop()
  const dirty = !isNoopCrop(spec)
  const rotate = (dir: 1 | -1) => {
    const rot = (((spec.rot + dir) % 4) + 4) % 4
    useCrop.setState({ spec: { ...spec, rot: rot as CropSpec['rot'] } })
    useCrop.getState().setAspect(aspect)
  }
  // Flip relative to the screen, whatever the current rotation.
  const flip = (axis: 'h' | 'v') => {
    const swap = spec.rot % 2 === 1
    if ((axis === 'h') !== swap) set({ flipX: !spec.flipX })
    else set({ flipY: !spec.flipY })
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Aspect ratio">
        {ASPECTS.map((a) => (
          <button key={a.id} className="chip" aria-pressed={aspect === a.id} onClick={() => setAspect(a.id)}>
            {a.ratio && (
              <span
                className="inline-block rounded-[3px] border-[1.5px] border-current"
                style={{ width: a.ratio >= 1 ? 16 : 16 * a.ratio, height: a.ratio >= 1 ? 16 / a.ratio : 16 }}
              />
            )}
            {a.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button className="icon-btn" onClick={() => rotate(-1)} aria-label="Rotate left" title="Rotate left">
          <Icon name="rotl" />
        </button>
        <button className="icon-btn" onClick={() => rotate(1)} aria-label="Rotate right" title="Rotate right">
          <Icon name="rotr" />
        </button>
        <button className="icon-btn" onClick={() => flip('h')} aria-label="Flip horizontally" title="Flip horizontally">
          <Icon name="fliph" />
        </button>
        <button className="icon-btn" onClick={() => flip('v')} aria-label="Flip vertically" title="Flip vertically">
          <Icon name="flipv" />
        </button>
        <div className="ml-2 min-w-40 flex-1 md:ml-0 md:mt-2 md:basis-full">
          <Slider
            label="Straighten"
            value={spec.angle}
            min={-45}
            max={45}
            step={0.5}
            resetTo={0}
            onChange={(v) => set({ angle: v })}
            format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}°`}
          />
        </div>
      </div>
      <div className="flex gap-2">
        <button className="btn-quiet flex-1" onClick={reset} disabled={!dirty}>
          Reset
        </button>
        <button className="btn-primary flex-[1.4] whitespace-nowrap px-4" onClick={() => applyCrop()} disabled={!dirty}>
          <Icon name="check" size={20} /> Apply crop
        </button>
      </div>
    </div>
  )
}
