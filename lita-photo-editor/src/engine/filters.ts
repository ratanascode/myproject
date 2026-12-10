/**
 * Filter presets. Each preset is a small set of parameters that the WebGL
 * pipeline turns into a per-channel curve lookup table plus a few uniforms.
 * Curve points are [input, output] pairs on a 0–255 scale.
 */
export type CurvePoints = Array<[number, number]>

export type FilterDef = {
  id: string
  name: string
  curves?: { rgb?: CurvePoints; r?: CurvePoints; g?: CurvePoints; b?: CurvePoints }
  /** 3x3 color matrix, row-major. */
  matrix?: number[]
  /** Saturation multiplier, 1 = unchanged. */
  saturation?: number
  /** -100..100, same units as the Adjust panel. */
  brightness?: number
  contrast?: number
  warmth?: number
  /** Added to shadows / highlights (0–1 color units, small values). */
  shadowTint?: [number, number, number]
  highlightTint?: [number, number, number]
  /** -100..100 */
  vignette?: number
  /** 0..1 */
  grain?: number
}

const MONO = [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722]
const SEPIA = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131]
const CYAN_INK = [0.17, 0.52, 0.06, 0.2, 0.62, 0.08, 0.26, 0.74, 0.12]

export const FILTERS: FilterDef[] = [
  { id: 'none', name: 'Original' },
  { id: 'clear', name: 'Clear', contrast: 16, saturation: 1.14, brightness: 4, curves: { rgb: [[0, 0], [64, 54], [192, 206], [255, 255]] } },
  { id: 'daylight', name: 'Daylight', brightness: 16, warmth: 14, saturation: 1.15, contrast: 4 },
  {
    id: 'honey',
    name: 'Honey',
    warmth: 22,
    saturation: 1.05,
    curves: { rgb: [[0, 14], [128, 134], [255, 250]], b: [[0, 10], [255, 228]] },
    highlightTint: [0.05, 0.025, 0],
  },
  {
    id: 'peach',
    name: 'Peach',
    brightness: 12,
    contrast: -8,
    highlightTint: [0.1, 0.03, 0.02],
    shadowTint: [0.05, 0, 0.03],
    saturation: 0.94,
  },
  { id: 'bloom', name: 'Bloom', brightness: 16, contrast: -12, saturation: 0.9, curves: { rgb: [[0, 22], [128, 140], [255, 252]] } },
  {
    id: 'coastal',
    name: 'Coastal',
    warmth: -22,
    saturation: 1.08,
    shadowTint: [-0.02, 0.03, 0.08],
    curves: { rgb: [[0, 8], [255, 255]] },
  },
  {
    id: 'lagoon',
    name: 'Lagoon',
    contrast: 12,
    shadowTint: [-0.05, 0.05, 0.09],
    highlightTint: [0.08, 0.035, -0.04],
  },
  {
    id: 'matcha',
    name: 'Matcha',
    saturation: 0.88,
    curves: { rgb: [[0, 20], [255, 245]], g: [[0, 6], [128, 140], [255, 255]] },
    warmth: 4,
  },
  {
    id: 'cinema',
    name: 'Cinema',
    contrast: 20,
    saturation: 0.86,
    shadowTint: [-0.08, 0.05, 0.12],
    highlightTint: [0.1, 0.04, -0.06],
    vignette: 38,
  },
  {
    id: 'dusk',
    name: 'Dusk',
    brightness: -6,
    shadowTint: [0.07, -0.02, 0.11],
    highlightTint: [0.08, 0.03, -0.03],
    saturation: 1.04,
  },
  { id: 'ember', name: 'Ember', contrast: 20, warmth: 18, saturation: 1.12, curves: { r: [[0, 0], [128, 140], [255, 255]] } },
  {
    id: 'retro',
    name: 'Retro 70',
    saturation: 0.85,
    warmth: 14,
    curves: { rgb: [[0, 24], [255, 238]], b: [[0, 40], [255, 215]] },
    grain: 0.3,
  },
  { id: 'faded', name: 'Faded', saturation: 0.8, contrast: -8, curves: { rgb: [[0, 42], [128, 132], [255, 232]] } },
  {
    id: 'instant',
    name: 'Instant',
    curves: { rgb: [[0, 28], [255, 240]], g: [[0, 8], [255, 250]] },
    shadowTint: [-0.01, 0.03, 0.01],
    highlightTint: [0.05, 0.03, -0.01],
    vignette: 18,
    saturation: 0.92,
  },
  { id: 'velvet', name: 'Velvet', contrast: 22, saturation: 1.16, brightness: -5, shadowTint: [0.03, -0.01, 0.03] },
  { id: 'noir', name: 'Noir', matrix: MONO, contrast: 34, vignette: 35, curves: { rgb: [[0, 0], [70, 52], [190, 205], [255, 255]] } },
  { id: 'silver', name: 'Silver', matrix: MONO, contrast: -6, curves: { rgb: [[0, 26], [255, 246]] }, shadowTint: [0, 0.01, 0.025] },
  { id: 'tea', name: 'Tea', matrix: SEPIA, curves: { rgb: [[0, 18], [255, 245]] }, contrast: -4 },
  { id: 'frost', name: 'Frost', warmth: -34, saturation: 0.72, brightness: 12, curves: { rgb: [[0, 22], [255, 255]] } },
  {
    id: 'neon',
    name: 'Neon',
    saturation: 1.38,
    contrast: 16,
    shadowTint: [0.04, -0.02, 0.08],
    highlightTint: [0.05, -0.01, 0.04],
  },
  { id: 'golden', name: 'Golden', warmth: 28, saturation: 1.1, highlightTint: [0.06, 0.04, -0.02], brightness: 4 },
  {
    id: 'pastel',
    name: 'Pastel',
    saturation: 0.72,
    brightness: 12,
    curves: { rgb: [[0, 36], [255, 250]] },
    highlightTint: [0.03, 0.01, 0.03],
  },
  {
    id: 'moody',
    name: 'Moody',
    saturation: 0.78,
    contrast: 10,
    brightness: -10,
    shadowTint: [-0.01, 0.01, 0.04],
    vignette: 26,
  },
  {
    id: 'film400',
    name: 'Film 400',
    grain: 0.38,
    curves: { rgb: [[0, 18], [64, 62], [192, 196], [255, 246]] },
    shadowTint: [-0.02, 0.025, 0.02],
    highlightTint: [0.04, 0.02, -0.01],
    saturation: 0.95,
  },
  { id: 'ink', name: 'Ink', matrix: CYAN_INK, contrast: 8, curves: { rgb: [[0, 10], [255, 250]] } },
]

export const FILTER_BY_ID: Record<string, FilterDef> = Object.fromEntries(FILTERS.map((f) => [f.id, f]))

/** Monotone cubic interpolation (Fritsch–Carlson) through curve points → 256 entries. */
export function curveTable(points: CurvePoints | undefined): Uint8Array {
  const out = new Uint8Array(256)
  if (!points || points.length < 2) {
    for (let i = 0; i < 256; i++) out[i] = i
    return out
  }
  const pts = [...points].sort((a, b) => a[0] - b[0])
  const n = pts.length
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const d: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1))
  m.push(d[0])
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2)
  m.push(d[n - 2])
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * d[i]
      m[i + 1] = t * b * d[i]
    }
  }
  for (let x = 0; x < 256; x++) {
    let y: number
    if (x <= xs[0]) y = ys[0]
    else if (x >= xs[n - 1]) y = ys[n - 1]
    else {
      let i = 0
      while (x > xs[i + 1]) i++
      const h = xs[i + 1] - xs[i]
      const t = (x - xs[i]) / h
      const t2 = t * t
      const t3 = t2 * t
      y =
        (2 * t3 - 3 * t2 + 1) * ys[i] +
        (t3 - 2 * t2 + t) * h * m[i] +
        (-2 * t3 + 3 * t2) * ys[i + 1] +
        (t3 - t2) * h * m[i + 1]
    }
    out[x] = Math.max(0, Math.min(255, Math.round(y)))
  }
  return out
}

/** 256x1 RGBA lookup table combining per-channel curves and the master curve. */
export function buildLut(f: FilterDef): Uint8Array {
  const rgb = curveTable(f.curves?.rgb)
  const r = curveTable(f.curves?.r)
  const g = curveTable(f.curves?.g)
  const b = curveTable(f.curves?.b)
  const lut = new Uint8Array(256 * 4)
  for (let i = 0; i < 256; i++) {
    lut[i * 4] = rgb[r[i]]
    lut[i * 4 + 1] = rgb[g[i]]
    lut[i * 4 + 2] = rgb[b[i]]
    lut[i * 4 + 3] = 255
  }
  return lut
}
