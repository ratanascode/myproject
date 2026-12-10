# Lita Photo Editor

A mobile-first photo editor that runs in the browser. React + Vite + TypeScript + Tailwind, with a WebGL image pipeline and Konva for movable layers.

## Run it

```bash
cd lita-photo-editor
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
```

## What's in it

| Area | Where |
|---|---|
| Landing page (live before/after demo, feature blocks, footer) | `src/pages/Landing.tsx`, `src/components/BeforeAfter.tsx` |
| Privacy / Terms (starting drafts, have them reviewed) | `src/pages/Legal.tsx` |
| Editor shell: top bar, tool rail / bottom bar, uploader, save sheet, shortcuts | `src/editor/EditorPage.tsx` |
| Document state + undo/redo (frees bitmaps that fall out of history) | `src/editor/store.ts` |
| WebGL pipeline: adjustments, filter curves/matrix/tints, vignette, grain, sharpen | `src/engine/gl.ts` |
| Filter presets (25 + Original) | `src/engine/filters.ts` |
| Crop / rotate / flip / straighten math | `src/engine/geometry.ts`, UI in `src/editor/crop.tsx` |
| Canvas with movable text & sticker layers | `src/editor/Viewport.tsx`, `src/editor/layerNodes.ts` |
| Tool panels (Adjust, Filters, Text, Stickers) | `src/editor/panels.tsx` |
| Stickers (original SVG set) and emoji | `src/editor/stickers.ts` |
| Collage maker (17 layouts, 2–6 photos) | `src/collage/` |
| Full-resolution export (tiled GPU rendering) | `src/editor/render.ts` |
| Portrait tools: face detection, skin/teeth/eye masks, retouch + slim shaders | `src/portrait/` |

## How editing works

- The photo is decoded once (EXIF rotation respected) into a full-size canvas plus a ≤1600 px preview. Huge photos are scaled to stay under browser canvas limits (16 MP on iPhone, 40 MP elsewhere).
- Adjust and Filters are non-destructive: they're parameters rendered live on the preview by one WebGL shader, and re-rendered on the full-size image in 4096 px tiles when you save.
- Crop/rotate is baked into a new bitmap when applied; text and sticker positions are carried through the same transform.
- Every change is an undo step; slider drags and layer drags count as one step each.

## Portrait tools

- Faces are found with MediaPipe Face Landmarker (478 points per face, up to 6 faces), running on the device. The model (`public/models/face_landmarker.task`, Apache-2.0) and the WebAssembly runtime are served from our own host; `npm run dev` / `npm run build` copy the runtime from `node_modules` into `public/mediapipe/`.
- Landmarks give soft masks for skin (face outline minus eyes, brows and lips), teeth (inner lips) and eyes.
- One WebGL pass chain does an edge-preserving (bilateral) blur blended into the skin mask, whitens bright, low-red pixels inside the mouth, brightens the eyes, then a local translation warp pulls the jawline toward the face's center line for Slim face.
- Sliders preview live on the screen-sized image. **Apply retouch** (or switching tools / saving) re-runs the effects on the full-size photo, one padded face region at a time.

## Shortcuts

Ctrl/⌘+Z undo · Ctrl/⌘+Shift+Z or Ctrl/⌘+Y redo · Delete removes the selected text or sticker · Esc deselects.

## Sample photos

`public/samples/` holds three copyright-free photos taken from scikit-image's sample data: the astronaut portrait (NASA, public domain), coffee (CC0, Rachel Michetti) and Chelsea the cat (CC0, Stefan van der Walt).
