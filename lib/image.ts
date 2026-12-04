'use client';
/** Read an image file, shrink it (keeping transparency) and return a small data URL that can be stored in the database. */
export async function imageToDataUrl(file: File, maxSide = 480): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error('Please choose an image file (PNG, JPG, SVG or WebP).');
  if (file.size > 8 * 1024 * 1024) throw new Error('That image is larger than 8 MB. Please choose a smaller one.');
  const src = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(file); });
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not open that image.')); i.src = src; });
  const w = img.naturalWidth || maxSide, h = img.naturalHeight || maxSide;
  const s = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  // WebP keeps transparency and is small; browsers that can't make WebP fall back to PNG
  const webp = c.toDataURL('image/webp', 0.9);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
}
