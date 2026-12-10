import { useId, type CSSProperties } from 'react'

type Props = {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  /** Fill the track from the middle (for -100..100 values). */
  bipolar?: boolean
  onChange: (v: number) => void
  /** Gesture start/end, used to group a drag into one undo step. */
  onStart?: () => void
  onEnd?: () => void
  /** Value restored by double-clicking the label. */
  resetTo?: number
  format?: (v: number) => string
  hideLabel?: boolean
}

export function Slider({
  label,
  value,
  min = -100,
  max = 100,
  step = 1,
  bipolar = min < 0,
  onChange,
  onStart,
  onEnd,
  resetTo,
  format = (v) => (v > 0 && bipolar ? `+${Math.round(v)}` : `${Math.round(v)}`),
  hideLabel,
}: Props) {
  const id = useId()
  const pct = ((value - min) / (max - min)) * 100
  const zero = ((0 - min) / (max - min)) * 100
  const from = bipolar ? Math.min(pct, zero) : 0
  const to = bipolar ? Math.max(pct, zero) : pct
  const reset = () => {
    if (resetTo === undefined) return
    onStart?.()
    onChange(resetTo)
    onEnd?.()
  }
  return (
    <div className="w-full">
      <div className={hideLabel ? 'sr-only' : 'flex items-center justify-between text-sm'}>
        <label htmlFor={id} className="font-medium text-ink select-none" onDoubleClick={reset}>
          {label}
        </label>
        <output htmlFor={id} className="min-w-9 rounded-md px-1.5 text-right tabular-nums text-ink-2">
          {format(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="lita-range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--fill-from': `${from}%`, '--fill-to': `${to}%` } as CSSProperties}
        onPointerDown={onStart}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        onKeyDown={onStart}
        onKeyUp={onEnd}
        onBlur={onEnd}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}
