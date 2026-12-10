import type Konva from 'konva'
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { Group, Image as KImage, Layer as KLayer, Stage, Text as KText, Transformer } from 'react-konva'
import { GLRenderer } from '../engine/gl'
import { loadFonts } from './fonts'
import { centerNode, emojiAttrs, textAttrs, transformAttrs } from './layerNodes'
import { paramsOf } from './render'
import { loadSticker } from './stickers'
import { useEditor } from './store'
import type { Layer, StickerLayer } from './types'
import { useElementSize, useIsDesktop } from './ui'

let previewGL: GLRenderer | null = null
/** The live preview renderer (one WebGL context shared by the canvas and the crop view). */
export function previewRenderer() {
  if (!previewGL) previewGL = new GLRenderer()
  return previewGL
}

export function fitInto(w: number, h: number, cw: number, ch: number, pad: number) {
  const s = Math.max(0.01, Math.min((cw - pad * 2) / w, (ch - pad * 2) / h))
  return { s, x: (cw - w * s) / 2, y: (ch - h * s) / 2 }
}

function useStickerImage(id: string | null) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    if (!id) return
    let alive = true
    loadSticker(id).then((i) => alive && setImg(i))
    return () => {
      alive = false
    }
  }, [id])
  return img
}

type NodeProps = {
  layer: Layer
  onSelect: (id: string) => void
}

function useLayerHandlers(layer: Layer, onSelect: (id: string) => void) {
  const { begin, end, updateLayer } = useEditor.getState()
  return {
    id: layer.id,
    name: 'layer',
    draggable: true,
    onMouseDown: () => onSelect(layer.id),
    onTouchStart: () => onSelect(layer.id),
    onDragStart: () => {
      onSelect(layer.id)
      begin()
    },
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      updateLayer(layer.id, { x: e.target.x(), y: e.target.y() }, false)
      end()
    },
    onTransformStart: begin,
    onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
      const n = e.target
      updateLayer(layer.id, { x: n.x(), y: n.y(), rotation: n.rotation(), scale: Math.abs(n.scaleX()) }, false)
      end()
    },
  }
}

function TextNode({ layer, onSelect, fontsKey }: NodeProps & { fontsKey: number }) {
  const ref = useRef<Konva.Text>(null)
  const handlers = useLayerHandlers(layer, onSelect)
  useLayoutEffect(() => {
    if (ref.current) centerNode(ref.current)
  })
  if (layer.kind !== 'text') return null
  return <KText ref={ref} key={fontsKey} {...textAttrs(layer)} {...transformAttrs(layer)} {...handlers} />
}

function StickerNode({ layer, onSelect, onReady }: NodeProps & { onReady: () => void }) {
  const l = layer as StickerLayer
  const ref = useRef<Konva.Shape | null>(null)
  const setRef = (n: Konva.Shape | null) => {
    ref.current = n
  }
  const handlers = useLayerHandlers(layer, onSelect)
  const img = useStickerImage(l.source.type === 'svg' ? l.source.id : null)
  useLayoutEffect(() => {
    if (ref.current) centerNode(ref.current)
  })
  // The selection box can only attach once the sticker image exists.
  useEffect(() => {
    if (img) onReady()
  }, [img, onReady])
  if (l.source.type === 'emoji') {
    return <KText ref={setRef} {...emojiAttrs(l as StickerLayer & { source: { type: 'emoji' } })} {...transformAttrs(l)} {...handlers} />
  }
  if (!img) return null
  return <KImage ref={setRef} image={img} width={l.size} height={l.size} {...transformAttrs(l)} {...handlers} />
}

export function Viewport() {
  const doc = useEditor((s) => s.doc)!
  const original = useEditor((s) => s.original)
  const comparing = useEditor((s) => s.comparing)
  const override = useEditor((s) => s.override)
  const selectedId = useEditor((s) => s.selectedId)
  const desktop = useIsDesktop()
  const [wrapRef, size] = useElementSize<HTMLDivElement>()
  const imgRef = useRef<Konva.Image>(null)
  const trRef = useRef<Konva.Transformer>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const [fontsKey, bumpFonts] = useReducer((n: number) => n + 1, 0)
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const [nodesKey, bumpNodes] = useReducer((n: number) => n + 1, 0)
  const renderer = previewRenderer()

  useEffect(() => {
    let alive = true
    loadFonts().then(() => alive && bumpFonts())
    renderer.onRestored = rerender
    return () => {
      alive = false
    }
  }, [renderer])

  // Re-render the photo whenever the pixels or look change.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (override) renderer.setSource(override.canvas, override.key)
      else renderer.setSource(doc.base.preview, doc.base.id)
      renderer.render(paramsOf(doc))
      imgRef.current?.getLayer()?.batchDraw()
    })
    return () => cancelAnimationFrame(id)
  }, [renderer, doc.base, doc.adjust, doc.filterId, doc.filterAmt, override, comparing, size.w, size.h])

  // Attach the transformer to the selected layer.
  useEffect(() => {
    const tr = trRef.current
    if (!tr) return
    const node = selectedId && !comparing ? stageRef.current?.findOne(`#${selectedId}`) : null
    tr.nodes(node ? [node] : [])
    tr.getLayer()?.batchDraw()
  }, [selectedId, doc.layers, comparing, fontsKey, nodesKey])

  const select = (id: string | null) => {
    const s = useEditor.getState()
    s.select(id)
    if (!id) return
    const l = s.doc?.layers.find((x) => x.id === id)
    if (l && s.tool !== 'text' && s.tool !== 'stickers') s.setTool(l.kind === 'text' ? 'text' : 'stickers')
    if (l && s.tool === 'text' && l.kind === 'sticker') s.setTool('stickers')
    if (l && s.tool === 'stickers' && l.kind === 'text') s.setTool('text')
  }

  const pad = desktop ? 32 : 14
  const view = comparing && original ? original : doc.base
  const fit = fitInto(view.w, view.h, size.w, size.h, pad)
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

  return (
    <div ref={wrapRef} className="absolute inset-0 touch-none select-none" data-testid="viewport">
      {size.w > 0 && (
        <Stage
          ref={stageRef}
          width={size.w}
          height={size.h}
          onMouseDown={(e) => (e.target === e.target.getStage() || e.target === imgRef.current) && select(null)}
          onTouchStart={(e) => (e.target === e.target.getStage() || e.target === imgRef.current) && select(null)}
        >
          <KLayer>
            <Group x={fit.x} y={fit.y} scaleX={fit.s} scaleY={fit.s}>
              {comparing && original ? (
                <KImage image={original.preview} width={original.w} height={original.h} listening={false} />
              ) : (
                <>
                  <KImage ref={imgRef} image={renderer.canvas} width={doc.base.w} height={doc.base.h} />
                  {doc.layers.map((l) =>
                    l.kind === 'text' ? (
                      <TextNode key={l.id} layer={l} onSelect={select} fontsKey={fontsKey} />
                    ) : (
                      <StickerNode key={l.id} layer={l} onSelect={select} onReady={bumpNodes} />
                    ),
                  )}
                </>
              )}
            </Group>
            <Transformer
              ref={trRef}
              keepRatio
              enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
              rotationSnaps={[0, 90, 180, 270]}
              rotationSnapTolerance={4}
              anchorSize={touch ? 22 : 12}
              anchorCornerRadius={touch ? 11 : 6}
              anchorStroke="#2D4BFF"
              anchorStrokeWidth={2}
              anchorFill="#fff"
              borderStroke="#2D4BFF"
              borderStrokeWidth={1.5}
              rotateAnchorOffset={touch ? 34 : 26}
              padding={4}
              flipEnabled={false}
              boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 24 || Math.abs(newBox.height) < 24 ? oldBox : newBox)}
            />
          </KLayer>
        </Stage>
      )}
      {comparing && (
        <span className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-pill bg-ink/80 px-3 py-1 text-xs font-semibold text-white">
          Original
        </span>
      )}
    </div>
  )
}
