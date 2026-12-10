import { createCanvas, ctx2d, fitSize, resample } from '../engine/image'

/** Mean and spread of a photo's colors in CIELAB. */
export type LabStats = { mean: [number, number, number]; std: [number, number, number] }

const TO_LINEAR = new Float32Array(256)
for (let i = 0; i < 256; i++) {
  const c = i / 255
  TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}
const ENC_STEPS = 4096
const TO_SRGB = new Uint8ClampedArray(ENC_STEPS + 1)
for (let i = 0; i <= ENC_STEPS; i++) {
  const c = i / ENC_STEPS
  TO_SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055))
}

// D65 white
const XN = 0.95047
const ZN = 1.08883
const EPS = 216 / 24389
const KAPPA = 24389 / 27

const f = (t: number) => (t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116)
const finv = (t: number) => {
  const t3 = t * t * t
  return t3 > EPS ? t3 : (116 * t - 16) / KAPPA
}

function toLab(r8: number, g8: number, b8: number, out: Float32Array) {
  const r = TO_LINEAR[r8]
  const g = TO_LINEAR[g8]
  const b = TO_LINEAR[b8]
  const fx = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / XN)
  const fy = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b)
  const fz = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / ZN)
  out[0] = 116 * fy - 16
  out[1] = 500 * (fx - fy)
  out[2] = 200 * (fy - fz)
}

const enc = (v: number) => TO_SRGB[Math.round(Math.min(1, Math.max(0, v)) * ENC_STEPS)]

/** Color statistics from a small copy of the image (fully transparent pixels are skipped). */
export function labStats(src: HTMLCanvasElement): LabStats {
  const { w, h } = fitSize(src.width, src.height, 256)
  const small = resample(src, w, h)
  const d = ctx2d(small).getImageData(0, 0, w, h).data
  if (small !== src) small.width = 0
  const lab = new Float32Array(3)
  const sum = [0, 0, 0]
  const sq = [0, 0, 0]
  let n = 0
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue
    toLab(d[i], d[i + 1], d[i + 2], lab)
    for (let c = 0; c < 3; c++) {
      sum[c] += lab[c]
      sq[c] += lab[c] * lab[c]
    }
    n++
  }
  n = Math.max(1, n)
  const mean = sum.map((s) => s / n) as LabStats['mean']
  const std = sq.map((s, c) => Math.sqrt(Math.max(1e-6, s / n - mean[c] * mean[c]))) as LabStats['std']
  return { mean, std }
}

/**
 * Reinhard-style color transfer in Lab: shift and scale each channel of `src` so its statistics
 * match the reference, blended by `amount` (0..1). Lightness moves less than color so photos
 * don't get crushed or blown out.
 */
export function colorTransfer(src: HTMLCanvasElement, from: LabStats, to: LabStats, amount: number) {
  const w = src.width
  const h = src.height
  const out = createCanvas(w, h)
  const img = ctx2d(src).getImageData(0, 0, w, h)
  const d = img.data
  const weight = [0.7 * amount, amount, amount]
  const k = [0, 1, 2].map((c) => Math.min(2.2, Math.max(0.45, to.std[c] / from.std[c])))
  const lab = new Float32Array(3)
  for (let i = 0; i < d.length; i += 4) {
    toLab(d[i], d[i + 1], d[i + 2], lab)
    for (let c = 0; c < 3; c++) {
      const moved = (lab[c] - from.mean[c]) * k[c] + to.mean[c]
      lab[c] += (moved - lab[c]) * weight[c]
    }
    const fy = (lab[0] + 16) / 116
    const fx = fy + lab[1] / 500
    const fz = fy - lab[2] / 200
    const x = XN * finv(fx)
    const y = lab[0] > KAPPA * EPS ? fy * fy * fy : lab[0] / KAPPA
    const z = ZN * finv(fz)
    d[i] = enc(3.2404542 * x - 1.5371385 * y - 0.4985314 * z)
    d[i + 1] = enc(-0.969266 * x + 1.8760108 * y + 0.041556 * z)
    d[i + 2] = enc(0.0556434 * x - 0.2040259 * y + 1.0572252 * z)
  }
  ctx2d(out).putImageData(img, 0, 0)
  return out
}
