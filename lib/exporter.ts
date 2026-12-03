'use client';
// Renders DOM nodes (A4 quotations, A6 postcards) to PNG / PDF in the browser.
// Fonts are self-hosted, so Khmer text is embedded correctly.

export async function nodeToPng(node: HTMLElement, scale = 3) {
  const { toPng } = await import('html-to-image');
  return toPng(node, { pixelRatio: scale, backgroundColor: '#ffffff', cacheBust: true });
}

export async function nodesToPdf(nodes: HTMLElement[], filename: string, size: { w: number; h: number }) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: [size.w, size.h], orientation: size.w > size.h ? 'landscape' : 'portrait' });
  for (let i = 0; i < nodes.length; i++) {
    const png = await nodeToPng(nodes[i], 3);
    if (i > 0) pdf.addPage([size.w, size.h], size.w > size.h ? 'landscape' : 'portrait');
    pdf.addImage(png, 'PNG', 0, 0, size.w, size.h);
  }
  pdf.save(filename);
}

export function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
}
