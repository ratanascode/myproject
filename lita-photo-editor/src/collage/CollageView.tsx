import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type WheelEvent as RWheelEvent } from 'react'
import { Icon } from '../components/Icon'
import { Slider } from '../components/Slider'
import { decodeImage, decodeUrl, makeRaster } from '../engine/image'
import { pickFiles, SAMPLES } from '../editor/files'
import { useEditor } from '../editor/store'
import { errorText, nextFrame, Segmented, Swatches, toast, useElementSize, useIsDesktop } from '../editor/ui'
import {
  cellRects,
  COLLAGE_ASPECTS,
  collageSize,
  drawCollage,
  MAX_PHOTOS,
  photoCount,
  photoPlacement,
  photoRaster,
  renderCollage,
  TEMPLATE_BY_ID,
  templatesFor,
  useCollage,
  type Collage,
  type Template,
} from './model'

/** Decode files (or sample URLs) and add them to the collage. */
export async function addCollagePhotos(srcs: Array<File | string>, at?: number) {
  if (!srcs.length) return
  const room = MAX_PHOTOS - photoCount(useCollage.getState().doc) + (at !== undefined && useCollage.getState().doc.slots[at]?.photo ? 1 : 0)
  if (srcs.length > room) toast(`A collage holds up to ${MAX_PHOTOS} photos, so only the first ${Math.max(0, room)} were added.`)
  const list = srcs.slice(0, Math.max(0, room))
  if (!list.length) return
  const ed = useEditor.getState()
  ed.setBusy({ label: list.length > 1 ? 'Adding photos…' : 'Adding photo…', progress: list.length > 1 ? 0 : undefined })
  await nextFrame()
  const rasters = []
  try {
    for (let i = 0; i < list.length; i++) {
      const s = list[i]
      const c = typeof s === 'string' ? await decodeUrl(s) : await decodeImage(s, s.name)
      rasters.push(photoRaster(c))
      if (list.length > 1) ed.setBusy({ label: 'Adding photos…', progress: (i + 1) / list.length })
    }
  } catch (e) {
    toast(errorText(e, 'One of the photos couldn’t be opened. Try a JPG or PNG.'), 'error')
  } finally {
    ed.setBusy(null)
  }
  if (rasters.length) useCollage.getState().addPhotos(rasters, at)
}

export async function collageToEditor() {
  const c = useCollage.getState().doc
  if (!photoCount(c)) return
  const ed = useEditor.getState()
  ed.setBusy({ label: 'Preparing collage…' })
  await nextFrame()
  try {
    ed.open(makeRaster(renderCollage(c)))
    ed.setTool('adjust')
  } catch (e) {
    toast(errorText(e), 'error')
  } finally {
    useEditor.getState().setBusy(null)
  }
}

export function CollageCanvas() {
  const { doc, selected } = useCollage()
  const desktop = useIsDesktop()
  const [wrapRef, size] = useElementSize<HTMLDivElement>()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ i: number; x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null)

  const full = collageSize(doc.aspect, 1000)
  const pad = desktop ? 40 : 16
  const s = Math.max(0.01, Math.min((size.w - pad * 2) / full.w, (size.h - pad * 2) / full.h))
  const W = Math.round(full.w * s)
  const H = Math.round(full.h * s)
  const rects = cellRects(doc, W, H)

  useEffect(() => {
    const c = canvasRef.current
    if (!c || !W) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = Math.round(W * dpr)
    c.height = Math.round(H * dpr)
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawCollage(ctx, doc, W, H, { full: false, placeholders: true })
  }, [doc, W, H])

  const hit = (e: RPointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    return rects.findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h)
  }

  const onDown = (e: RPointerEvent) => {
    const i = hit(e)
    if (i < 0) {
      useCollage.getState().select(null)
      return
    }
    const slot = doc.slots[i]
    useCollage.getState().select(i)
    if (!slot.photo) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { i, x: e.clientX, y: e.clientY, ox: slot.ox, oy: slot.oy, moved: false }
    useCollage.getState().begin()
  }
  const onMove = (e: RPointerEvent) => {
    const d = drag.current
    if (!d) return
    const slot = doc.slots[d.i]
    const p = photoPlacement(slot, rects[d.i])
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
    const clamp = (v: number) => Math.max(-1, Math.min(1, v))
    useCollage.getState().update((c) => ({
      ...c,
      slots: c.slots.map((x, j) =>
        j === d.i ? { ...x, ox: p.maxX > 0.5 ? clamp(d.ox - dx / p.maxX) : 0, oy: p.maxY > 0.5 ? clamp(d.oy - dy / p.maxY) : 0 } : x,
      ),
    }))
  }
  const onUp = async (e: RPointerEvent) => {
    const d = drag.current
    drag.current = null
    if (d) useCollage.getState().end()
    if (!d) {
      const i = hit(e)
      if (i >= 0 && !doc.slots[i].photo) addCollagePhotos(await pickFiles({ multiple: true }), i)
    }
  }
  const onWheel = (e: RWheelEvent) => {
    const i = selected
    if (i === null || !doc.slots[i]?.photo) return
    const st = useCollage.getState()
    st.begin()
    st.update((c) => ({ ...c, slots: c.slots.map((x, j) => (j === i ? { ...x, zoom: Math.max(1, Math.min(3, x.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06))) } : x)) }))
    st.end()
  }

  const sel = selected !== null && selected < rects.length ? rects[selected] : null
  const empty = photoCount(doc) === 0

  return (
    <div ref={wrapRef} className="absolute inset-0 select-none" data-testid="collage-view">
      {W > 0 && (
        <div
          className="absolute touch-none shadow-[0_2px_24px_rgb(22_26_46/0.10)]"
          style={{ left: (size.w - W) / 2, top: (size.h - H) / 2, width: W, height: H }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => {
            drag.current = null
            useCollage.getState().end()
          }}
          onWheel={onWheel}
        >
          <canvas ref={canvasRef} style={{ width: W, height: H }} className="block" aria-label="Collage preview" />
          {sel && (
            <div
              className="pointer-events-none absolute rounded-[4px] outline outline-[3px] outline-lita"
              style={{ left: sel.x, top: sel.y, width: sel.w, height: sel.h }}
            />
          )}
        </div>
      )}
      {empty && (
        <div className="absolute inset-0 grid place-items-center p-6">
          <div className="sheet-in flex max-w-xs flex-col items-center gap-3 rounded-3xl bg-paper p-6 text-center shadow-xl">
            <h2 className="font-display text-xl font-bold">Make a collage</h2>
            <p className="text-sm text-ink-2">Pick 2 to 6 photos. You can change the layout, borders and spacing after.</p>
            <button className="btn-primary w-full" onClick={async () => addCollagePhotos(await pickFiles({ multiple: true }))}>
              <Icon name="image" size={20} /> Choose photos
            </button>
            <button className="btn-ghost w-full" onClick={() => addCollagePhotos(SAMPLES.map((x) => x.url))}>
              Try with sample photos
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function TemplateThumb({ t, active, aspect, onClick }: { t: Template; active: boolean; aspect: number; onClick: () => void }) {
  const W = aspect >= 1 ? 44 : 44 * aspect
  const H = aspect >= 1 ? 44 / aspect : 44
  return (
    <button
      role="radio"
      aria-checked={active}
      aria-label={`Layout ${t.id}`}
      onClick={onClick}
      className={`grid size-14 shrink-0 place-items-center rounded-xl border ${active ? 'border-lita bg-lita-soft' : 'border-line bg-paper'}`}
    >
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {t.cells.map(([x, y, w, h], i) => (
          <rect
            key={i}
            x={x * W + 1.5}
            y={y * H + 1.5}
            width={Math.max(1, w * W - 3)}
            height={Math.max(1, h * H - 3)}
            rx={2}
            fill={active ? '#2D4BFF' : '#C5CBDA'}
          />
        ))}
      </svg>
    </button>
  )
}

type Section = 'layout' | 'size' | 'borders' | 'color'

export function CollagePanel() {
  const { doc, selected, begin, end, update, commit } = useCollage()
  const desktop = useIsDesktop()
  const [section, setSection] = useState<Section>('layout')
  const count = photoCount(doc)
  const cells = TEMPLATE_BY_ID[doc.templateId].cells.length
  const [n, setN] = useState(Math.max(2, cells))
  useEffect(() => setN(cells), [cells])
  const ratio = COLLAGE_ASPECTS.find((a) => a.id === doc.aspect)!.ratio
  const setNum = (key: 'border' | 'gap' | 'radius') => (v: number) => update((c) => ({ ...c, [key]: v }))

  const slot = selected !== null && selected < cells ? doc.slots[selected] : null
  const swap = (dir: -1 | 1) => {
    if (selected === null) return
    const j = (selected + dir + cells) % cells
    commit((c) => {
      const slots = [...c.slots]
      ;[slots[selected], slots[j]] = [slots[j], slots[selected]]
      return { ...c, slots }
    })
    useCollage.getState().select(j)
  }
  const removePhoto = () => selected !== null && commit((c) => ({ ...c, slots: c.slots.map((s, i) => (i === selected ? { photo: null, zoom: 1, ox: 0, oy: 0 } : s)) }))
  const setZoom = (v: number) => update((c: Collage) => ({ ...c, slots: c.slots.map((s, i) => (i === selected ? { ...s, zoom: v / 100 } : s)) }))

  const cellBar = slot?.photo ? (
    <div className="flex flex-col gap-2 rounded-2xl bg-mist p-3">
      <Slider label="Zoom" value={Math.round(slot.zoom * 100)} min={100} max={300} resetTo={100} format={(v) => `${v}%`} onStart={begin} onEnd={end} onChange={setZoom} />
      <div className="flex gap-1">
        <button className="icon-btn" onClick={() => swap(-1)} aria-label="Move photo to previous cell" title="Move back">
          <Icon name="left" />
        </button>
        <button className="icon-btn" onClick={() => swap(1)} aria-label="Move photo to next cell" title="Move forward">
          <Icon name="right" />
        </button>
        <button className="btn-quiet flex-1 px-3" onClick={async () => addCollagePhotos(await pickFiles(), selected!)}>
          Replace
        </button>
        <button className="btn-quiet px-3 text-danger" onClick={removePhoto} aria-label="Remove photo">
          <Icon name="trash" size={18} />
        </button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-ink-2">Drag the photo to reposition it inside its cell.</p>
        <button className="btn-ghost min-h-9 px-3 text-sm md:hidden" onClick={() => useCollage.getState().select(null)}>
          Done
        </button>
      </div>
    </div>
  ) : null

  const layout = (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2" role="group" aria-label="Number of photos">
        {[2, 3, 4, 5, 6].map((k) => (
          <button
            key={k}
            className="chip min-w-11 flex-1 px-0"
            aria-pressed={n === k}
            onClick={() => {
              setN(k)
              commit((c) => ({ ...c, templateId: templatesFor(k)[0].id }))
            }}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar md:mx-0 md:flex-wrap md:px-0" role="radiogroup" aria-label="Layout">
        {templatesFor(n).map((t) => (
          <TemplateThumb key={t.id} t={t} aspect={ratio} active={doc.templateId === t.id} onClick={() => commit((c) => ({ ...c, templateId: t.id }))} />
        ))}
      </div>
    </div>
  )
  const sizes = (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Collage shape">
      {COLLAGE_ASPECTS.map((a) => (
        <button key={a.id} className="chip" aria-pressed={doc.aspect === a.id} onClick={() => commit((c) => ({ ...c, aspect: a.id }))}>
          <span className="inline-block rounded-[3px] border-[1.5px] border-current" style={{ width: a.ratio >= 1 ? 16 : 16 * a.ratio, height: a.ratio >= 1 ? 16 / a.ratio : 16 }} />
          {a.id}
        </button>
      ))}
    </div>
  )
  const borders = (
    <div className="flex flex-col gap-2">
      <Slider label="Border" value={doc.border} min={0} max={80} onStart={begin} onEnd={end} onChange={setNum('border')} resetTo={24} />
      <Slider label="Spacing" value={doc.gap} min={0} max={80} onStart={begin} onEnd={end} onChange={setNum('gap')} resetTo={18} />
      <Slider label="Corners" value={doc.radius} min={0} max={80} onStart={begin} onEnd={end} onChange={setNum('radius')} resetTo={12} />
    </div>
  )
  const color = (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Background</span>
      <Swatches value={doc.bg} onChange={(bg) => commit((c) => ({ ...c, bg }))} label="Background color" />
    </div>
  )
  const actions = (
    <div className="flex gap-2">
      <button className="btn-quiet flex-1 px-3" onClick={async () => addCollagePhotos(await pickFiles({ multiple: true }))} disabled={count >= MAX_PHOTOS}>
        <Icon name="plus" size={18} /> Add photos
      </button>
      <button className="btn-primary flex-1 px-3" onClick={collageToEditor} disabled={!count}>
        Edit as photo
      </button>
    </div>
  )

  if (desktop) {
    return (
      <div className="flex flex-col gap-5">
        {cellBar}
        <Group title="Layout">{layout}</Group>
        <Group title="Shape">{sizes}</Group>
        <Group title="Borders">{borders}</Group>
        {color}
        {actions}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {cellBar ?? (
        <>
          <Segmented<Section>
            label="Collage options"
            value={section}
            onChange={setSection}
            options={[
              { value: 'layout', label: 'Layout' },
              { value: 'size', label: 'Shape' },
              { value: 'borders', label: 'Borders' },
              { value: 'color', label: 'Color' },
            ]}
          />
          {section === 'layout' && layout}
          {section === 'size' && sizes}
          {section === 'borders' && borders}
          {section === 'color' && color}
          {actions}
        </>
      )}
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {children}
    </section>
  )
}
