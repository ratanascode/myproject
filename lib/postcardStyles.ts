// Postcard backgrounds. Fabric tiles are cut from your room photos (public/fabrics) and repeat seamlessly.
export interface CardBg { id: string; name: string; css: string; size?: string; dark: boolean; panel: boolean; thumb: string }

const svg = (s: string) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
const LINEN = svg(`<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8'><rect width='8' height='8' fill='#f4f1eb'/><path d='M0 1.5h8M0 5.5h8' stroke='#d9d2c5' stroke-width='.7' opacity='.7'/><path d='M1.5 0v8M5.5 0v8' stroke='#e6e0d5' stroke-width='.6' opacity='.8'/><path d='M0 3.5h8' stroke='#fff' stroke-width='.5' opacity='.6'/></svg>`);
const TWILL = svg(`<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><rect width='10' height='10' fill='#efede8'/><path d='M-2 2l4-4M0 10L10 0M8 12l4-4' stroke='#d8d4cb' stroke-width='1.6'/><path d='M-2 7l4-4M5 12l7-7' stroke='#e4e0d8' stroke-width='.8'/></svg>`);
const PIN = svg(`<svg xmlns='http://www.w3.org/2000/svg' width='6' height='6'><rect width='6' height='6' fill='#fbfaf8'/><circle cx='1' cy='1' r='.45' fill='#d8d4cc'/><circle cx='4' cy='4' r='.45' fill='#e3dfd8'/></svg>`);

export const CARD_BGS: CardBg[] = [
  { id: 'plain', name: 'Plain white', css: '#ffffff', dark: false, panel: false, thumb: '#ffffff' },
  { id: 'linen', name: 'Linen', css: LINEN, size: '2.2mm', dark: false, panel: false, thumb: LINEN },
  { id: 'twill', name: 'Twill weave', css: TWILL, size: '3mm', dark: false, panel: false, thumb: TWILL },
  { id: 'dots', name: 'Fine dots', css: PIN, size: '2mm', dark: false, panel: false, thumb: PIN },
  { id: 'rug-weave', name: 'Woven rug', css: 'url(/fabrics/rug-weave.webp)', size: '28mm', dark: false, panel: true, thumb: 'url(/fabrics/rug-weave-thumb.webp)' },
  { id: 'curtain', name: 'Curtain', css: 'url(/fabrics/curtain.webp)', size: '30mm', dark: false, panel: true, thumb: 'url(/fabrics/curtain-thumb.webp)' },
  { id: 'boucle-taupe', name: 'Taupe bouclé', css: 'url(/fabrics/boucle-taupe.webp)', size: '40mm', dark: true, panel: true, thumb: 'url(/fabrics/boucle-taupe-thumb.webp)' },
  { id: 'boucle-olive', name: 'Olive bouclé', css: 'url(/fabrics/boucle-olive.webp)', size: '34mm', dark: true, panel: true, thumb: 'url(/fabrics/boucle-olive-thumb.webp)' },
  { id: 'boucle-charcoal', name: 'Charcoal bouclé', css: 'url(/fabrics/boucle-charcoal.webp)', size: '44mm', dark: true, panel: true, thumb: 'url(/fabrics/boucle-charcoal-thumb.webp)' },
  { id: 'room', name: 'Room photo', css: 'url(/backgrounds/room-boucle-sofa-sm.webp)', size: 'cover', dark: false, panel: true, thumb: 'url(/backgrounds/room-boucle-sofa-thumb.webp)' },
];
export const cardBg = (id?: string) => CARD_BGS.find((b) => b.id === id) || CARD_BGS[0];
