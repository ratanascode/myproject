import sharp from 'sharp';

/** The logo, centred on a plain square (dark square for a light logo), as a PNG. */
export async function render(dataUrl: string, size: number, pad: number) {
  const src = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  // cut away empty borders around the logo, so it fills the icon nicely
  let logo = sharp(src, { density: 300 }).ensureAlpha();
  try { const t = await logo.clone().trim({ threshold: 12 }).png().toBuffer(); logo = sharp(t); } catch {}
  // wide logos (name in letters) may use more of the width; Android's round crop needs the full margin
  const m0 = await logo.clone().metadata();
  const wide = (m0.width || 1) / (m0.height || 1) >= 2;
  const inner = Math.max(8, Math.round(size * (1 - (wide && pad < 0.2 ? pad * 0.6 : pad) * 2)));
  const fitted = await logo.resize(inner, inner, { fit: 'inside', withoutEnlargement: false }).png().toBuffer();
  // a light logo (e.g. white letters) goes on a dark square, everything else on white
  const bg = (await isLight(fitted)) ? { r: 35, g: 33, b: 58, alpha: 1 } : { r: 255, g: 255, b: 255, alpha: 1 };
  const meta = await sharp(fitted).metadata();
  return sharp({ create: { width: size, height: size, channels: 4, background: bg } })
    .composite([{ input: fitted, left: Math.round((size - (meta.width || inner)) / 2), top: Math.round((size - (meta.height || inner)) / 2) }])
    .flatten({ background: bg })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export async function isLight(png: Buffer) {
  const { data, info } = await sharp(png).resize(48, 48, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let sum = 0, n = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 3] < 128) continue;
    sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255; n++;
  }
  return n > 0 && sum / n > 0.82 && n < (info.width * info.height) * 0.97; // mostly light, and not a solid light photo
}
