import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { create } from 'zustand'
import { Icon } from '../components/Icon'
import { FriendlyError } from '../engine/image'

/* ---------- hooks ---------- */

const desktopQuery = '(min-width: 768px)'
export function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(desktopQuery)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(desktopQuery).matches,
  )
}

export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      const r = e.contentRect
      setSize({ w: Math.round(r.width), h: Math.round(r.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

export const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)))

/* ---------- toast ---------- */

type Toast = { id: number; text: string; kind: 'info' | 'error' }
export const useToast = create<{ toasts: Toast[]; show: (text: string, kind?: Toast['kind']) => void; dismiss: (id: number) => void }>(
  (set, get) => ({
    toasts: [],
    show: (text, kind = 'info') => {
      const id = Date.now() + Math.random()
      set({ toasts: [...get().toasts.slice(-2), { id, text, kind }] })
      setTimeout(() => get().dismiss(id), kind === 'error' ? 7000 : 3500)
    },
    dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  }),
)
export const toast = (text: string, kind?: Toast['kind']) => useToast.getState().show(text, kind)
/** Message for people: our own FriendlyError text, otherwise the fallback. */
export function errorText(e: unknown, fallback = 'Something went wrong. Try again.') {
  if (e instanceof FriendlyError) return e.message
  console.error(e)
  return fallback
}

export function Toasts() {
  const { toasts, dismiss } = useToast()
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'error' ? 'alert' : 'status'}
          className={`sheet-in pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl px-4 py-3 text-sm shadow-lg ${
            t.kind === 'error' ? 'bg-ink text-white' : 'bg-ink text-white'
          }`}
        >
          {t.kind === 'error' && <Icon name="alert" size={18} className="mt-px shrink-0 text-sun" />}
          <span className="leading-snug">{t.text}</span>
          <button className="-my-1 -mr-2 ml-1 grid size-7 shrink-0 place-items-center rounded-full hover:bg-white/10" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}

/* ---------- dialog / sheet ---------- */

export function Sheet({ title, onClose, children, labelledBy = 'sheet-title' }: { title: string; onClose: () => void; children: ReactNode; labelledBy?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const first = ref.current?.querySelector<HTMLElement>('button, [href], input, select, textarea')
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && ref.current) {
        const items = Array.from(ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input, select, textarea'))
        if (!items.length) return
        const a = items[0]
        const b = items[items.length - 1]
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault()
          b.focus()
        } else if (!e.shiftKey && document.activeElement === b) {
          e.preventDefault()
          a.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 md:items-center" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="sheet-in w-full max-w-md rounded-t-3xl bg-paper p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl md:rounded-3xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id={labelledBy} className="font-display text-xl font-bold">
            {title}
          </h2>
          <button className="icon-btn -mr-2" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Confirm({
  title,
  body,
  confirmLabel,
  cancelLabel = 'Keep editing',
  onConfirm,
  onCancel,
}: {
  title: string
  body: string
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Sheet title={title} onClose={onCancel} labelledBy="confirm-title">
      <p className="mb-5 text-ink-2">{body}</p>
      <div className="flex justify-end gap-2">
        <button className="btn-quiet" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button className="btn-primary" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  )
}

/* ---------- controls ---------- */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-pill bg-mist p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-9 flex-1 rounded-pill px-3 text-sm font-semibold transition-colors ${
            o.value === value ? 'bg-paper text-ink shadow-sm' : 'text-ink-2 hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export const SWATCHES = ['#FFFFFF', '#161A2E', '#FF6B5A', '#FFC233', '#3DD6A3', '#2D4BFF', '#A98BFF', '#FF8FB8', '#8A5A3C', '#9AA3B8']

export function Swatches({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1" role="radiogroup" aria-label={label}>
      {SWATCHES.map((c) => {
        const on = c.toLowerCase() === value.toLowerCase()
        return (
          <button
            key={c}
            role="radio"
            aria-checked={on}
            aria-label={c}
            onClick={() => onChange(c)}
            className={`size-9 shrink-0 rounded-full border transition-transform ${on ? 'scale-110 ring-2 ring-lita ring-offset-2' : 'border-line'}`}
            style={{ background: c }}
          />
        )
      })}
      <label className="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-full border border-line" title="Pick any color">
        <span
          className="absolute inset-0"
          style={{ background: 'conic-gradient(#ff6b5a, #ffc233, #3dd6a3, #2d4bff, #a98bff, #ff8fb8, #ff6b5a)' }}
        />
        <span className="sr-only">Pick any color</span>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  )
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex min-h-11 w-full items-center justify-between gap-3 text-sm font-medium"
    >
      {label}
      <span className={`relative h-7 w-12 shrink-0 rounded-pill transition-colors ${on ? 'bg-lita' : 'bg-line'}`}>
        <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-[left] ${on ? 'left-6' : 'left-1'}`} />
      </span>
    </button>
  )
}

export function BusyOverlay({ label, progress, onCancel }: { label: string; progress?: number; onCancel?: () => void }) {
  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-paper/70 backdrop-blur-[2px]" role="status" aria-live="polite">
      <div className="flex w-64 flex-col items-center gap-3 rounded-3xl bg-paper px-6 py-5 text-center shadow-xl">
        {progress === undefined ? (
          <span className="spin size-8 rounded-full border-[3px] border-line border-t-lita" />
        ) : (
          <div className="h-2 w-full overflow-hidden rounded-full bg-mist">
            <div className="h-full rounded-full bg-lita transition-[width] duration-300" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
        <p className="text-sm font-medium text-ink">
          {label}
          {progress !== undefined && <span className="ml-1 tabular-nums text-ink-2">{Math.round(progress * 100)}%</span>}
        </p>
        {onCancel && (
          <button className="btn-quiet min-h-10 w-full" onClick={onCancel} data-testid="cancel-busy">
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}
