import Konva from 'konva'
import { FONT_BY_ID, FONTS } from './fonts'
import { EMOJI_FONT, loadSticker } from './stickers'
import type { Layer, StickerLayer, TextLayer } from './types'

/** Konva attributes for a text layer (shared by the live canvas and the exporter). */
export function textAttrs(l: TextLayer): Konva.TextConfig {
  const font = FONT_BY_ID[l.font] ?? FONTS[0]
  return {
    text: l.text.trim() ? l.text : ' ',
    fontFamily: `"${font.family}"`,
    fontStyle: font.style,
    fontSize: l.size,
    fill: l.color,
    align: l.align,
    lineHeight: 1.15,
    padding: l.size * 0.12,
    stroke: l.outline.on ? l.outline.color : undefined,
    strokeWidth: l.outline.on ? Math.max(1, l.outline.width * l.size) : 0,
    strokeEnabled: l.outline.on,
    fillAfterStrokeEnabled: true,
    lineJoin: 'round',
    shadowEnabled: l.shadow.on,
    shadowColor: l.shadow.color,
    shadowBlur: l.shadow.blur * l.size * 0.6,
    shadowOffsetX: l.size * 0.03,
    shadowOffsetY: l.size * 0.05,
    shadowOpacity: 0.6,
  }
}

export function emojiAttrs(l: StickerLayer & { source: { type: 'emoji' } }): Konva.TextConfig {
  return { text: l.source.char, fontSize: l.size, fontFamily: EMOJI_FONT, lineHeight: 1, padding: l.size * 0.05 }
}

export function transformAttrs(l: Layer) {
  return { x: l.x, y: l.y, rotation: l.rotation, scaleX: l.scale, scaleY: l.scale, opacity: l.opacity }
}

/** Center a node on its position. */
export function centerNode(n: Konva.Node) {
  n.offsetX(n.width() / 2)
  n.offsetY(n.height() / 2)
}

/** Build a stand-alone Konva node for a layer (used when exporting at full size). */
export async function createNode(l: Layer): Promise<Konva.Node> {
  let node: Konva.Shape
  if (l.kind === 'text') node = new Konva.Text(textAttrs(l))
  else if (l.source.type === 'emoji') node = new Konva.Text(emojiAttrs(l as StickerLayer & { source: { type: 'emoji' } }))
  else {
    const img = await loadSticker(l.source.id)
    node = new Konva.Image({ image: img, width: l.size, height: l.size })
  }
  node.setAttrs(transformAttrs(l))
  centerNode(node)
  return node
}
