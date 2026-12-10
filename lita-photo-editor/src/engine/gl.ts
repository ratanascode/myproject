import { buildLut, type FilterDef } from './filters'

/** User adjustments, each -100..100 (sharpness 0..100). */
export type Adjust = {
  brightness: number
  contrast: number
  saturation: number
  warmth: number
  sharpness: number
  vignette: number
}

export const ZERO_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, sharpness: 0, vignette: 0 }

export type RenderParams = {
  adjust: Adjust
  filter: FilterDef | null
  /** Filter strength 0..1 */
  amount: number
}

export function isIdentity(p: RenderParams) {
  const a = p.adjust
  const noAdjust = !a.brightness && !a.contrast && !a.saturation && !a.warmth && !a.sharpness && !a.vignette
  return noAdjust && (!p.filter || p.filter.id === 'none' || p.amount <= 0)
}

const VS = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform sampler2D u_img;
uniform sampler2D u_lut;
uniform vec2 u_tex;
uniform vec2 u_origin;
uniform vec2 u_full;
uniform float u_sharpR;
uniform float u_grainCell;
uniform float u_bright;
uniform float u_contrast;
uniform float u_sat;
uniform float u_warmth;
uniform float u_sharp;
uniform float u_vig;
uniform float u_amt;
uniform float u_useLut;
uniform mat3 u_mat;
uniform float u_fSat;
uniform float u_fBright;
uniform float u_fContrast;
uniform float u_fWarmth;
uniform float u_fVig;
uniform float u_fGrain;
uniform vec3 u_fShadow;
uniform vec3 u_fHigh;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 brightness(vec3 c, float b) { return pow(max(c, vec3(0.0)), vec3(exp2(-b * 0.85))); }
vec3 contrast(vec3 c, float k) { float f = k >= 0.0 ? 1.0 + k * 0.9 : 1.0 + k * 0.75; return (c - 0.5) * f + 0.5; }
vec3 saturate(vec3 c, float s) { return mix(vec3(luma(c)), c, s); }
vec3 warm(vec3 c, float w) { return c * vec3(1.0 + 0.16 * w, 1.0 + 0.03 * w, 1.0 - 0.16 * w); }
float vigMask(vec2 g) {
  vec2 p = g / u_full - 0.5;
  float d = length(p) * 1.41421;
  return smoothstep(0.3, 1.05, d);
}
vec3 vignette(vec3 c, float v, float m) {
  return v >= 0.0 ? c * (1.0 - m * v * 0.85) : mix(c, vec3(1.0), m * -v * 0.8);
}
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 lut(vec3 c) {
  vec3 x = (clamp(c, 0.0, 1.0) * 255.0 + 0.5) / 256.0;
  return vec3(texture2D(u_lut, vec2(x.r, 0.5)).r, texture2D(u_lut, vec2(x.g, 0.5)).g, texture2D(u_lut, vec2(x.b, 0.5)).b);
}

void main() {
  vec4 src = texture2D(u_img, v_uv);
  vec3 c = src.rgb;
  vec2 g = u_origin + v_uv * u_tex;

  if (u_sharp > 0.0) {
    vec2 o = u_sharpR / u_tex;
    vec3 b = texture2D(u_img, v_uv + vec2(o.x, 0.0)).rgb + texture2D(u_img, v_uv - vec2(o.x, 0.0)).rgb
           + texture2D(u_img, v_uv + vec2(0.0, o.y)).rgb + texture2D(u_img, v_uv - vec2(0.0, o.y)).rgb
           + texture2D(u_img, v_uv + o).rgb + texture2D(u_img, v_uv - o).rgb
           + texture2D(u_img, v_uv + vec2(o.x, -o.y)).rgb + texture2D(u_img, v_uv + vec2(-o.x, o.y)).rgb;
    b /= 8.0;
    c = clamp(c + (c - b) * u_sharp * 1.6, 0.0, 1.0);
  }

  if (u_amt > 0.0) {
    vec3 f = c;
    if (u_useLut > 0.5) f = lut(f);
    f = clamp(u_mat * f, 0.0, 1.0);
    f = saturate(f, u_fSat);
    f = brightness(clamp(f, 0.0, 1.0), u_fBright);
    f = contrast(f, u_fContrast);
    f = warm(f, u_fWarmth);
    float l = luma(clamp(f, 0.0, 1.0));
    f += u_fShadow * (1.0 - l) * (1.0 - l) + u_fHigh * l * l;
    if (u_fVig != 0.0) f = vignette(f, u_fVig, vigMask(g));
    if (u_fGrain > 0.0) {
      float n = hash(floor(g / u_grainCell)) - 0.5;
      f += n * u_fGrain * 0.16;
    }
    c = mix(c, clamp(f, 0.0, 1.0), u_amt);
  }

  c = brightness(clamp(c, 0.0, 1.0), u_bright);
  c = contrast(c, u_contrast);
  c = saturate(c, 1.0 + u_sat * (u_sat > 0.0 ? 0.9 : 1.0));
  c = warm(c, u_warmth);
  if (u_vig != 0.0) c = vignette(c, u_vig, vigMask(g));
  c = clamp(c, 0.0, 1.0);
  gl_FragColor = vec4(c * src.a, src.a);
}`

const IDENTITY3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]

type Uniforms = Record<string, WebGLUniformLocation | null>

/**
 * Renders a source image through adjustments + a filter preset. The output is the
 * renderer's own canvas, sized to the source (or tile) it was given.
 */
export class GLRenderer {
  readonly canvas: HTMLCanvasElement
  private gl!: WebGLRenderingContext
  private u: Uniforms = {}
  private srcTex: WebGLTexture | null = null
  private lutTex: WebGLTexture | null = null
  private srcKey: unknown = null
  private lutKey: string | null = null
  private texW = 1
  private texH = 1
  private lost = false
  maxTexture = 4096
  /** Called after the context comes back from a loss so owners can re-render. */
  onRestored: (() => void) | null = null

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas')
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.lost = true
    })
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.init()
      this.onRestored?.()
    })
    this.init()
  }

  private init() {
    const gl = this.canvas.getContext('webgl', {
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      antialias: false,
      alpha: true,
    })
    if (!gl) throw new Error('WebGL is not available')
    this.gl = gl
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
    const prog = gl.createProgram()!
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error')
      gl.attachShader(prog, s)
    }
    compile(gl.VERTEX_SHADER, VS)
    compile(gl.FRAGMENT_SHADER, FS)
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link error')
    gl.useProgram(prog)

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'a_pos')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    const names = [
      'u_img', 'u_lut', 'u_tex', 'u_origin', 'u_full', 'u_sharpR', 'u_grainCell', 'u_bright', 'u_contrast', 'u_sat',
      'u_warmth', 'u_sharp', 'u_vig', 'u_amt', 'u_useLut', 'u_mat', 'u_fSat', 'u_fBright', 'u_fContrast', 'u_fWarmth',
      'u_fVig', 'u_fGrain', 'u_fShadow', 'u_fHigh',
    ]
    this.u = {}
    for (const n of names) this.u[n] = gl.getUniformLocation(prog, n)

    this.srcTex = this.makeTexture()
    this.lutTex = this.makeTexture()
    this.srcKey = null
    this.lutKey = null
    gl.uniform1i(this.u.u_img, 0)
    gl.uniform1i(this.u.u_lut, 1)
  }

  private makeTexture() {
    const gl = this.gl
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return t
  }

  /** Upload a source image. `key` skips re-uploading the same image. */
  setSource(src: HTMLCanvasElement | HTMLImageElement | ImageBitmap, key?: unknown) {
    if (this.lost) return
    if (key !== undefined && key === this.srcKey) return
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
    this.texW = src.width
    this.texH = src.height
    this.srcKey = key ?? null
  }

  /**
   * Render the current source. `origin`/`full` describe where this texture sits inside
   * the full image (for tiled export); by default the texture is the full image.
   */
  render(p: RenderParams, origin: [number, number] = [0, 0], full?: [number, number]) {
    if (this.lost) return
    const gl = this.gl
    const [fw, fh] = full ?? [this.texW, this.texH]
    if (this.canvas.width !== this.texW || this.canvas.height !== this.texH) {
      this.canvas.width = this.texW
      this.canvas.height = this.texH
    }
    gl.viewport(0, 0, this.texW, this.texH)

    const f = p.filter && p.filter.id !== 'none' ? p.filter : null
    const amt = f ? Math.max(0, Math.min(1, p.amount)) : 0
    if (f && f.id !== this.lutKey) {
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, this.lutTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildLut(f))
      this.lutKey = f.id
    }
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex)

    const a = p.adjust
    const u = this.u
    gl.uniform2f(u.u_tex, this.texW, this.texH)
    gl.uniform2f(u.u_origin, origin[0], origin[1])
    gl.uniform2f(u.u_full, fw, fh)
    gl.uniform1f(u.u_sharpR, Math.max(1, Math.max(fw, fh) / 1400))
    gl.uniform1f(u.u_grainCell, Math.max(1, Math.max(fw, fh) / 1600))
    gl.uniform1f(u.u_bright, a.brightness / 100)
    gl.uniform1f(u.u_contrast, a.contrast / 100)
    gl.uniform1f(u.u_sat, a.saturation / 100)
    gl.uniform1f(u.u_warmth, a.warmth / 100)
    gl.uniform1f(u.u_sharp, a.sharpness / 100)
    gl.uniform1f(u.u_vig, a.vignette / 100)
    gl.uniform1f(u.u_amt, amt)
    gl.uniform1f(u.u_useLut, f?.curves ? 1 : 0)
    const m = f?.matrix ?? IDENTITY3
    // GLSL matrices are column-major; our presets are row-major.
    gl.uniformMatrix3fv(u.u_mat, false, [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]])
    gl.uniform1f(u.u_fSat, f?.saturation ?? 1)
    gl.uniform1f(u.u_fBright, (f?.brightness ?? 0) / 100)
    gl.uniform1f(u.u_fContrast, (f?.contrast ?? 0) / 100)
    gl.uniform1f(u.u_fWarmth, (f?.warmth ?? 0) / 100)
    gl.uniform1f(u.u_fVig, (f?.vignette ?? 0) / 100)
    gl.uniform1f(u.u_fGrain, f?.grain ?? 0)
    const st = f?.shadowTint ?? [0, 0, 0]
    const ht = f?.highlightTint ?? [0, 0, 0]
    gl.uniform3f(u.u_fShadow, st[0], st[1], st[2])
    gl.uniform3f(u.u_fHigh, ht[0], ht[1], ht[2])

    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }
}

let shared: GLRenderer | null = null
/** One offscreen renderer for exports and thumbnails (browsers cap live WebGL contexts). */
export function sharedRenderer() {
  if (!shared) shared = new GLRenderer()
  return shared
}
