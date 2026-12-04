import { BACKGROUNDS, bgUrl } from './backgrounds';
import { today } from './utils';

/** Slides on the login page: big photo + a short line. */
export interface LoginSlide { id: string; image: string; title: string; text?: string; on?: boolean }
/** Slides at the top of Home. goal and supporters are filled in from your data. */
export type HomeKind = 'goal' | 'supporters' | 'news' | 'collection';
export interface HomeSlide { id: string; kind: HomeKind; image?: string; title?: string; text?: string; link?: string; linkLabel?: string; from?: string; to?: string; on?: boolean }

const CAPTIONS: Record<string, [string, string]> = {
  'room-boucle-sofa': ['Bouclé sofa fabrics', 'Soft textures in charcoal, taupe and olive'],
  'room-sage-sofa': ['Colours for every room', 'Sage, sand and stone for living spaces'],
  'room-olive-bedroom': ['Calm bedrooms', 'Curtains and upholstery made to measure'],
  'room-red-sofa': ['Bold statement pieces', 'Rich reds and deep tones'],
  'room-dining-curtain': ['Curtains made to measure', 'Blackout and sheer, delivered to your door'],
};
export const DEFAULT_LOGIN: LoginSlide[] = BACKGROUNDS.map((b) => ({ id: b.id, image: bgUrl(b.id), title: CAPTIONS[b.id]?.[0] || b.name, text: CAPTIONS[b.id]?.[1], on: true }));
export const DEFAULT_HOME: HomeSlide[] = [
  { id: 'goal', kind: 'goal', on: true },
  { id: 'collection-boucle', kind: 'collection', image: '/fabrics/boucle-taupe.webp', title: 'Our bouclé collection', text: 'Charcoal, taupe and olive. Ask for samples for your customers.', on: true },
  { id: 'supporters', kind: 'supporters', on: true },
];

/** Built-in photos the admin can pick without uploading anything. */
export const LIBRARY = [
  ...BACKGROUNDS.map((b) => ({ src: bgUrl(b.id), thumb: bgUrl(b.id, 'thumb'), name: b.name })),
  ...['boucle-charcoal', 'boucle-taupe', 'boucle-olive', 'curtain', 'rug-weave'].map((f) => ({ src: `/fabrics/${f}.webp`, thumb: `/fabrics/${f}-thumb.webp`, name: f.replace('-', ' ') })),
];

/** Smaller version of a built-in room photo for phones. */
export const smallOf = (src: string) => (/^\/backgrounds\/[\w-]+\.webp$/.test(src) && !/-(sm|thumb)\.webp$/.test(src) ? src.replace('.webp', '-sm.webp') : null);

export const loginSlides = (s: any): LoginSlide[] => {
  const list: LoginSlide[] | undefined = s?.slides?.login;
  return (Array.isArray(list) && list.length ? list : DEFAULT_LOGIN).filter((x) => x.on !== false && x.image);
};
export const homeSlides = (s: any, td = today()): HomeSlide[] => {
  const list: HomeSlide[] | undefined = s?.slides?.home;
  return (Array.isArray(list) ? list : DEFAULT_HOME).filter((x) => x.on !== false && (!x.from || x.from <= td) && (!x.to || x.to >= td));
};
