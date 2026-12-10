import '@fontsource/pacifico/400.css'
import '@fontsource/bebas-neue/400.css'
import '@fontsource/caveat/700.css'
import '@fontsource/playfair-display/700.css'
import '@fontsource/playfair-display/700-italic.css'
import '@fontsource/archivo-black/400.css'
import '@fontsource/space-mono/700.css'

export type FontDef = { id: string; label: string; family: string; style: string }

/** `style` is the Konva fontStyle: an optional "italic" plus a weight. */
export const FONTS: FontDef[] = [
  { id: 'bricolage', label: 'Bold', family: 'Bricolage Grotesque Variable', style: '800' },
  { id: 'figtree', label: 'Clean', family: 'Figtree Variable', style: '700' },
  { id: 'playfair', label: 'Elegant', family: 'Playfair Display', style: 'italic 700' },
  { id: 'pacifico', label: 'Script', family: 'Pacifico', style: '400' },
  { id: 'bebas', label: 'Poster', family: 'Bebas Neue', style: '400' },
  { id: 'caveat', label: 'Handwritten', family: 'Caveat', style: '700' },
  { id: 'archivo', label: 'Heavy', family: 'Archivo Black', style: '400' },
  { id: 'mono', label: 'Typewriter', family: 'Space Mono', style: '700' },
]

export const FONT_BY_ID: Record<string, FontDef> = Object.fromEntries(FONTS.map((f) => [f.id, f]))

let ready: Promise<void> | null = null
/** Load every text font so canvas text renders in the right face. */
export function loadFonts() {
  if (!ready) {
    ready = Promise.all(
      FONTS.map((f) => document.fonts.load(`${f.style} 48px "${f.family}"`).catch(() => [])),
    ).then(() => undefined)
  }
  return ready
}
