// Brand colour → CSS variables used by buttons, the active menu item and highlights.
const hexToRgb = (h: string) => { const m = h.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); return m ? m.slice(1).map((x) => parseInt(x, 16)) : null; };
const lum = ([r, g, b]: number[]) => { const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => Math.round(x + (b[i] - x) * t));

export const BRAND_PRESETS = [
  { name: 'Black (default)', hex: '' },
  { name: 'Forest', hex: '#2f4a3a' }, { name: 'Olive', hex: '#5a5a2e' }, { name: 'Terracotta', hex: '#a8492f' },
  { name: 'Burgundy', hex: '#7a2438' }, { name: 'Navy', hex: '#24365c' }, { name: 'Teal', hex: '#1f5f63' }, { name: 'Taupe', hex: '#7a6a5a' },
];

export function applyBrand(hex: string | undefined | null, dark: boolean) {
  const root = document.documentElement.style;
  const rgb = hex ? hexToRgb(hex) : null;
  if (!rgb) { root.removeProperty('--brand'); root.removeProperty('--brand-fg'); return; }
  // in dark mode, lift very dark brand colours so buttons stay visible
  const c = dark && lum(rgb) < 0.12 ? mix(rgb, [255, 255, 255], 0.35) : rgb;
  root.setProperty('--brand', c.join(' '));
  root.setProperty('--brand-fg', lum(c) > 0.45 ? '17 17 17' : '255 255 255');
}

/** Use the company logo as the browser-tab icon. */
export function applyFavicon(logo?: string | null) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"][data-brand]');
  if (!logo) { link?.remove(); return; }
  if (!link) { link = document.createElement('link'); link.rel = 'icon'; link.setAttribute('data-brand', '1'); document.head.appendChild(link); }
  link.href = logo;
}
