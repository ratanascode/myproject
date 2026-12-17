'use client';
// Renders DOM nodes (A4 quotations, A6 postcards, slides, stock cards) to PNG / PDF in the browser.
// Fonts are self-hosted, so Khmer text is embedded correctly.

/** Leave out editing marks (selected cell, grid lines, resize handles): anything marked no-print. */
const skipNoPrint = (n: HTMLElement) => !(n.classList && n.classList.contains('no-print'));

/** Safari and every iPhone / iPad browser (they all use Safari's engine). */
const isWebKit = () => typeof navigator !== 'undefined' && /AppleWebKit/i.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|Android/i.test(navigator.userAgent);
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

type Pic = { el: HTMLImageElement; im: HTMLImageElement; url: string };

/** Loads a picture ourselves so it can be drawn straight onto the canvas. Null when it can't be read (another site that does not allow it). */
async function loadPic(el: HTMLImageElement): Promise<Pic | null> {
  const src = el.currentSrc || el.src;
  if (!src) return null;
  try {
    const res = await fetch(src, { cache: 'force-cache' });
    if (!res.ok) return null;
    const url = URL.createObjectURL(await res.blob());
    const im = new Image();
    im.src = url;
    if (!(await loaded(im))) { URL.revokeObjectURL(url); return null; }
    return { el, im, url };
  } catch { return null; }
}

/** Waits until a picture can be drawn (Safari's decode() can refuse SVG pictures that load fine). */
async function loaded(im: HTMLImageElement) {
  try { await im.decode(); } catch {
    if (!(im.complete && im.naturalWidth)) await new Promise((ok) => { im.onload = im.onerror = ok; });
  }
  return im.naturalWidth > 0;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws one picture in its box, the way the page shows it: fill / cover / contain, rounded corners, background colour. */
function drawPic(ctx: CanvasRenderingContext2D, p: Pic, x: number, y: number, w: number, h: number, k: number) {
  const cs = getComputedStyle(p.el);
  const rad = cs.borderTopLeftRadius.endsWith('%') ? (parseFloat(cs.borderTopLeftRadius) / 100) * Math.min(w, h) : (parseFloat(cs.borderTopLeftRadius) || 0) * k;
  const sw = p.im.naturalWidth, sh = p.im.naturalHeight, fit = cs.objectFit;
  let sx = 0, sy = 0, sW = sw, sH = sh, dx = x, dy = y, dW = w, dH = h;
  if (fit === 'cover') { const r = Math.max(w / sw, h / sh); sW = w / r; sH = h / r; sx = (sw - sW) / 2; sy = (sh - sH) / 2; }
  else if (fit === 'contain' || fit === 'scale-down' || fit === 'none') {
    const r = fit === 'none' ? k : fit === 'scale-down' ? Math.min(w / sw, h / sh, k) : Math.min(w / sw, h / sh);
    dW = sw * r; dH = sh * r; dx = x + (w - dW) / 2; dy = y + (h - dH) / 2;
  }
  ctx.save();
  roundRect(ctx, x, y, w, h, rad);
  ctx.clip();
  const bg = cs.backgroundColor;
  if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) { ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); }
  ctx.globalAlpha = parseFloat(cs.opacity) || 1;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high'; // sharper when a picture is made smaller to fit
  ctx.drawImage(p.im, sx, sy, sW, sH, dx, dy, dW, dH);
  ctx.restore();
}

/**
 * The node as a canvas. Safari (iPhone, iPad, Mac) leaves pictures out when it draws a page into an image,
 * so the pictures are hidden while the page is copied and then drawn onto the canvas here, in their places.
 */
async function nodeToCanvas(node: HTMLElement, scale: number) {
  const { toSvg } = await import('html-to-image');
  const imgs = Array.from(node.querySelectorAll('img')).filter((i) => !i.closest('.no-print') && i.getBoundingClientRect().width > 0);
  const pics = (await Promise.all(imgs.map(loadPic))).filter(Boolean) as Pic[];
  const box = node.getBoundingClientRect();
  const spots = pics.map((p) => p.el.getBoundingClientRect());
  const was = pics.map((p) => p.el.style.visibility);
  pics.forEach((p) => { p.el.style.visibility = 'hidden'; });
  let svg: string;
  try { svg = await toSvg(node, { backgroundColor: '#ffffff', cacheBust: true, filter: skipNoPrint }); }
  finally { pics.forEach((p, i) => { p.el.style.visibility = was[i]; }); }
  try {
    const page = new Image();
    page.src = svg;
    await loaded(page);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(node.offsetWidth * scale);
    canvas.height = Math.round(node.offsetHeight * scale);
    const ctx = canvas.getContext('2d')!;
    const paint = () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(page, 0, 0, canvas.width, canvas.height); };
    paint();
    if (isWebKit()) { await wait(250); paint(); } // Safari paints background pictures on the second try
    const kx = canvas.width / (box.width || 1), ky = canvas.height / (box.height || 1);
    pics.forEach((p, i) => { const r = spots[i]; drawPic(ctx, p, (r.left - box.left) * kx, (r.top - box.top) * ky, r.width * kx, r.height * ky, kx); });
    return canvas;
  } finally { pics.forEach((p) => URL.revokeObjectURL(p.url)); }
}

export async function nodeToPng(node: HTMLElement, scale = 3) {
  return (await nodeToCanvas(node, scale)).toDataURL('image/png');
}

/** The node as a high-quality JPEG: as sharp to the eye as a PNG, but a fraction of the size for photos (easy to send). */
export async function nodeToJpeg(node: HTMLElement, scale = 2, quality = 0.92) {
  return (await nodeToCanvas(node, scale)).toDataURL('image/jpeg', quality);
}

/**
 * One page per node. Images are compressed so files stay small enough to send on Telegram
 * (photos and slides as JPEG; documents keep sharp PNG text).
 */
export async function nodesToPdf(nodes: HTMLElement[], filename: string, size: { w: number; h: number }, opts: { scale?: number; jpeg?: boolean } = {}) {
  const { jsPDF } = await import('jspdf');
  const orient = size.w > size.h ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ unit: 'mm', format: [size.w, size.h], orientation: orient, compress: true });
  for (let i = 0; i < nodes.length; i++) {
    const canvas = await nodeToCanvas(nodes[i], opts.jpeg ? opts.scale ?? 2 : opts.scale ?? 3);
    const img = canvas.toDataURL(opts.jpeg ? 'image/jpeg' : 'image/png', 0.9);
    if (i > 0) pdf.addPage([size.w, size.h], orient);
    pdf.addImage(img, opts.jpeg ? 'JPEG' : 'PNG', 0, 0, size.w, size.h, undefined, 'FAST');
  }
  pdf.save(filename.replace(/[\/:*?"<>|]+/g, '-'));   // BAF2026/12/000423 → BAF2026-12-000423.pdf
}

export function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
}
