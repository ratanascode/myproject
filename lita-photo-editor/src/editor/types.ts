import type { Adjust } from '../engine/gl'
import type { Raster } from '../engine/image'

/** Position, rotation and size of layers are in pixels of the current base image. */
type LayerBase = {
  id: string
  x: number
  y: number
  rotation: number
  scale: number
  opacity: number
}

export type TextLayer = LayerBase & {
  kind: 'text'
  text: string
  font: string
  /** Font size in image pixels at scale 1. */
  size: number
  color: string
  align: 'left' | 'center' | 'right'
  outline: { on: boolean; color: string; width: number }
  shadow: { on: boolean; color: string; blur: number }
}

export type StickerLayer = LayerBase & {
  kind: 'sticker'
  source: { type: 'emoji'; char: string } | { type: 'svg'; id: string }
  /** Size in image pixels at scale 1. */
  size: number
}

export type Layer = TextLayer | StickerLayer

export type Doc = {
  base: Raster
  adjust: Adjust
  filterId: string
  /** 0..100 */
  filterAmt: number
  layers: Layer[]
}

export type ToolId = 'crop' | 'adjust' | 'filters' | 'portrait' | 'ai' | 'text' | 'stickers' | 'collage'
