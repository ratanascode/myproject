import { createCanvas, ctx2d } from './image'

export type Rect = { x: number; y: number; w: number; h: number }

/** Crop/rotate settings. `rect` is normalized (0..1) inside the rotated frame. */
export type CropSpec = {
  rot: 0 | 1 | 2 | 3
  flipX: boolean
  flipY: boolean
  /** Straighten angle in degrees. */
  angle: number
  rect: Rect
}

export const FULL_RECT: Rect = { x: 0, y: 0, w: 1, h: 1 }

export function defaultCrop(): CropSpec {
  return { rot: 0, flipX: false, flipY: false, angle: 0, rect: { ...FULL_RECT } }
}

export function isNoopCrop(c: CropSpec) {
  const r = c.rect
  return (
    c.rot === 0 && !c.flipX && !c.flipY && Math.abs(c.angle) < 0.01 &&
    r.x < 1e-4 && r.y < 1e-4 && Math.abs(r.w - 1) < 1e-4 && Math.abs(r.h - 1) < 1e-4
  )
}

export function frameSize(w: number, h: number, rot: number) {
  return rot % 2 ? { fw: h, fh: w } : { fw: w, fh: h }
}

/** Scale needed so a rotated image still covers its frame with no empty corners. */
export function coverScale(fw: number, fh: number, angleDeg: number) {
  const a = (angleDeg * Math.PI) / 180
  const c = Math.abs(Math.cos(a))
  const s = Math.abs(Math.sin(a))
  return Math.max((fw * c + fh * s) / fw, (fw * s + fh * c) / fh)
}

/**
 * Draw `src` (whose size corresponds to an image of w×h) into the rotated frame.
 * `unit` scales frame pixels (use <1 to draw a preview of the frame).
 */
export function drawFramed(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  w: number,
  h: number,
  spec: Pick<CropSpec, 'rot' | 'flipX' | 'flipY' | 'angle'>,
  unit = 1,
) {
  const { fw, fh } = frameSize(w, h, spec.rot)
  const k = coverScale(fw, fh, spec.angle)
  ctx.save()
  ctx.translate((fw / 2) * unit, (fh / 2) * unit)
  ctx.rotate((spec.angle * Math.PI) / 180)
  ctx.scale(k * unit, k * unit)
  ctx.rotate((spec.rot * Math.PI) / 2)
  ctx.scale(spec.flipX ? -1 : 1, spec.flipY ? -1 : 1)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, -w / 2, -h / 2, w, h)
  ctx.restore()
}

/** Produce the cropped/rotated full-resolution image. */
export function bakeCrop(src: HTMLCanvasElement, spec: CropSpec) {
  const w = src.width
  const h = src.height
  const { fw, fh } = frameSize(w, h, spec.rot)
  const r = spec.rect
  const out = createCanvas(Math.max(1, Math.round(r.w * fw)), Math.max(1, Math.round(r.h * fh)))
  const ctx = ctx2d(out)
  ctx.translate(-r.x * fw, -r.y * fh)
  drawFramed(ctx, src, w, h, spec)
  return out
}

/** Where a point of the old image lands in the cropped image, plus rotation/scale changes. */
export function mapThroughCrop(px: number, py: number, w: number, h: number, spec: CropSpec) {
  const { fw, fh } = frameSize(w, h, spec.rot)
  const k = coverScale(fw, fh, spec.angle)
  let x = (px - w / 2) * (spec.flipX ? -1 : 1)
  let y = (py - h / 2) * (spec.flipY ? -1 : 1)
  const r90 = (spec.rot * Math.PI) / 2
  ;[x, y] = [x * Math.cos(r90) - y * Math.sin(r90), x * Math.sin(r90) + y * Math.cos(r90)]
  x *= k
  y *= k
  const a = (spec.angle * Math.PI) / 180
  ;[x, y] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
  return {
    x: x + fw / 2 - spec.rect.x * fw,
    y: y + fh / 2 - spec.rect.y * fh,
    scale: k,
    mirror: spec.flipX !== spec.flipY,
    rotation: spec.rot * 90 + spec.angle,
  }
}

/** Largest rect of a pixel aspect ratio (w/h) centered in a frame, normalized. */
export function fitAspect(fw: number, fh: number, aspect: number): Rect {
  let w = fw
  let h = fw / aspect
  if (h > fh) {
    h = fh
    w = fh * aspect
  }
  return { x: (fw - w) / 2 / fw, y: (fh - h) / 2 / fh, w: w / fw, h: h / fh }
}
