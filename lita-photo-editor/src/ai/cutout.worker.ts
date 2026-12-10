// Runs IMG.LY background removal off the main thread so the page stays responsive.
import { segmentForeground } from '@imgly/background-removal'

type Request = { image: ImageData; model: 'isnet_quint8' | 'isnet_fp16'; publicPath?: string }

type WorkerScope = {
  onmessage: ((e: MessageEvent<Request>) => void) | null
  postMessage: (message: unknown, transfer?: Transferable[]) => void
}
const scope = self as unknown as WorkerScope

scope.onmessage = async (e: MessageEvent<Request>) => {
  const { image, model, publicPath } = e.data
  try {
    // Raw RGBA in the library's own format (it doesn't accept ImageData directly).
    const input = new Blob([image.data], { type: `image/x-rgba8;width=${image.width};height=${image.height}` })
    const blob = await segmentForeground(input, {
      model,
      ...(publicPath ? { publicPath } : {}),
      output: { format: 'image/x-rgba8' },
      progress: (key: string, current: number, total: number) => scope.postMessage({ type: 'progress', key, current, total }),
    })
    const rgba = new Uint8Array(await blob.arrayBuffer())
    // Keep only the alpha channel: that is the subject mask.
    const alpha = new Uint8ClampedArray(image.width * image.height)
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]
    scope.postMessage({ type: 'done', alpha, w: image.width, h: image.height }, [alpha.buffer])
  } catch (err) {
    scope.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
