import { useEffect, useMemo, useState } from 'react'
import { Icon, type IconName } from '../components/Icon'
import { Slider } from '../components/Slider'
import { FILTERS } from '../engine/filters'
import { ZERO_ADJUST, type Adjust } from '../engine/gl'
import { uid } from '../engine/image'
import { FONTS, loadFonts } from './fonts'
import { filterThumbs } from './render'
import { EMOJI, EMOJI_FONT, STICKERS, stickerUrl } from './stickers'
import { useEditor } from './store'
import type { Doc, Layer, StickerLayer, TextLayer } from './types'
import { Segmented, Swatches, Toggle, useIsDesktop } from './ui'

const useDoc = () => useEditor((s) => s.doc)!

/* ---------------- Adjust ---------------- */

const ADJUSTS: Array<{ key: keyof Adjust; label: string; min: number }> = [
  { key: 'brightness', label: 'Brightness', min: -100 },
  { key: 'contrast', label: 'Contrast', min: -100 },
  { key: 'saturation', label: 'Saturation', min: -100 },
  { key: 'warmth', label: 'Warmth', min: -100 },
  { key: 'sharpness', label: 'Sharpness', min: 0 },
  { key: 'vignette', label: 'Vignette', min: -100 },
]

export function AdjustPanel() {
  const doc = useDoc()
  const { begin, end, update, commit } = useEditor.getState()
  const desktop = useIsDesktop()
  const [active, setActive] = useState<keyof Adjust>('brightness')
  const set = (key: keyof Adjust, v: number) => update((d) => ({ ...d, adjust: { ...d.adjust, [key]: v } }))
  const changed = ADJUSTS.some((a) => doc.adjust[a.key] !== 0)
  const resetAll = () => commit((d) => ({ ...d, adjust: { ...ZERO_ADJUST } }))

  const slider = (a: (typeof ADJUSTS)[number]) => (
    <Slider
      key={a.key}
      label={a.label}
      value={doc.adjust[a.key]}
      min={a.min}
      resetTo={0}
      onStart={begin}
      onEnd={end}
      onChange={(v) => set(a.key, v)}
    />
  )

  if (desktop) {
    return (
      <div className="flex flex-col gap-3">
        {ADJUSTS.map(slider)}
        <button className="btn-quiet mt-2" onClick={resetAll} disabled={!changed}>
          Reset adjustments
        </button>
      </div>
    )
  }
  const a = ADJUSTS.find((x) => x.key === active)!
  return (
    <div className="flex flex-col gap-2">
      {slider(a)}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar" role="group" aria-label="Adjustment">
        {ADJUSTS.map((x) => (
          <button key={x.key} className="chip relative" aria-pressed={active === x.key} onClick={() => setActive(x.key)}>
            {x.label}
            {doc.adjust[x.key] !== 0 && <span className="size-1.5 rounded-full bg-lita" aria-label="changed" />}
          </button>
        ))}
        <button className="chip" onClick={resetAll} disabled={!changed}>
          <Icon name="reset" size={16} /> Reset
        </button>
      </div>
    </div>
  )
}

/* ---------------- Filters ---------------- */

export function FiltersPanel() {
  const doc = useDoc()
  const { begin, end, update, commit } = useEditor.getState()
  const desktop = useIsDesktop()
  const thumbs = useMemo(() => filterThumbs(doc.base.preview), [doc.base])
  const pick = (id: string) => commit((d) => (d.filterId === id ? d : { ...d, filterId: id }))

  return (
    <div className="flex flex-col gap-3">
      <div className={doc.filterId === 'none' ? 'invisible' : ''} aria-hidden={doc.filterId === 'none'}>
        <Slider
          label="Strength"
          value={doc.filterAmt}
          min={0}
          max={100}
          resetTo={80}
          onStart={begin}
          onEnd={end}
          onChange={(v) => update((d) => ({ ...d, filterAmt: v }))}
        />
      </div>
      <div
        className={desktop ? 'grid grid-cols-3 gap-2.5' : '-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar'}
        role="radiogroup"
        aria-label="Filters"
      >
        {FILTERS.map((f) => {
          const on = doc.filterId === f.id
          return (
            <button
              key={f.id}
              role="radio"
              aria-checked={on}
              onClick={() => pick(f.id)}
              className="group flex w-[72px] shrink-0 flex-col items-center gap-1 md:w-auto"
              data-filter={f.id}
            >
              <img
                src={thumbs[f.id]}
                alt=""
                className={`aspect-square w-full rounded-xl object-cover transition-shadow ${on ? 'ring-[3px] ring-lita ring-offset-2' : ''}`}
              />
              <span className={`text-xs ${on ? 'font-semibold text-lita-dark' : 'text-ink-2'}`}>{f.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------------- Layers: shared ---------------- */

function selectedLayer<K extends Layer['kind']>(doc: Doc, id: string | null, kind: K) {
  const l = doc.layers.find((x) => x.id === id)
  return l && l.kind === kind ? (l as Extract<Layer, { kind: K }>) : null
}

function addLayer(make: (doc: Doc) => Layer) {
  const s = useEditor.getState()
  if (!s.doc) return
  const layer = make(s.doc)
  s.commit((d) => ({ ...d, layers: [...d.layers, layer] }))
  s.select(layer.id)
}

function LayerActions({ layer }: { layer: Layer }) {
  const { commit, select } = useEditor.getState()
  const remove = () => {
    commit((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== layer.id) }))
    select(null)
  }
  const duplicate = () => {
    const off = Math.max(24, layer.scale * ('size' in layer ? layer.size : 100) * 0.15)
    addLayer(() => ({ ...layer, id: uid('l'), x: layer.x + off, y: layer.y + off }) as Layer)
  }
  return (
    <div className="flex gap-2">
      <button className="btn-quiet flex-1 px-3" onClick={duplicate}>
        <Icon name="copy" size={18} /> Duplicate
      </button>
      <button className="btn-quiet flex-1 px-3 text-danger" onClick={remove}>
        <Icon name="trash" size={18} /> Delete
      </button>
    </div>
  )
}

/* ---------------- Text ---------------- */

type TextSection = 'edit' | 'font' | 'color' | 'style'

export function TextPanel() {
  const doc = useDoc()
  const selectedId = useEditor((s) => s.selectedId)
  const desktop = useIsDesktop()
  const [section, setSection] = useState<TextSection>('edit')
  const layer = selectedLayer(doc, selectedId, 'text')
  const { begin, end, updateLayer } = useEditor.getState()

  useEffect(() => {
    loadFonts()
  }, [])

  const add = () =>
    addLayer((d) => {
      const size = Math.round(Math.min(d.base.w, d.base.h) * 0.09)
      const n = d.layers.length
      return {
        id: uid('l'),
        kind: 'text',
        text: 'Your text',
        font: 'bricolage',
        size,
        color: '#FFFFFF',
        align: 'center',
        outline: { on: false, color: '#161A2E', width: 0.08 },
        shadow: { on: true, color: '#161A2E', blur: 0.4 },
        x: d.base.w / 2 + (n % 3) * size * 0.4,
        y: d.base.h / 2 + (n % 3) * size * 0.6,
        rotation: 0,
        scale: 1,
        opacity: 1,
      } satisfies TextLayer
    })

  if (!layer) {
    return (
      <div className="flex flex-col items-start gap-3">
        <button className="btn-primary w-full md:w-auto" onClick={add}>
          <Icon name="plus" size={20} /> Add text
        </button>
        <p className="text-sm text-ink-2">Tap any text on the photo to change it. Drag to move, use the corners to resize and rotate.</p>
      </div>
    )
  }

  const set = (patch: Partial<TextLayer>) => updateLayer(layer.id, patch)

  const edit = (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Text</span>
        <textarea
          value={layer.text}
          rows={desktop ? 3 : 2}
          onFocus={begin}
          onBlur={end}
          onChange={(e) => updateLayer(layer.id, { text: e.target.value }, false)}
          className="w-full resize-none rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-base focus:border-lita focus:outline-none"
          data-testid="text-input"
        />
      </label>
      <Slider label="Size" value={Math.round(layer.scale * 100)} min={20} max={400} resetTo={100} format={(v) => `${v}%`} onStart={begin} onEnd={end} onChange={(v) => updateLayer(layer.id, { scale: v / 100 }, false)} />
    </div>
  )

  const fonts = (
    <div className={desktop ? 'grid grid-cols-2 gap-2' : '-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar'} role="radiogroup" aria-label="Font">
      {FONTS.map((f) => (
        <button
          key={f.id}
          role="radio"
          aria-checked={layer.font === f.id}
          onClick={() => set({ font: f.id })}
          className={`chip h-12 shrink-0 px-4 text-base ${layer.font === f.id ? 'border-lita bg-lita-soft text-lita-dark' : ''}`}
          style={{ fontFamily: `"${f.family}"`, fontWeight: f.style.replace('italic ', ''), fontStyle: f.style.startsWith('italic') ? 'italic' : 'normal' }}
        >
          {f.label}
        </button>
      ))}
    </div>
  )

  const color = (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Color</span>
      <Swatches value={layer.color} onChange={(c) => set({ color: c })} label="Text color" />
      <div className="mt-1 flex items-center gap-1" role="group" aria-label="Alignment">
        {(['left', 'center', 'right'] as const).map((a) => (
          <button
            key={a}
            className={`icon-btn ${layer.align === a ? 'bg-lita-soft text-lita-dark' : ''}`}
            aria-pressed={layer.align === a}
            onClick={() => set({ align: a })}
            aria-label={`Align ${a}`}
          >
            <Icon name={`align${a[0]}` as IconName} />
          </button>
        ))}
      </div>
    </div>
  )

  const style = (
    <div className="flex flex-col gap-1">
      <Toggle label="Outline" on={layer.outline.on} onChange={(on) => set({ outline: { ...layer.outline, on } })} />
      {layer.outline.on && (
        <div className="flex flex-col gap-2 pb-2">
          <Swatches value={layer.outline.color} onChange={(c) => set({ outline: { ...layer.outline, color: c } })} label="Outline color" />
          <Slider
            label="Outline width"
            value={Math.round(layer.outline.width * 100)}
            min={2}
            max={25}
            onStart={begin}
            onEnd={end}
            onChange={(v) => updateLayer(layer.id, { outline: { ...layer.outline, width: v / 100 } }, false)}
          />
        </div>
      )}
      <Toggle label="Shadow" on={layer.shadow.on} onChange={(on) => set({ shadow: { ...layer.shadow, on } })} />
      {layer.shadow.on && (
        <div className="flex flex-col gap-2 pb-2">
          <Swatches value={layer.shadow.color} onChange={(c) => set({ shadow: { ...layer.shadow, color: c } })} label="Shadow color" />
          <Slider
            label="Shadow softness"
            value={Math.round(layer.shadow.blur * 100)}
            min={0}
            max={100}
            onStart={begin}
            onEnd={end}
            onChange={(v) => updateLayer(layer.id, { shadow: { ...layer.shadow, blur: v / 100 } }, false)}
          />
        </div>
      )}
      <Slider label="Opacity" value={Math.round(layer.opacity * 100)} min={10} max={100} format={(v) => `${v}%`} onStart={begin} onEnd={end} onChange={(v) => updateLayer(layer.id, { opacity: v / 100 }, false)} />
    </div>
  )

  if (desktop) {
    return (
      <div className="flex flex-col gap-5">
        {edit}
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Font</span>
          {fonts}
        </div>
        {color}
        {style}
        <LayerActions layer={layer} />
        <button className="btn-ghost" onClick={add}>
          <Icon name="plus" size={18} /> Add another text
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <Segmented<TextSection>
        label="Text options"
        value={section}
        onChange={setSection}
        options={[
          { value: 'edit', label: 'Text' },
          { value: 'font', label: 'Font' },
          { value: 'color', label: 'Color' },
          { value: 'style', label: 'Style' },
        ]}
      />
      {section === 'edit' && (
        <>
          {edit}
          <LayerActions layer={layer} />
        </>
      )}
      {section === 'font' && fonts}
      {section === 'color' && color}
      {section === 'style' && style}
    </div>
  )
}

/* ---------------- Stickers ---------------- */

export function StickersPanel() {
  const doc = useDoc()
  const selectedId = useEditor((s) => s.selectedId)
  const [tab, setTab] = useState<'stickers' | 'emoji'>('stickers')
  const layer = selectedLayer(doc, selectedId, 'sticker')
  const { begin, end, updateLayer } = useEditor.getState()

  const add = (source: StickerLayer['source']) =>
    addLayer((d) => {
      const n = d.layers.length
      const size = Math.round(Math.min(d.base.w, d.base.h) * 0.26)
      const jitter = ((n % 5) - 2) * size * 0.18
      return {
        id: uid('l'),
        kind: 'sticker',
        source,
        size,
        x: d.base.w / 2 + jitter,
        y: d.base.h / 2 + jitter,
        rotation: 0,
        scale: 1,
        opacity: 1,
      }
    })

  return (
    <div className="flex flex-col gap-3">
      {layer && (
        <div className="flex flex-col gap-2 rounded-2xl bg-mist p-3">
          <Slider label="Size" value={Math.round(layer.scale * 100)} min={20} max={400} resetTo={100} format={(v) => `${v}%`} onStart={begin} onEnd={end} onChange={(v) => updateLayer(layer.id, { scale: v / 100 }, false)} />
          <Slider label="Opacity" value={Math.round(layer.opacity * 100)} min={10} max={100} format={(v) => `${v}%`} onStart={begin} onEnd={end} onChange={(v) => updateLayer(layer.id, { opacity: v / 100 }, false)} />
          <LayerActions layer={layer} />
        </div>
      )}
      <Segmented
        label="Sticker type"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'stickers', label: 'Stickers' },
          { value: 'emoji', label: 'Emoji' },
        ]}
      />
      {tab === 'stickers' ? (
        <div className="grid max-h-[30vh] grid-cols-5 gap-1.5 overflow-y-auto md:max-h-none md:grid-cols-4" aria-label="Stickers">
          {STICKERS.map((s) => (
            <button
              key={s.id}
              className="grid aspect-square place-items-center rounded-xl hover:bg-mist active:bg-line"
              onClick={() => add({ type: 'svg', id: s.id })}
              aria-label={`Add ${s.label} sticker`}
              title={s.label}
            >
              <img src={stickerUrl(s.id)} alt="" className="size-[78%]" draggable={false} />
            </button>
          ))}
        </div>
      ) : (
        <div className="grid max-h-[30vh] grid-cols-7 gap-1 overflow-y-auto md:max-h-none md:grid-cols-6" aria-label="Emoji">
          {EMOJI.map((e) => (
            <button
              key={e}
              className="grid aspect-square place-items-center rounded-xl text-[26px] hover:bg-mist active:bg-line"
              style={{ fontFamily: EMOJI_FONT }}
              onClick={() => add({ type: 'emoji', char: e })}
              aria-label={`Add ${e}`}
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
