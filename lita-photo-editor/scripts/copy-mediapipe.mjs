// Copies MediaPipe's WebAssembly runtime into public/ so it is served by our own host.
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'node_modules/@mediapipe/tasks-vision/wasm')
const to = join(root, 'public/mediapipe')
if (!existsSync(from)) {
  console.warn('copy-mediapipe: @mediapipe/tasks-vision is not installed, skipping')
  process.exit(0)
}
mkdirSync(to, { recursive: true })
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(join(from, f), join(to, f))
console.log('copy-mediapipe: copied runtime to public/mediapipe')
