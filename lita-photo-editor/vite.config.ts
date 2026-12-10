import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const SERVER_ENV = ['FAL_KEY', 'AI_MOCK', 'ALLOWED_ORIGINS', 'AI_RATE_LIMIT']

/**
 * Serves the Vercel Function in api/ai.ts during `npm run dev`, so the online AI tools work locally
 * without the Vercel CLI. Server-only variables come from .env.local and never reach the browser bundle
 * (only VITE_* variables do).
 */
function devApi(env: Record<string, string>): Plugin {
  return {
    name: 'lita-dev-api',
    apply: 'serve',
    configureServer(server) {
      for (const k of SERVER_ENV) if (env[k] !== undefined && process.env[k] === undefined) process.env[k] = env[k]
      server.middlewares.use('/api/ai', async (req, res, next) => {
        try {
          const mod = (await server.ssrLoadModule('/api/ai.ts')) as Record<string, (r: Request) => Promise<Response>>
          const method = (req.method ?? 'GET').toUpperCase()
          const handler = mod[method]
          if (typeof handler !== 'function') {
            res.statusCode = 405
            res.end()
            return
          }
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === 'string') headers.set(k, v)
            else if (Array.isArray(v)) headers.set(k, v.join(', '))
          }
          const url = new URL(req.originalUrl ?? req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
          const hasBody = chunks.length > 0 && method !== 'GET' && method !== 'HEAD'
          const response = await handler(new Request(url, { method, headers, body: hasBody ? Buffer.concat(chunks) : undefined }))
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          if (response.body) {
            const reader = response.body.getReader()
            for (;;) {
              const { done, value } = await reader.read()
              if (done) break
              res.write(value)
            }
          }
          res.end()
        } catch (e) {
          next(e)
        }
      })
    },
  }
}

/**
 * onnxruntime-web references its own WebAssembly file, so Vite copies a 24 MB .wasm into the build.
 * Background removal never loads it (the runtime is fetched together with the model), so leave it out.
 */
function dropUnusedOrtWasm(): Plugin {
  return {
    name: 'lita-drop-unused-ort-wasm',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const name of Object.keys(bundle)) if (/ort-wasm[^/]*\.wasm$/.test(name)) delete bundle[name]
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), devApi(env), dropUnusedOrtWasm()],
    server: { host: true },
    build: { chunkSizeWarningLimit: 900 },
    // The background-removal worker loads its runtime with dynamic imports.
    worker: { format: 'es' as const, plugins: () => [dropUnusedOrtWasm()] },
    // Pre-bundle up front so the dev server doesn't reload the page the first time these load.
    optimizeDeps: { include: ['@imgly/background-removal', '@mediapipe/tasks-vision'] },
  }
})
