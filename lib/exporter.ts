'use client';
// Renders DOM nodes (A4 quotations, A6 postcards, slides) to PNG / PDF in the browser.
// Fonts are self-hosted, so Khmer text is embedded correctly.

/** Leave out editing marks (selected cell, grid lines, resize handles): anything marked no-print. */
const skipNoPrint = (n: HTMLElement) => !(n.classList && n.classList.contains('no-print'));

export async function nodeToPng(node: HTMLElement, scale = 3) {
  const { toPng } = await import('html-to-image');
  return toPng(node, { pixelRatio: scale, backgroundColor: '#ffffff', cacheBust: true, filter: skipNoPrint });
}

/**
 * One page per node. Images are compressed so files stay small enough to send on Telegram
 * (photos and slides as JPEG; documents keep sharp PNG text).
 */
export async function nodesToPdf(nodes: HTMLElement[], filename: string, size: { w: number; h: number }, opts: { scale?: number; jpeg?: boolean } = {}) {
  const { jsPDF } = await import('jspdf');
  const { toJpeg } = await import('html-to-image');
  const orient = size.w > size.h ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ unit: 'mm', format: [size.w, size.h], orientation: orient, compress: true });
  for (let i = 0; i < nodes.length; i++) {
    const img = opts.jpeg
      ? await toJpeg(nodes[i], { pixelRatio: opts.scale ?? 2, backgroundColor: '#ffffff', quality: 0.9, cacheBust: true, filter: skipNoPrint })
      : await nodeToPng(nodes[i], opts.scale ?? 3);
    if (i > 0) pdf.addPage([size.w, size.h], orient);
    pdf.addImage(img, opts.jpeg ? 'JPEG' : 'PNG', 0, 0, size.w, size.h, undefined, 'FAST');
  }
  pdf.save(filename.replace(/[\/:*?"<>|]+/g, '-'));   // BAF2026/12/000423 → BAF2026-12-000423.pdf
}

export function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
}
