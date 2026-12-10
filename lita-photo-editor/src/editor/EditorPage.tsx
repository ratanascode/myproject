import { useEffect, useState, type DragEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CollageCanvas, CollagePanel } from '../collage/CollageView'
import { AiDialogs, AiPanel } from '../ai/AiPanel'
import { applyAiPending } from '../ai/store'
import { applyPortrait, PortraitPanel } from '../portrait/PortraitPanel'
import { collageSize, photoCount, renderCollage, useCollage } from '../collage/model'
import { Icon } from '../components/Icon'
import { Logo } from '../components/Logo'
import { Slider } from '../components/Slider'
import { applyCrop, CropPanel, CropView, useCrop } from './crop'
import { openPhoto, pickFiles, SAMPLES } from './files'
import { AdjustPanel, FiltersPanel, StickersPanel, TextPanel } from './panels'
import { canShareFiles, downloadBlob, encode, fileName, renderDoc, type SaveFormat } from './render'
import { useEditor } from './store'
import { TOOL_IDS, TOOLS } from './tools'
import type { ToolId } from './types'
import { BusyOverlay, Confirm, errorText, nextFrame, Segmented, Sheet, toast, Toasts, useIsDesktop } from './ui'
import { Viewport } from './Viewport'

const isTouch = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

function switchTool(next: ToolId) {
  const s = useEditor.getState()
  if (s.tool === next) return
  if (s.tool === 'crop') void applyCrop()
  if (s.tool === 'portrait') void applyPortrait()
  if (s.tool === 'ai') void applyAiPending()
  if (next === 'crop') useCrop.getState().reset()
  s.select(null)
  s.setTool(next)
}

function ToolPanel({ tool }: { tool: ToolId }) {
  switch (tool) {
    case 'crop':
      return <CropPanel />
    case 'adjust':
      return <AdjustPanel />
    case 'filters':
      return <FiltersPanel />
    case 'portrait':
      return <PortraitPanel />
    case 'ai':
      return <AiPanel />
    case 'text':
      return <TextPanel />
    case 'stickers':
      return <StickersPanel />
    case 'collage':
      return <CollagePanel />
    default:
      return null
  }
}

function Uploader({ tool }: { tool: ToolId }) {
  const [over, setOver] = useState(false)
  const toolName = TOOLS.find((t) => t.id === tool)?.label
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith('image/')) ?? e.dataTransfer.files[0]
    if (f) openPhoto(f)
  }
  const choose = async (camera = false) => {
    const [f] = await pickFiles({ camera })
    if (f) openPhoto(f)
  }
  return (
    <div
      className="absolute inset-0 grid place-items-center overflow-y-auto p-4"
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      data-testid="uploader"
    >
      <div
        className={`flex w-full max-w-md flex-col items-center gap-4 rounded-[28px] border-2 border-dashed px-6 py-8 text-center transition-colors ${
          over ? 'border-lita bg-lita-soft' : 'border-line bg-paper'
        }`}
      >
        <div className="grid size-14 place-items-center rounded-2xl bg-lita-soft text-lita">
          <Icon name="image" size={28} />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Open a photo</h1>
          <p className="mt-1 text-ink-2">
            {isTouch() ? 'Pick one from your gallery or take a new one.' : 'Drop a photo here, or choose one from your computer.'}
            {toolName && tool !== 'adjust' ? ` You’ll start in ${toolName}.` : ''}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
          <button className="btn-primary" onClick={() => choose()}>
            <Icon name="image" size={20} /> Choose photo
          </button>
          {isTouch() && (
            <button className="btn-quiet" onClick={() => choose(true)}>
              <Icon name="camera" size={20} /> Take photo
            </button>
          )}
        </div>
        <div className="w-full border-t border-line pt-4">
          <p className="mb-2 text-sm text-ink-2">No photo handy? Try one of ours.</p>
          <div className="flex justify-center gap-2">
            {SAMPLES.map((s) => (
              <button key={s.id} onClick={() => openPhoto(s.url)} className="overflow-hidden rounded-xl ring-lita hover:ring-2" aria-label={`Open the ${s.label} sample photo`}>
                <img src={s.url} alt="" className="size-16 object-cover" />
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-ink-3">Your photos stay on this device. Nothing is uploaded unless you use an online AI tool.</p>
      </div>
    </div>
  )
}

function SaveSheet({ onClose }: { onClose: () => void }) {
  const tool = useEditor((s) => s.tool)
  const doc = useEditor((s) => s.doc)
  const collage = useCollage((s) => s.doc)
  const isCollage = tool === 'collage'
  const [format, setFormat] = useState<SaveFormat>('jpeg')
  const [quality, setQuality] = useState(92)
  const [working, setWorking] = useState(false)
  const size = isCollage ? collageSize(collage.aspect) : { w: doc?.base.w ?? 0, h: doc?.base.h ?? 0 }
  const share = canShareFiles()

  const run = async (mode: 'download' | 'share') => {
    setWorking(true)
    await nextFrame()
    try {
      const canvas = isCollage ? renderCollage(collage) : await renderDoc(doc!)
      const blob = await encode(canvas, format, quality / 100)
      canvas.width = 0
      const name = fileName(format)
      if (mode === 'share') {
        await navigator.share({ files: [new File([blob], name, { type: blob.type })] })
        toast('Photo shared')
      } else {
        downloadBlob(blob, name)
        toast('Saved to your downloads')
      }
      onClose()
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast(errorText(e, 'The photo couldn’t be saved. Try PNG, or crop it smaller.'), 'error')
    } finally {
      setWorking(false)
    }
  }

  return (
    <Sheet title={isCollage ? 'Save collage' : 'Save photo'} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Segmented<SaveFormat>
          label="File type"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'jpeg', label: 'JPG' },
            { value: 'png', label: 'PNG' },
          ]}
        />
        <p className="-mt-1 text-sm text-ink-2">
          {format === 'jpeg' ? 'Smaller file, best for sharing.' : 'Lossless, keeps transparent areas.'} Full size:{' '}
          <span className="tabular-nums text-ink">
            {size.w} × {size.h}
          </span>{' '}
          px
        </p>
        {format === 'jpeg' && <Slider label="Quality" value={quality} min={60} max={100} onChange={setQuality} format={(v) => `${v}%`} />}
        <div className="flex gap-2">
          {share && (
            <button className="btn-quiet flex-1" onClick={() => run('share')} disabled={working}>
              <Icon name="share" size={20} /> Share
            </button>
          )}
          <button className="btn-primary flex-1" onClick={() => run('download')} disabled={working} data-testid="download">
            {working ? <span className="spin size-5 rounded-full border-2 border-white/40 border-t-white" /> : <Icon name="download" size={20} />}
            {working ? 'Preparing…' : 'Download'}
          </button>
        </div>
      </div>
    </Sheet>
  )
}

function TopBar({ onSave, onNewPhoto }: { onSave: () => void; onNewPhoto: () => void }) {
  const tool = useEditor((s) => s.tool)
  const doc = useEditor((s) => s.doc)
  const canUndoE = useEditor((s) => s.past.length > 0)
  const canRedoE = useEditor((s) => s.future.length > 0)
  const canUndoC = useCollage((s) => s.past.length > 0)
  const canRedoC = useCollage((s) => s.future.length > 0)
  const collageCount = useCollage((s) => photoCount(s.doc))
  const collage = tool === 'collage'
  const canUndo = collage ? canUndoC : canUndoE
  const canRedo = collage ? canRedoC : canRedoE
  const canSave = collage ? collageCount > 0 : !!doc
  const setComparing = useEditor((s) => s.setComparing)
  const undo = () => (collage ? useCollage.getState().undo() : useEditor.getState().undo())
  const redo = () => (collage ? useCollage.getState().redo() : useEditor.getState().redo())

  return (
    <header className="flex h-14 shrink-0 items-center gap-0.5 border-b border-line bg-paper px-1.5 md:px-4">
      <Link to="/" className="icon-btn md:hidden" aria-label="Back to home">
        <Icon name="back" />
      </Link>
      <div className="mr-3 hidden md:block">
        <Logo />
      </div>
      {doc && !collage && (
        <button className="icon-btn" onClick={onNewPhoto} aria-label="Open another photo" title="Open another photo">
          <Icon name="image" />
        </button>
      )}
      <div className="flex-1" />
      <button className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
        <Icon name="undo" />
      </button>
      <button className="icon-btn" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
        <Icon name="redo" />
      </button>
      {!collage && (
        <button
          className="icon-btn active:bg-lita-soft active:text-lita"
          disabled={!doc || tool === 'crop'}
          aria-label="Hold to see the original"
          title="Hold to see the original"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setComparing(true)
          }}
          onPointerUp={() => setComparing(false)}
          onPointerCancel={() => setComparing(false)}
          onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setComparing(true)}
          onKeyUp={() => setComparing(false)}
          onBlur={() => setComparing(false)}
          onContextMenu={(e) => e.preventDefault()}
          data-testid="compare"
        >
          <Icon name="compare" />
        </button>
      )}
      <button className="btn-primary ml-1.5 min-h-10 px-4" onClick={onSave} disabled={!canSave} data-testid="save">
        <Icon name="download" size={18} /> Save
      </button>
    </header>
  )
}

export default function EditorPage() {
  const [params] = useSearchParams()
  const tool = useEditor((s) => s.tool)
  const doc = useEditor((s) => s.doc)
  const busy = useEditor((s) => s.busy)
  const desktop = useIsDesktop()
  const [saving, setSaving] = useState(false)
  const [confirmNew, setConfirmNew] = useState(false)

  useEffect(() => {
    const t = params.get('tool')
    useEditor.getState().setTool(t && TOOL_IDS.has(t) ? (t as ToolId) : 'filters')
  }, [params])

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, [contenteditable="true"]')) return
      const s = useEditor.getState()
      const collage = s.tool === 'collage'
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        const target = collage ? useCollage.getState() : s
        if (e.shiftKey) target.redo()
        else target.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        ;(collage ? useCollage.getState() : s).redo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selectedId && !collage) {
        e.preventDefault()
        s.commit((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== s.selectedId) }))
        s.select(null)
      } else if (e.key === 'Escape') {
        s.select(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Warn before leaving with edits that haven't been saved.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().past.length || photoCount(useCollage.getState().doc)) e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  const startNew = async () => {
    setConfirmNew(false)
    const [f] = await pickFiles()
    if (f) openPhoto(f)
  }
  const onNewPhoto = () => (useEditor.getState().past.length ? setConfirmNew(true) : startNew())
  const onSave = async () => {
    if (useEditor.getState().tool === 'crop') await applyCrop()
    if (useEditor.getState().tool === 'portrait') await applyPortrait()
    if (useEditor.getState().tool === 'ai') await applyAiPending()
    setSaving(true)
  }

  const collage = tool === 'collage'
  const hasCanvas = collage || !!doc
  const main = collage ? <CollageCanvas /> : !doc ? <Uploader tool={tool} /> : tool === 'crop' ? <CropView /> : <Viewport />
  const label = TOOLS.find((t) => t.id === tool)?.label

  const toolButtons = TOOLS.map((t) => {
    const on = t.id === tool
    return (
      <button
        key={t.id}
        onClick={() => switchTool(t.id)}
        aria-current={on ? 'true' : undefined}
        className={`flex shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-semibold transition-colors ${
          desktop ? 'h-16 w-[68px]' : 'h-[60px] min-w-[64px] flex-1'
        } ${on ? 'text-lita' : 'text-ink-2 hover:text-ink'} ${on && desktop ? 'bg-lita-soft' : ''}`}
        data-tool={t.id}
      >
        <Icon name={t.icon} size={24} strokeWidth={on ? 2.1 : 1.8} />
        {t.label}
      </button>
    )
  })

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper">
      <TopBar onSave={onSave} onNewPhoto={onNewPhoto} />
      <div className="flex min-h-0 flex-1">
        {desktop && (
          <nav className="flex w-[84px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-line py-3" aria-label="Tools">
            {toolButtons}
          </nav>
        )}
        <main className="relative min-w-0 flex-1 bg-mist">
          {main}
          {busy && <BusyOverlay label={busy.label} progress={busy.progress} onCancel={busy.onCancel} />}
        </main>
        {desktop && (
          <aside className="w-[340px] shrink-0 overflow-y-auto border-l border-line bg-paper p-5" aria-label={`${label} options`}>
            <h2 className="mb-4 font-display text-xl font-bold">{label}</h2>
            {hasCanvas ? <ToolPanel tool={tool} /> : <p className="text-sm text-ink-2">Open a photo to start editing.</p>}
          </aside>
        )}
      </div>
      {!desktop && (
        <div className="shrink-0 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]">
          {hasCanvas && (
            <div className="max-h-[42dvh] overflow-y-auto px-4 pb-1 pt-3" aria-label={`${label} options`}>
              <ToolPanel tool={tool} />
            </div>
          )}
          <nav className="flex overflow-x-auto px-1 no-scrollbar" aria-label="Tools">
            {toolButtons}
          </nav>
        </div>
      )}
      {saving && <SaveSheet onClose={() => setSaving(false)} />}
      {confirmNew && (
        <Confirm
          title="Open another photo?"
          body="Your edits to this photo will be lost unless you save it first."
          confirmLabel="Choose photo"
          onConfirm={startNew}
          onCancel={() => setConfirmNew(false)}
        />
      )}
      <AiDialogs />
      <Toasts />
    </div>
  )
}
