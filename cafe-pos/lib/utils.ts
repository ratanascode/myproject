export const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar date YYYY-MM-DD. */
export const dayOf = (d: Date | string) => { const x = typeof d === 'string' ? new Date(d) : d; return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
export const today = () => dayOf(new Date());
export const monthOf = (d: string) => d.slice(0, 7);
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return dayOf(x); };
export const fmtDate = (d: string) => { const [y, m, dd] = d.slice(0, 10).split('-'); return `${dd}/${m}/${y}`; };
export const fmtTime = (iso?: string | null) => { if (!iso) return '—'; const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const usd = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const khr = (n: number) => Math.round(n || 0).toLocaleString('en-US') + '៛';
/** Riel notes start at 100, so change in riel is rounded to the nearest 100. */
export const roundRiel = (n: number) => Math.round(n / 100) * 100;
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + (f(x) || 0), 0);
export const cls = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export const minutesOf = (hhmm?: string) => { if (!hhmm) return null; const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };

/** Resize a picked photo so it stays small enough to store. */
export function readPhoto(file: File, max = 480): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onerror = rej;
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = rej;
      img.src = r.result as string;
    };
    r.readAsDataURL(file);
  });
}
