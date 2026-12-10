import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { FILTER_BY_ID } from '../engine/filters'
import { GLRenderer, ZERO_ADJUST, type Adjust } from '../engine/gl'

export type Look = { filterId: string; amount: number; adjust?: Partial<Adjust> }

/** Before/after comparison. The "after" side is rendered live by the editor's WebGL engine. */
/** Pass `afterSrc` to compare against a finished image instead of a live-rendered look. */
export function BeforeAfter({ src, alt, look, afterSrc, intro = true }: { src: string; alt: string; look?: Look; afterSrc?: string; intro?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<GLRenderer | null>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [pos, setPos] = useState(intro ? 90 : 50)
  const touched = useRef(false)
  const [glFailed, setGlFailed] = useState(false)

  useEffect(() => {
    const i = new Image()
    i.src = src
    i.decode().then(() => setImg(i), () => {})
  }, [src])

  useEffect(() => {
    if (!img || !canvasRef.current || !look) return
    try {
      rendererRef.current ??= new GLRenderer(canvasRef.current)
      const r = rendererRef.current
      r.setSource(img, src)
      r.render({ adjust: { ...ZERO_ADJUST, ...look.adjust }, filter: FILTER_BY_ID[look.filterId] ?? null, amount: look.amount })
    } catch {
      setGlFailed(true)
    }
  }, [img, look, src])

  // One deliberate intro: the handle sweeps from the edge to the middle.
  useEffect(() => {
    if (!intro || !img) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPos(50)
      return
    }
    const start = performance.now() + 350
    let raf = 0
    const tick = (t: number) => {
      if (touched.current) return
      const k = Math.min(1, Math.max(0, (t - start) / 1100))
      const e = 1 - Math.pow(1 - k, 3)
      setPos(90 - 40 * e)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [intro, img])

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setPos(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)))
  }
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0
    if (!d) return
    e.preventDefault()
    touched.current = true
    setPos((p) => Math.max(0, Math.min(100, p + d)))
  }

  return (
    <div
      className="relative aspect-square w-full touch-pan-y select-none overflow-hidden rounded-[28px] bg-mist"
      onPointerDown={(e) => {
        touched.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        move(e)
      }}
      onPointerMove={(e) => e.buttons && move(e)}
    >
      <img src={src} alt={alt} className="absolute inset-0 size-full object-cover" draggable={false} />
      {afterSrc ? (
        <img src={afterSrc} alt="" className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 0 0 ${pos}%)` }} draggable={false} />
      ) : (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 size-full"
          style={{ clipPath: `inset(0 0 0 ${pos}%)`, display: glFailed ? 'none' : undefined }}
          aria-hidden="true"
        />
      )}
      <span className="pointer-events-none absolute left-3 top-3 rounded-pill bg-ink/70 px-3 py-1 text-xs font-semibold text-white">Before</span>
      <span className="pointer-events-none absolute right-3 top-3 rounded-pill bg-paper/90 px-3 py-1 text-xs font-semibold text-ink">After</span>
      <div className="pointer-events-none absolute inset-y-0" style={{ left: `${pos}%` }}>
        <div className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-sun" />
        <div
          role="slider"
          tabIndex={0}
          aria-label="Compare before and after"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pos)}
          onKeyDown={onKey}
          className="pointer-events-auto absolute top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full bg-sun text-ink shadow-[0_4px_16px_rgb(22_26_46/0.25)]"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 7-5 5 5 5M15 7l5 5-5 5" />
          </svg>
        </div>
      </div>
    </div>
  )
}
