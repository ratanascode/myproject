import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { FriendlyError } from '../engine/image'

/** One face: 478 landmarks in pixels of the image they were detected on, normalized to 0..1. */
export type Face = Array<[number, number]>

const WASM_LOADER = '/mediapipe/vision_wasm_internal.js'
const WASM_BINARY = '/mediapipe/vision_wasm_internal.wasm'
const MODEL = '/models/face_landmarker.task'

/** Download with byte progress (falls back to an estimate when the size is unknown). */
async function fetchBytes(url: string, onBytes: (n: number) => void): Promise<Uint8Array> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} for ${url}`)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.length
    onBytes(value.length)
  }
  const out = new Uint8Array(total)
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

let landmarker: Promise<FaceLandmarker> | null = null

/** Load MediaPipe Face Landmarker once. `onProgress` gets 0..1 while files download. */
export function loadLandmarker(onProgress?: (p: number) => void) {
  if (!landmarker) {
    landmarker = (async () => {
      const EXPECTED = 15_000_000 + 3_760_000
      let got = 0
      const tick = (n: number) => {
        got += n
        onProgress?.(Math.min(0.97, got / EXPECTED))
      }
      const [vision, wasm, model] = await Promise.all([
        import('@mediapipe/tasks-vision'),
        fetchBytes(WASM_BINARY, tick),
        fetchBytes(MODEL, tick),
      ])
      const wasmUrl = URL.createObjectURL(new Blob([wasm as BlobPart], { type: 'application/wasm' }))
      const lm = await vision.FaceLandmarker.createFromOptions(
        { wasmLoaderPath: WASM_LOADER, wasmBinaryPath: wasmUrl },
        {
          baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
          runningMode: 'IMAGE',
          numFaces: 6,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
        },
      )
      onProgress?.(1)
      return lm
    })().catch((e) => {
      landmarker = null
      console.error(e)
      throw new FriendlyError('Face detection couldn’t load. Check your connection and try again.')
    })
  }
  return landmarker
}

/** Find faces on an image (use a screen-sized copy: it is faster and accurate enough). */
export async function detectFaces(src: HTMLCanvasElement, onProgress?: (p: number) => void): Promise<Face[]> {
  const lm = await loadLandmarker(onProgress)
  const res = lm.detect(src)
  return res.faceLandmarks.map((pts) => pts.map((p) => [p.x, p.y] as [number, number]))
}
