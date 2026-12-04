'use client';
import { supabase, uid } from './db';

/** Shrink a photo in the browser (keeps the shape) and return it as a WebP blob. */
async function shrink(file: File, maxW: number, quality: number): Promise<Blob> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, maxW / img.width);
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read this image'))), 'image/webp', quality));
}
const toDataUrl = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); });

/**
 * Upload a photo for slides. With Supabase it goes to the public "media" storage folder (update 009) and
 * returns a web address; otherwise (demo, or before update 009) it is kept inside the settings as a small image.
 */
export async function uploadImage(file: File, folder = 'slides'): Promise<{ url: string; stored: 'cloud' | 'inline' }> {
  if (!/^image\//.test(file.type)) throw new Error('Please choose a photo (JPG, PNG or WebP).');
  if (supabase) {
    try {
      const blob = await shrink(file, 1800, 0.82);
      const path = `${folder}/${uid()}.webp`;
      const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
      if (error) throw error;
      return { url: supabase.storage.from('media').getPublicUrl(path).data.publicUrl, stored: 'cloud' };
    } catch (e) { console.warn('Storage upload failed, keeping the photo inline instead', e); }
  }
  return { url: await toDataUrl(await shrink(file, 1100, 0.72)), stored: 'inline' };
}
