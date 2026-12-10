import { cloneCanvas, createCanvas, ctx2d, type Raster } from '../engine/image'
import type { Face } from './detect'

/** Portrait effect strengths, 0..100 each. */
export type PortraitParams = { smooth: number; teeth: number; eyes: number; slim: number }
export const ZERO_PORTRAIT: PortraitParams = { smooth: 0, teeth: 0, eyes: 0, slim: 0 }
export const isZeroPortrait = (p: PortraitParams) => !p.smooth && !p.teeth && !p.eyes && !p.slim

/* MediaPipe face mesh landmark indices (ordered outlines). */
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
const EYE_R = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246]
const EYE_L = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466]
const BROW_R = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46]
const BROW_L = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]
const LIPS_OUT = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
const LIPS_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]
const JAW_L = [93, 132, 58, 172, 136]
const JAW_R = [323, 361, 288, 397, 365]
const JAW_WEIGHT = [0.45, 0.8, 1, 0.85, 0.55]
export const OUTLINES = { OVAL, EYE_R, EYE_L, BROW_R, BROW_L, LIPS_OUT, LIPS_IN }

type Pt = [number, number]
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const faceWidth = (f: Pt[]) => dist(f[234], f[454])

function polygon(ctx: CanvasRenderingContext2D, f: Pt[], idx: number[], s: number, grow = 1) {
  let cx = 0
  let cy = 0
  for (const i of idx) {
    cx += f[i][0]
    cy += f[i][1]
  }
  cx /= idx.length
  cy /= idx.length
  ctx.beginPath()
  idx.forEach((i, k) => {
    const x = (cx + (f[i][0] - cx) * grow) * s
    const y = (cy + (f[i][1] - cy) * grow) * s
    if (k) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
  })
  ctx.closePath()
  ctx.fill()
}

/** Low-resolution masks; the GPU's smooth upscaling feathers their edges. */
function buildMasks(faces: Pt[][], W: number, H: number) {
  const fw = faces.reduce((a, f) => a + faceWidth(f), 0) / Math.max(1, faces.length)
  const mk = (faceTarget: number) => {
    const s = Math.min(1, faceTarget / Math.max(1, fw))
    const c = createCanvas(Math.max(4, W * s), Math.max(4, H * s))
    const ctx = ctx2d(c)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = '#fff'
    return { c, ctx, s }
  }
  const skin = mk(44)
  const teeth = mk(220)
  const eyes = mk(220)
  for (const f of faces) {
    skin.ctx.globalCompositeOperation = 'source-over'
    polygon(skin.ctx, f, OVAL, skin.s, 0.97)
    skin.ctx.globalCompositeOperation = 'destination-out'
    polygon(skin.ctx, f, EYE_R, skin.s, 1.7)
    polygon(skin.ctx, f, EYE_L, skin.s, 1.7)
    polygon(skin.ctx, f, BROW_R, skin.s, 1.25)
    polygon(skin.ctx, f, BROW_L, skin.s, 1.25)
    polygon(skin.ctx, f, LIPS_OUT, skin.s, 1.12)
    polygon(teeth.ctx, f, LIPS_IN, teeth.s, 0.96)
    polygon(eyes.ctx, f, EYE_R, eyes.s, 1.08)
    polygon(eyes.ctx, f, EYE_L, eyes.s, 1.08)
  }
  // Black is transparent after destination-out: flatten onto black again.
  const flat = createCanvas(skin.c.width, skin.c.height)
  const fctx = ctx2d(flat)
  fctx.fillStyle = '#000'
  fctx.fillRect(0, 0, flat.width, flat.height)
  fctx.drawImage(skin.c, 0, 0)
  return { skin: flat, teeth: teeth.c, eyes: eyes.c }
}

export type Control = { cx: number; cy: number; mx: number; my: number; r: number }

/** Jawline points pulled toward the face's center line (local translation warp). */
function slimControls(f: Pt[], amount: number): Control[] {
  const W = faceWidth(f)
  const a = f[168]
  const b = f[152]
  const ux = b[0] - a[0]
  const uy = b[1] - a[1]
  const ul = Math.hypot(ux, uy) || 1
  const out: Control[] = []
  for (const side of [JAW_L, JAW_R]) {
    side.forEach((idx, j) => {
      const [px, py] = f[idx]
      const t = ((px - a[0]) * ux + (py - a[1]) * uy) / (ul * ul)
      const tx = a[0] + ux * t - px
      const ty = a[1] + uy * t - py
      const tl = Math.hypot(tx, ty) || 1
      const m = W * 0.065 * amount * JAW_WEIGHT[j]
      out.push({ cx: px, cy: py, mx: (tx / tl) * m, my: (ty / tl) * m, r: W * 0.3 })
    })
  }
  return out
}

/* ---------------- WebGL ---------------- */

const VS = `
attribute vec2 a_pos;
uniform float u_yflip;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos.x, a_pos.y * u_yflip, 0.0, 1.0);
}`

const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`

const BILATERAL = `${HEAD}
uniform sampler2D u_img;
uniform vec2 u_step;
uniform float u_sigma;
void main() {
  vec3 c0 = texture2D(u_img, v_uv).rgb;
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  for (int i = -7; i <= 7; i++) {
    float fi = float(i);
    vec3 c = texture2D(u_img, v_uv + u_step * fi).rgb;
    vec3 d = c - c0;
    float w = exp(-fi * fi / 24.5) * exp(-dot(d, d) / (2.0 * u_sigma * u_sigma));
    sum += c * w;
    wsum += w;
  }
  gl_FragColor = vec4(sum / wsum, 1.0);
}`

const COMPOSITE = `${HEAD}
uniform sampler2D u_img;
uniform sampler2D u_smooth;
uniform sampler2D u_mSkin;
uniform sampler2D u_mTeeth;
uniform sampler2D u_mEyes;
uniform float u_smoothAmt;
uniform float u_teethAmt;
uniform float u_eyesAmt;
float skinLikelihood(vec3 c) {
  float cb = -0.1687 * c.r - 0.3313 * c.g + 0.5 * c.b + 0.5;
  float cr = 0.5 * c.r - 0.4187 * c.g - 0.0813 * c.b + 0.5;
  float a = smoothstep(0.26, 0.32, cb) * (1.0 - smoothstep(0.50, 0.56, cb));
  float b = smoothstep(0.49, 0.53, cr) * (1.0 - smoothstep(0.69, 0.75, cr));
  return mix(0.35, 1.0, a * b);
}
void main() {
  vec4 src = texture2D(u_img, v_uv);
  vec3 c = src.rgb;
  if (u_smoothAmt > 0.0) {
    float m = texture2D(u_mSkin, v_uv).r * skinLikelihood(c) * u_smoothAmt;
    vec3 s = texture2D(u_smooth, v_uv).rgb;
    c = mix(c, s, m * 0.88);
    c += (1.0 - c) * m * 0.05;
  }
  if (u_teethAmt > 0.0) {
    float l = luma(c);
    float tooth = texture2D(u_mTeeth, v_uv).r * smoothstep(0.22, 0.5, l) * (1.0 - smoothstep(0.1, 0.26, c.r - c.g));
    vec3 w = c;
    w.b = mix(w.b, max(w.b, (w.r + w.g) * 0.5), 0.95);
    w = mix(vec3(luma(w)), w, 0.45);
    w += (1.0 - w) * 0.22;
    c = mix(c, w, clamp(tooth * u_teethAmt, 0.0, 1.0));
  }
  if (u_eyesAmt > 0.0) {
    float e = texture2D(u_mEyes, v_uv).r * u_eyesAmt;
    vec3 b = (c - 0.5) * 1.18 + 0.5;
    b += (1.0 - b) * 0.2;
    b = mix(vec3(luma(b)), b, 1.15);
    float white = smoothstep(0.45, 0.7, luma(c));
    b.r = mix(b.r, (b.g + b.b) * 0.5, white * 0.35);
    c = mix(c, clamp(b, 0.0, 1.0), e);
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
}`

const MAXP = 64
const WARP = `${HEAD}
uniform sampler2D u_img;
uniform vec2 u_tex;
uniform int u_n;
uniform vec2 u_c[${MAXP}];
uniform vec2 u_m[${MAXP}];
uniform float u_r[${MAXP}];
void main() {
  vec2 p = v_uv * u_tex;
  // Local translation warp per control point; overlapping points are averaged, not
  // added, so neighbouring jaw points never push the same pixels twice (no folds).
  vec2 disp = vec2(0.0);
  float wsum = 0.0;
  for (int i = 0; i < ${MAXP}; i++) {
    if (i >= u_n) break;
    vec2 d = p - u_c[i];
    float dd = dot(d, d);
    float r2 = u_r[i] * u_r[i];
    if (dd < r2) {
      float k = (r2 - dd) / (r2 - dd + dot(u_m[i], u_m[i]));
      float w = k * k;
      disp += w * u_m[i];
      wsum += w;
    }
  }
  gl_FragColor = texture2D(u_img, (p - disp / max(1.0, wsum)) / u_tex);
}`

type Prog = { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null }

class PortraitGL {
  readonly canvas = document.createElement('canvas')
  private gl: WebGLRenderingContext
  private bil: Prog
  private comp: Prog
  private warp: Prog
  private tex: Record<'src' | 'a' | 'b' | 'skin' | 'teeth' | 'eyes', WebGLTexture>
  private fb: Record<'a' | 'b', WebGLFramebuffer>
  private w = 0
  private h = 0
  readonly maxTexture: number

  constructor() {
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false })
    if (!gl) throw new Error('WebGL unavailable')
    this.gl = gl
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)
    this.bil = this.program(BILATERAL)
    this.comp = this.program(COMPOSITE)
    this.warp = this.program(WARP)
    const t = () => {
      const x = gl.createTexture()!
      gl.bindTexture(gl.TEXTURE_2D, x)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      return x
    }
    this.tex = { src: t(), a: t(), b: t(), skin: t(), teeth: t(), eyes: t() }
    this.fb = { a: gl.createFramebuffer()!, b: gl.createFramebuffer()! }
  }

  private program(fs: string): Prog {
    const gl = this.gl
    const p = gl.createProgram()!
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
    const cache = new Map<string, WebGLUniformLocation | null>()
    return { p, u: (n) => (cache.has(n) ? cache.get(n)! : (cache.set(n, gl.getUniformLocation(p, n)), cache.get(n)!)) }
  }

  private upload(name: 'src' | 'skin' | 'teeth' | 'eyes', img: TexImageSource) {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.tex[name])
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
  }

  private resize(w: number, h: number) {
    if (w === this.w && h === this.h) return
    const gl = this.gl
    for (const k of ['a', 'b'] as const) {
      gl.bindTexture(gl.TEXTURE_2D, this.tex[k])
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[k])
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[k], 0)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.canvas.width = w
    this.canvas.height = h
    this.w = w
    this.h = h
  }

  private pass(prog: Prog, target: 'a' | 'b' | null, inputs: Array<[string, WebGLTexture]>, set: (p: Prog) => void) {
    const gl = this.gl
    gl.useProgram(prog.p)
    const loc = gl.getAttribLocation(prog.p, 'a_pos')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    inputs.forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.uniform1i(prog.u(name), i)
    })
    // Render upside-down into textures so every texture keeps row 0 at the top.
    gl.uniform1f(prog.u('u_yflip'), target ? -1 : 1)
    set(prog)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? this.fb[target] : null)
    gl.viewport(0, 0, this.w, this.h)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  /** Run the portrait effects on `src`. Faces are given in pixels of `src`. */
  run(src: HTMLCanvasElement, faces: Pt[][], p: PortraitParams) {
    const gl = this.gl
    const W = src.width
    const H = src.height
    this.resize(W, H)
    this.upload('src', src)
    const masks = buildMasks(faces, W, H)
    this.upload('skin', masks.skin)
    this.upload('teeth', masks.teeth)
    this.upload('eyes', masks.eyes)
    const fw = faces.reduce((a, f) => a + faceWidth(f), 0) / Math.max(1, faces.length)
    const radius = Math.max(2, fw * 0.035)
    const slim = p.slim > 0 ? faces.flatMap((f) => slimControls(f, p.slim / 100)).slice(0, MAXP) : []

    if (p.smooth > 0) {
      this.pass(this.bil, 'a', [['u_img', this.tex.src]], (g) => {
        gl.uniform2f(g.u('u_step'), radius / 7 / W, 0)
        gl.uniform1f(g.u('u_sigma'), 0.075 + 0.05 * (p.smooth / 100))
      })
      this.pass(this.bil, 'b', [['u_img', this.tex.a]], (g) => {
        gl.uniform2f(g.u('u_step'), 0, radius / 7 / H)
        gl.uniform1f(g.u('u_sigma'), 0.075 + 0.05 * (p.smooth / 100))
      })
    }
    this.pass(
      this.comp,
      slim.length ? 'a' : null,
      [
        ['u_img', this.tex.src],
        ['u_smooth', this.tex.b],
        ['u_mSkin', this.tex.skin],
        ['u_mTeeth', this.tex.teeth],
        ['u_mEyes', this.tex.eyes],
      ],
      (g) => {
        gl.uniform1f(g.u('u_smoothAmt'), p.smooth / 100)
        gl.uniform1f(g.u('u_teethAmt'), p.teeth / 100)
        gl.uniform1f(g.u('u_eyesAmt'), p.eyes / 100)
      },
    )
    if (slim.length) {
      this.pass(this.warp, null, [['u_img', this.tex.a]], (g) => {
        gl.uniform2f(g.u('u_tex'), W, H)
        gl.uniform1i(g.u('u_n'), slim.length)
        const c = new Float32Array(MAXP * 2)
        const m = new Float32Array(MAXP * 2)
        const r = new Float32Array(MAXP)
        slim.forEach((s, i) => {
          c.set([s.cx, s.cy], i * 2)
          m.set([s.mx, s.my], i * 2)
          r[i] = s.r
        })
        gl.uniform2fv(g.u('u_c[0]'), c)
        gl.uniform2fv(g.u('u_m[0]'), m)
        gl.uniform1fv(g.u('u_r[0]'), r)
      })
    }
    return this.canvas
  }
}

let gl: PortraitGL | null = null
const portraitGL = () => (gl ??= new PortraitGL())

const toPx = (faces: Face[], w: number, h: number, ox = 0, oy = 0, s = 1): Pt[][] =>
  faces.map((f) => f.map(([x, y]) => [(x * w - ox) * s, (y * h - oy) * s] as Pt))

/** Live preview on the screen-sized image. Returns a canvas owned by the renderer. */
export function previewPortrait(src: HTMLCanvasElement, faces: Face[], p: PortraitParams) {
  return portraitGL().run(src, toPx(faces, src.width, src.height), p)
}

/** Apply the effects to the full-size photo, one padded face region at a time. */
export function bakePortrait(base: Raster, faces: Face[], p: PortraitParams) {
  const r = portraitGL()
  const out = cloneCanvas(base.full)
  const octx = ctx2d(out)
  const W = base.w
  const H = base.h
  for (const f of toPx(faces, W, H)) {
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (const [x, y] of f) {
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.6
    const rx = Math.max(0, Math.floor(x0 - pad))
    const ry = Math.max(0, Math.floor(y0 - pad))
    const rw = Math.min(W, Math.ceil(x1 + pad)) - rx
    const rh = Math.min(H, Math.ceil(y1 + pad)) - ry
    if (rw < 8 || rh < 8) continue
    const s = Math.min(1, r.maxTexture / Math.max(rw, rh))
    const region = createCanvas(rw * s, rh * s)
    const rctx = ctx2d(region)
    rctx.imageSmoothingQuality = 'high'
    rctx.drawImage(out, rx, ry, rw, rh, 0, 0, region.width, region.height)
    const face = f.map(([x, y]) => [(x - rx) * s, (y - ry) * s] as Pt)
    const res = r.run(region, [face], p)
    octx.clearRect(rx, ry, rw, rh)
    octx.drawImage(res, 0, 0, res.width, res.height, rx, ry, rw, rh)
    region.width = 0
  }
  return out
}
