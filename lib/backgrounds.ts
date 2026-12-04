// Background photos bundled with the app (public/backgrounds). Each has a large and a phone-sized version.
export const BACKGROUNDS = [
  { id: 'room-boucle-sofa', name: 'Bouclé sofa', tone: 'light' },
  { id: 'room-sage-sofa', name: 'Sage sofa', tone: 'light' },
  { id: 'room-olive-bedroom', name: 'Olive bedroom', tone: 'light' },
  { id: 'room-red-sofa', name: 'Red sofa', tone: 'warm' },
  { id: 'room-dining-curtain', name: 'Dining & curtain', tone: 'light' },
] as const;

export type Strength = 'subtle' | 'medium' | 'strong';
export interface Appearance { photo: string; strength: Strength; texture: boolean }
export const DEFAULT_APPEARANCE: Appearance = { photo: 'auto', strength: 'medium', texture: true };

/** 'auto' picks a different photo each day. */
export function photoFor(a: Appearance, salt = 0) {
  if (a.photo === 'none') return null;
  if (a.photo !== 'auto') return BACKGROUNDS.find((b) => b.id === a.photo) || BACKGROUNDS[0];
  const day = Math.floor(Date.now() / 864e5) + salt;
  return BACKGROUNDS[day % BACKGROUNDS.length];
}
export const bgUrl = (id: string, size: 'lg' | 'sm' | 'thumb' = 'lg') => `/backgrounds/${id}${size === 'lg' ? '' : '-' + size}.webp`;

/** How much of the photo shows through the tint (light / dark mode). */
export const TINT: Record<Strength, { light: number; dark: number }> = {
  subtle: { light: 0.82, dark: 0.86 },
  medium: { light: 0.62, dark: 0.74 },
  strong: { light: 0.38, dark: 0.55 },
};
