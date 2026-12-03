'use client';
// Extract table-like rows from text PDFs (pdf.js) or scanned PDFs (OCR via tesseract.js).

interface Item { str: string; x: number; y: number; w: number; h: number }
export interface PdfRow { page: number; cells: string[]; heading: boolean }

export async function extractPdfRows(
  file: File,
  opts: { ocr: 'auto' | 'always' | 'never'; ocrLang: string },
  progress: (msg: string) => void,
): Promise<{ rows: PdfRow[]; ncols: number; usedOcr: boolean }> {
  const pdfjs: any = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: Item[][] = [];
  let usedOcr = false;
  let ocrWorker: any = null;
  for (let p = 1; p <= doc.numPages; p++) {
    progress(`Reading page ${p} / ${doc.numPages}…`);
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let items: Item[] = tc.items
      .filter((it: any) => it.str && it.str.trim())
      .map((it: any) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || 10 }));
    const textLen = items.reduce((a, b) => a + b.str.trim().length, 0);
    if (opts.ocr === 'always' || (opts.ocr === 'auto' && textLen < 20)) {
      usedOcr = true;
      progress(`OCR page ${p} / ${doc.numPages} (scanned)…`);
      const scale = 2.5;
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width; canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
      if (!ocrWorker) { const T: any = await import('tesseract.js'); ocrWorker = await T.createWorker(opts.ocrLang || 'eng'); }
      const { data } = await ocrWorker.recognize(canvas);
      items = (data.words || []).filter((w: any) => w.text.trim() && w.confidence > 30).map((w: any) => ({
        str: w.text, x: w.bbox.x0 / scale, y: (vp.height - w.bbox.y1) / scale, w: (w.bbox.x1 - w.bbox.x0) / scale, h: (w.bbox.y1 - w.bbox.y0) / scale,
      }));
    }
    pages.push(items);
  }
  if (ocrWorker) await ocrWorker.terminate();

  // 1) lines → cells (merge text pieces that sit close together)
  const lines: { page: number; cells: { x: number; s: string }[] }[] = [];
  pages.forEach((items, pi) => {
    const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
    const groups: Item[][] = [];
    for (const it of sorted) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g[0].y - it.y) < Math.max(3, Math.min(g[0].h, it.h) * 0.5)) g.push(it); else groups.push([it]);
    }
    for (const g of groups) {
      g.sort((a, b) => a.x - b.x);
      const cells: { x: number; s: string; end: number }[] = [];
      for (const it of g) {
        const last = cells[cells.length - 1];
        const gap = last ? it.x - last.end : 999;
        if (last && gap < Math.max(2.5, it.h * 0.6)) { last.s += (gap > it.h * 0.15 ? ' ' : '') + it.str; last.end = it.x + it.w; }
        else cells.push({ x: it.x, s: it.str, end: it.x + it.w });
      }
      const clean = cells.map((c) => ({ x: c.x, s: c.s.replace(/\s+/g, ' ').trim() })).filter((c) => c.s);
      if (clean.length) lines.push({ page: pi + 1, cells: clean });
    }
  });

  // 2) find column anchors from multi-cell lines
  const multi = lines.filter((l) => l.cells.length >= 3);
  const xs = multi.flatMap((l) => l.cells.map((c) => c.x)).sort((a, b) => a - b);
  const clusters: { x: number; n: number }[] = [];
  for (const x of xs) {
    const c = clusters[clusters.length - 1];
    if (c && x - c.x / c.n < 14) { c.x += x; c.n++; } else clusters.push({ x, n: 1 });
  }
  let anchors = clusters.filter((c) => c.n >= Math.max(2, multi.length * 0.15)).map((c) => c.x / c.n);
  if (!anchors.length) anchors = clusters.map((c) => c.x / c.n).slice(0, 8);
  const ncols = Math.max(1, anchors.length);

  const rows: PdfRow[] = lines.map((l) => {
    if (l.cells.length === 1) return { page: l.page, cells: [l.cells[0].s, ...Array(ncols - 1).fill('')], heading: true };
    const out = Array(ncols).fill('');
    for (const c of l.cells) {
      let idx = 0;
      for (let i = 0; i < anchors.length; i++) if (anchors[i] <= c.x + 10) idx = i;
      out[idx] = out[idx] ? out[idx] + ' ' + c.s : c.s;
    }
    return { page: l.page, cells: out, heading: false };
  });
  return { rows, ncols, usedOcr };
}

export const parsePrice = (s: string) => {
  const m = String(s || '').replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
};
