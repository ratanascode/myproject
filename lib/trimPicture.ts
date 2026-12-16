'use client';
import { useEffect, useState } from 'react';

export type Trimmed = { src: string; ratio: number };

/**
 * Cuts away the empty border around a picture (white, or see-through), keeping a thin margin.
 * Logos are often a small mark in the middle of a big white square; trimmed, they can be shown much larger.
 * Null when the picture can't be read; then the original is used.
 */
export async function trimPicture(src: string): Promise<Trimmed | null> {
  const im = new Image();
  im.src = src;
  try { await im.decode(); } catch { if (!(im.complete && im.naturalWidth)) await new Promise((ok) => { im.onload = im.onerror = ok; }); }
  const W = im.naturalWidth || 600, H = im.naturalHeight || 600;
  const k = Math.min(1, 1600 / Math.max(W, H));
  const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  let d: Uint8ClampedArray;
  try { ctx.drawImage(im, 0, 0, w, h); d = ctx.getImageData(0, 0, w, h).data; } catch { return null; }
  // the background is the colour of the top-left corner (or see-through)
  const br = d[0], bgc = d[1], bb = d[2], clear = d[3] < 16;
  const ink = (i: number) => d[i + 3] >= 16 && (clear || Math.max(Math.abs(d[i] - br), Math.abs(d[i + 1] - bgc), Math.abs(d[i + 2] - bb)) > 24);
  // rows and columns with at least two marked dots (ignores a stray speck)
  const rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink((y * w + x) * 4)) { rows[y]++; cols[x]++; }
  const first = (a: Uint32Array) => a.findIndex((n) => n >= 2);
  const last = (a: Uint32Array) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] >= 2) return i; return -1; };
  const x0 = first(cols), x1 = last(cols), y0 = first(rows), y1 = last(rows);
  if (x0 < 0 || y0 < 0 || x1 <= x0 || y1 <= y0) return null;
  // a white background becomes see-through, so the logo sits on any card background without a white box
  if (!clear && br >= 235 && bgc >= 235 && bb >= 235) {
    const img = ctx.getImageData(0, 0, w, h);
    clearWhite(img.data, w, h, (i) => !ink(i));
    ctx.putImageData(img, 0, 0);
  }
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02);
  const sx = Math.max(0, x0 - pad), sy = Math.max(0, y0 - pad);
  const cw = Math.min(w, x1 + 1 + pad) - sx, ch = Math.min(h, y1 + 1 + pad) - sy;
  const out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  out.getContext('2d')!.drawImage(c, sx, sy, cw, ch, 0, 0, cw, ch);
  return { src: out.toDataURL('image/png'), ratio: cw / ch };
}

/**
 * Makes the white around a logo see-through: only white that touches the edge (white letters or a white
 * middle inside the logo stay), and the soft edge next to it is un-mixed from white so no pale rim is left.
 */
function clearWhite(d: Uint8ClampedArray, w: number, h: number, isBg: (i: number) => boolean) {
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (p: number) => { if (!bg[p] && isBg(p * 4)) { bg[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop()!, x = p % w, y = (p - x) / w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  // the two rings of dots next to the cleared white: un-mix them from white
  const ring = new Uint8Array(w * h);
  for (let pass = 1; pass <= 2; pass++) {
    for (let p = 0; p < w * h; p++) {
      if (bg[p] || ring[p]) continue;
      const x = p % w, y = (p - x) / w;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (pass === 1 ? bg[q] : ring[q] === 1) { near = true; break; }
      }
      if (near) ring[p] = pass;
    }
  }
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    if (bg[p]) { d[i + 3] = 0; continue; }
    if (!ring[p]) continue;
    const a = Math.max(255 - d[i], 255 - d[i + 1], 255 - d[i + 2]) / 255;
    if (a <= 0.004) { d[i + 3] = 0; continue; }
    for (let k = 0; k < 3; k++) d[i + k] = Math.round((d[i + k] - (1 - a) * 255) / a);
    d[i + 3] = Math.round(d[i + 3] * a);
  }
}

/** The picture with its empty border cut away, once ready (until then, or if it can't be trimmed: null). */
export function useTrimmedPicture(src?: string | null): Trimmed | null {
  const [t, setT] = useState<{ for: string; v: Trimmed | null } | null>(null);
  useEffect(() => {
    if (!src) return;
    let live = true;
    trimPicture(src).then((v) => { if (live) setT({ for: src, v }); }).catch(() => { if (live) setT({ for: src, v: null }); });
    return () => { live = false; };
  }, [src]);
  return src && t?.for === src ? t.v : null;
}
