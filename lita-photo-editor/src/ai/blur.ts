/** Three box-blur passes ≈ a Gaussian blur. Blurs `ch` interleaved channels of a w×h float image in place. */
export function boxBlur(data: Float32Array, w: number, h: number, ch: number, radius: number, passes = 3) {
  const r = Math.max(0, Math.round(radius))
  if (r < 1) return
  const tmp = new Float32Array(data.length)
  for (let p = 0; p < passes; p++) {
    blurLine(data, tmp, w, h, ch, r, true)
    blurLine(tmp, data, w, h, ch, r, false)
  }
}

/** One running-sum pass, horizontal (rows) or vertical (columns), with edge clamping. */
function blurLine(src: Float32Array, dst: Float32Array, w: number, h: number, ch: number, r: number, horizontal: boolean) {
  const len = horizontal ? w : h
  const lines = horizontal ? h : w
  const step = horizontal ? ch : w * ch
  const inv = 1 / (2 * r + 1)
  const sum = new Float64Array(ch)
  for (let line = 0; line < lines; line++) {
    const base = horizontal ? line * w * ch : line * ch
    sum.fill(0)
    for (let i = -r; i <= r; i++) {
      const idx = base + Math.min(len - 1, Math.max(0, i)) * step
      for (let c = 0; c < ch; c++) sum[c] += src[idx + c]
    }
    for (let i = 0; i < len; i++) {
      const out = base + i * step
      for (let c = 0; c < ch; c++) dst[out + c] = sum[c] * inv
      const add = base + Math.min(len - 1, i + r + 1) * step
      const sub = base + Math.max(0, i - r) * step
      for (let c = 0; c < ch; c++) sum[c] += src[add + c] - src[sub + c]
    }
  }
}
