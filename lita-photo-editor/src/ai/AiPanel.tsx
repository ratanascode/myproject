import type { ReactNode } from 'react'
import { Icon, type IconName } from '../components/Icon'
import { Slider } from '../components/Slider'
import { pickFiles } from '../editor/files'
import { useEditor } from '../editor/store'
import { Confirm, Segmented, Swatches, useIsDesktop } from '../editor/ui'
import { EXTEND_TARGETS, extendSides } from './compose'
import { cutoutDownloadSize } from './cutout'
import {
  applyAiPending,
  discardAi,
  eraseObjects,
  extendPhoto,
  removeBackground,
  setBackgroundImage,
  setMode,
  setReference,
  stylePhoto,
  useAi,
  type AiMode,
  type ArtStyle,
  type BackdropKind,
} from './store'

type ToolInfo = { id: AiMode; label: string; desc: string; icon: IconName; online: boolean }

const AI_TOOLS: ToolInfo[] = [
  { id: 'cutout', label: 'Remove background', desc: 'Cut out the subject, then put a color, blur or another photo behind it.', icon: 'cutout', online: false },
  { id: 'erase', label: 'Remove object', desc: 'Paint over something and it disappears.', icon: 'eraser', online: true },
  { id: 'extend', label: 'Extend photo', desc: 'Grow the edges to fit a new shape.', icon: 'expand', online: true },
  { id: 'style', label: 'Art styles', desc: 'Turn your photo into anime, paint or a 3D cartoon.', icon: 'palette', online: true },
  { id: 'match', label: 'Color match', desc: 'Borrow the colors and mood of another photo.', icon: 'drop', online: false },
]

function Where({ online }: { online: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-pill px-2 py-0.5 text-[11px] font-semibold ${
        online ? 'bg-sun-soft text-ink' : 'bg-mist text-ink-2'
      }`}
    >
      {online ? 'Online' : 'On device'}
    </span>
  )
}

const OnlineNote = () => <p className="text-xs text-ink-3">Your photo is sent to our AI partner to make this edit. Lita doesn’t keep it.</p>

async function choosePhoto(then: (f: File) => void) {
  const [f] = await pickFiles()
  if (f) then(f)
}

/** Open a sub-tool, applying any unapplied preview of the previous one first. */
async function go(mode: AiMode | null) {
  await applyAiPending()
  if (mode === 'erase') useEditor.getState().select(null)
  setMode(mode)
}

function Home() {
  const desktop = useIsDesktop()
  if (desktop) {
    return (
      <div className="flex flex-col gap-2">
        {AI_TOOLS.map((t) => (
          <button
            key={t.id}
            onClick={() => go(t.id)}
            className="flex items-start gap-3 rounded-2xl border border-line p-3 text-left transition-colors hover:border-lita hover:bg-lita-soft/50"
            data-ai={t.id}
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lita-soft text-lita">
              <Icon name={t.icon} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{t.label}</span>
                <Where online={t.online} />
              </span>
              <span className="mt-0.5 block text-sm text-ink-2">{t.desc}</span>
            </span>
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="-mx-4 flex gap-1 overflow-x-auto px-3 pb-1 no-scrollbar" role="group" aria-label="AI tools">
      {AI_TOOLS.map((t) => (
        <button key={t.id} onClick={() => go(t.id)} className="flex w-[78px] shrink-0 flex-col items-center gap-1.5 rounded-2xl py-1.5 text-center" data-ai={t.id}>
          <span className="grid size-12 place-items-center rounded-2xl bg-lita-soft text-lita">
            <Icon name={t.icon} size={24} />
          </span>
          <span className="text-xs font-semibold leading-tight">{t.label}</span>
          <span className="text-[10px] font-medium leading-none text-ink-3">{t.online ? 'Online' : 'On device'}</span>
        </button>
      ))}
    </div>
  )
}

function Actions({ onCancel, onApply, applyLabel = 'Apply', disabled }: { onCancel: () => void; onApply: () => void; applyLabel?: string; disabled?: boolean }) {
  return (
    <div className="flex gap-2">
      <button className="btn-quiet flex-1" onClick={onCancel}>
        Cancel
      </button>
      <button className="btn-primary flex-[1.4] whitespace-nowrap px-4" onClick={onApply} disabled={disabled} data-testid="apply-ai">
        <Icon name="check" size={20} /> {applyLabel}
      </button>
    </div>
  )
}

function CutoutPanel() {
  const baseId = useEditor((s) => s.doc?.base.id)
  const { mask, bgKind, bgColor, bgBlur, bgImage } = useAi()
  const ready = mask?.baseId === baseId
  if (!ready) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-2">
          Lita finds the main subject and removes everything behind it, right on your device. The first time, this downloads about {cutoutDownloadSize()}.
        </p>
        <button className="btn-primary" onClick={removeBackground} data-testid="remove-bg">
          <Icon name="cutout" size={20} /> Remove background
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <Segmented<BackdropKind>
        label="New background"
        value={bgKind}
        onChange={(v) => (v === 'image' && !bgImage ? choosePhoto(setBackgroundImage) : useAi.setState({ bgKind: v }))}
        options={[
          { value: 'none', label: 'None' },
          { value: 'color', label: 'Color' },
          { value: 'blur', label: 'Blur' },
          { value: 'image', label: 'Photo' },
        ]}
      />
      {bgKind === 'none' && <p className="text-sm text-ink-2">Transparent. Save as PNG to keep it.</p>}
      {bgKind === 'color' && <Swatches label="Background color" value={bgColor} onChange={(c) => useAi.setState({ bgColor: c })} />}
      {bgKind === 'blur' && <Slider label="Blur" value={bgBlur} min={10} max={100} onChange={(v) => useAi.setState({ bgBlur: v })} />}
      {bgKind === 'image' && (
        <button className="btn-quiet" onClick={() => choosePhoto(setBackgroundImage)}>
          <Icon name="image" size={20} /> Choose another photo
        </button>
      )}
      <Actions onCancel={discardAi} onApply={applyAiPending} applyLabel="Apply background" />
    </div>
  )
}

function ErasePanel() {
  const { strokes, brushSize, brushErase } = useAi()
  const painted = strokes.some((s) => !s.erase)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">Paint over what you want to remove, then tap Remove.</p>
      <Slider label="Brush size" value={brushSize} min={12} max={120} onChange={(v) => useAi.setState({ brushSize: v })} />
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <Segmented<'paint' | 'unpaint'>
            label="Brush"
            value={brushErase ? 'unpaint' : 'paint'}
            onChange={(v) => useAi.setState({ brushErase: v === 'unpaint' })}
            options={[
              { value: 'paint', label: 'Paint' },
              { value: 'unpaint', label: 'Unpaint' },
            ]}
          />
        </div>
        <button className="icon-btn" onClick={() => useAi.setState({ strokes: [] })} disabled={!strokes.length} aria-label="Clear painting" title="Clear painting">
          <Icon name="trash" />
        </button>
      </div>
      <button className="btn-primary" onClick={eraseObjects} disabled={!painted} data-testid="erase-run">
        <Icon name="eraser" size={20} /> Remove
      </button>
      <OnlineNote />
    </div>
  )
}

function ExtendPanel() {
  const doc = useEditor((s) => s.doc)
  const extendTo = useAi((s) => s.extendTo)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">Pick a new shape. AI fills in the striped edges to match your photo.</p>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="New shape">
        {EXTEND_TARGETS.map((t) => {
          const possible = !!doc && !!extendSides(doc.base.w, doc.base.h, t.id)
          return (
            <button
              key={t.id}
              className="chip"
              aria-pressed={extendTo === t.id}
              disabled={!possible}
              title={possible ? undefined : 'Your photo already has this shape'}
              onClick={() => useAi.setState({ extendTo: extendTo === t.id ? null : t.id })}
            >
              {t.label}
            </button>
          )
        })}
      </div>
      <button className="btn-primary" onClick={extendPhoto} disabled={!extendTo} data-testid="extend-run">
        <Icon name="expand" size={20} /> Extend photo
      </button>
      <OnlineNote />
    </div>
  )
}

const STYLE_TILES: Array<{ id: ArtStyle; label: string; bg: string; art: ReactNode }> = [
  {
    id: 'anime',
    label: 'Anime',
    bg: '#FFE3EE',
    art: <path d="M24 9l3.6 9.6L37 22l-9.4 3.4L24 35l-3.6-9.6L11 22l9.4-3.4z" fill="#FF4F8B" />,
  },
  {
    id: 'oil',
    label: 'Oil painting',
    bg: '#FFF0D4',
    art: <path d="M9 31c6-9 12-14 20-15 4-.5 7 1 9 3-5 0-9 2-13 6s-9 7-16 6z" fill="#C9790E" />,
  },
  {
    id: 'watercolor',
    label: 'Watercolor',
    bg: '#E2F1FF',
    art: (
      <>
        <circle cx="19" cy="21" r="9" fill="#3B97E3" opacity=".55" />
        <circle cx="29" cy="26" r="9" fill="#3DD6A3" opacity=".55" />
      </>
    ),
  },
  {
    id: 'cartoon3d',
    label: '3D cartoon',
    bg: '#EEE8FF',
    art: (
      <>
        <defs>
          <radialGradient id="ball" cx="38%" cy="34%" r="70%">
            <stop offset="0" stopColor="#fff" />
            <stop offset=".35" stopColor="#A98BFF" />
            <stop offset="1" stopColor="#5B3FD9" />
          </radialGradient>
        </defs>
        <circle cx="24" cy="23" r="12" fill="url(#ball)" />
      </>
    ),
  },
]

function StylePanel() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">Tap a style. AI repaints your photo in about 20 seconds; you can undo it.</p>
      <div className="grid grid-cols-4 gap-2">
        {STYLE_TILES.map((t) => (
          <button key={t.id} onClick={() => stylePhoto(t.id)} className="group flex flex-col items-center gap-1.5 text-center" data-style={t.id}>
            <span className="grid aspect-square w-full max-w-20 place-items-center rounded-2xl ring-lita transition-shadow group-hover:ring-2" style={{ background: t.bg }}>
              <svg viewBox="0 0 48 44" className="w-3/4" aria-hidden="true">
                {t.art}
              </svg>
            </span>
            <span className="text-xs font-semibold leading-tight">{t.label}</span>
          </button>
        ))}
      </div>
      <OnlineNote />
    </div>
  )
}

function MatchPanel() {
  const { reference, matchAmount } = useAi()
  if (!reference) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-2">Choose a photo whose colors you love. Lita copies its palette and mood onto yours, on your device.</p>
        <button className="btn-primary" onClick={() => choosePhoto(setReference)} data-testid="match-pick">
          <Icon name="image" size={20} /> Choose reference photo
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <img src={reference.thumb} alt="Reference photo" className="size-12 rounded-xl object-cover" />
        <span className="flex-1 text-sm font-medium">Reference photo</span>
        <button className="btn-ghost min-h-10 px-3 text-sm" onClick={() => choosePhoto(setReference)}>
          Change
        </button>
      </div>
      <Slider label="Strength" value={matchAmount} min={0} max={100} onChange={(v) => useAi.setState({ matchAmount: v })} />
      <Actions onCancel={discardAi} onApply={applyAiPending} applyLabel="Apply colors" />
    </div>
  )
}

export function AiPanel() {
  const mode = useAi((s) => s.mode)
  if (!mode) return <Home />
  const info = AI_TOOLS.find((t) => t.id === mode)!
  return (
    <div className="flex flex-col gap-3">
      <div className="-ml-2 flex items-center gap-1">
        <button className="icon-btn" onClick={() => go(null)} aria-label="All AI tools" title="All AI tools" data-testid="ai-back">
          <Icon name="left" />
        </button>
        <h3 className="flex-1 font-semibold">{info.label}</h3>
        <Where online={info.online} />
      </div>
      {mode === 'cutout' && <CutoutPanel />}
      {mode === 'erase' && <ErasePanel />}
      {mode === 'extend' && <ExtendPanel />}
      {mode === 'style' && <StylePanel />}
      {mode === 'match' && <MatchPanel />}
    </div>
  )
}

/** Dialogs that can outlive the panel (rendered by the editor page). */
export function AiDialogs() {
  const consent = useAi((s) => s.consent)
  if (!consent) return null
  return (
    <Confirm
      title="Use an online AI tool?"
      body="To make this edit, your photo is sent to Lita’s server and on to our AI partner, fal.ai, which processes it under its own privacy policy. Lita doesn’t keep your photo. Everything else you do stays on your device."
      confirmLabel="Continue"
      cancelLabel="Not now"
      onConfirm={() => consent(true)}
      onCancel={() => consent(false)}
    />
  )
}
