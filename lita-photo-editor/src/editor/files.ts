import { decodeImage, decodeUrl, makeRaster } from '../engine/image'
import { useEditor } from './store'
import { errorText, nextFrame, toast } from './ui'

/** Open the system file picker (must be called from a tap/click). */
export function pickFiles(opts: { multiple?: boolean; camera?: boolean } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.multiple = !!opts.multiple
    if (opts.camera) input.setAttribute('capture', 'environment')
    input.style.display = 'none'
    input.addEventListener('change', () => {
      resolve(Array.from(input.files ?? []))
      input.remove()
    })
    input.addEventListener('cancel', () => {
      resolve([])
      input.remove()
    })
    document.body.appendChild(input)
    input.click()
  })
}

export const SAMPLES = [
  { id: 'portrait', label: 'Portrait', url: '/samples/portrait.jpg' },
  { id: 'coffee', label: 'Coffee', url: '/samples/coffee.jpg' },
  { id: 'cat', label: 'Cat', url: '/samples/cat.jpg' },
]

/** Decode a photo and open it in the editor, with a busy indicator and friendly errors. */
export async function openPhoto(src: File | string) {
  const s = useEditor.getState()
  s.setBusy({ label: 'Opening photo…' })
  await nextFrame()
  try {
    const canvas = typeof src === 'string' ? await decodeUrl(src) : await decodeImage(src, src.name)
    useEditor.getState().open(makeRaster(canvas))
    return true
  } catch (e) {
    toast(errorText(e, 'This photo couldn’t be opened. Try a JPG or PNG.'), 'error')
    return false
  } finally {
    useEditor.getState().setBusy(null)
  }
}
