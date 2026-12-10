# Lita Photo Editor

A mobile-first photo editor that runs in the browser. React + Vite + TypeScript + Tailwind, with a WebGL image pipeline and Konva for movable layers.

## Run it

```bash
cd lita-photo-editor
npm install
cp .env.example .env.local   # then add FAL_KEY, or set AI_MOCK=1 (see "AI tools")
npm run dev        # http://localhost:5173 (also serves /api/ai)
npm run build      # type-check (app + server) + production build into dist/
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
| AI tools panel, previews and apply logic | `src/ai/AiPanel.tsx`, `src/ai/store.ts` |
| Background removal (Web Worker) and new backgrounds | `src/ai/cutout.worker.ts`, `src/ai/cutout.ts` |
| Color match (Lab color transfer) | `src/ai/colorMatch.ts` |
| Online job client (upload progress, queue polling, cancel) | `src/ai/client.ts` |
| Brush masks, seamless blending of AI results | `src/ai/compose.ts` |
| Server function for the online AI tools (keeps the API key) | `api/ai.ts` |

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

## AI tools

| Tool | Runs | How |
|---|---|---|
| Remove background | On the device | IMG.LY background removal (ISNet) in a Web Worker. Replace with nothing, a color, a blur of the original background, or another photo. |
| Color match | On the device | Reinhard color transfer in CIELAB, with a strength slider. |
| Remove object | Online | You paint a mask; `fal-ai/bria/eraser` fills it in. |
| Extend photo | Online | `fal-ai/flux-2-pro/outpaint` grows the edges to 1:1, 4:5, 9:16, 16:9 or zooms out. |
| Art styles | Online | `fal-ai/flux-2-pro/edit` with a prompt per style: anime, oil painting, watercolor, 3D cartoon. |

**How online jobs work.** The browser sends the photo (long side ≤ 2048 px, under Vercel's 4.5 MB body limit) to `POST /api/ai` with only a tool name and its settings. `api/ai.ts` validates the request, picks the model, and submits it to fal.ai's queue with `FAL_KEY`, which never leaves the server. The browser polls `GET /api/ai` for queue position and status (shown as a progress bar with a Cancel button), then downloads the result. Remove object and Extend photo put the result back into your full-resolution photo, so areas you didn't touch keep every pixel.

**Before the first online edit**, Lita asks for consent and names the provider. Online tools are labeled "Online" everywhere they appear.

**Setup.**

- Local: put `FAL_KEY=…` in `.env.local` and run `npm run dev`; a small Vite plugin serves `api/ai.ts` at `/api/ai`. Without a key, set `AI_MOCK=1` to run fake jobs that return the photo unchanged (useful for UI work). With neither, the tools explain that online AI isn't set up.
- Vercel: import the repository, set **Root Directory** to `lita-photo-editor` (framework: Vite), and add `FAL_KEY` as an environment variable. `vercel.json` sends app routes to `index.html` and leaves `/api/*` to the function.
- Change models in the `ENDPOINTS` table at the top of `api/ai.ts`; the browser never names a model.

**Before a public launch.**

- Abuse and cost: the function only accepts requests from its own site (or `ALLOWED_ORIGINS`) and limits each visitor to `AI_RATE_LIMIT` jobs per 10 minutes, but that limit is per server instance. Add Vercel Firewall rate limiting (or a shared store such as Upstash) and set a spending limit in your fal.ai account.
- License: `@imgly/background-removal` is licensed under **AGPL-3.0**. Shipping it in a public web app means offering the app's full source under the AGPL, unless you buy IMG.LY's commercial license. To avoid that, swap `src/ai/cutout.ts` for a server-side model (for example `fal-ai/bria/background/remove`) or a permissively licensed on-device model.
- Model downloads: background removal fetches its model (about 45 MB on phones, 90 MB on computers) from IMG.LY's CDN the first time. Set `VITE_BG_REMOVAL_ASSETS` to host the files yourself.

## Shortcuts

Ctrl/⌘+Z undo · Ctrl/⌘+Shift+Z or Ctrl/⌘+Y redo · Delete removes the selected text or sticker · Esc deselects.

## Sample photos

`public/samples/` holds three copyright-free photos taken from scikit-image's sample data: the astronaut portrait (NASA, public domain), coffee (CC0, Rachel Michetti) and Chelsea the cat (CC0, Stefan van der Walt). `portrait-retouched.jpg` and `coffee-cutout.jpg` are real exports from the editor, used on the landing page.
