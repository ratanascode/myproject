'use client';
import { useApp } from '@/lib/store';
import { TINT, bgUrl, photoFor } from '@/lib/backgrounds';

/** Fixed photo + tint + fabric-weave texture behind the app. Not printed. */
export function Backdrop({ salt = 0, strengthOverride }: { salt?: number; strengthOverride?: 'subtle' | 'medium' | 'strong' }) {
  const { appearance, theme, skin } = useApp();
  // Lavender theme: plain soft lavender, like the reference design
  if (skin === 'lavender') return <div aria-hidden="true" className="no-print fixed inset-0 -z-10 pointer-events-none lavender-ground" />;
  const photo = photoFor(appearance, salt);
  const tint = TINT[strengthOverride || appearance.strength][theme === 'dark' ? 'dark' : 'light'];
  return (
    <div aria-hidden="true" className="no-print fixed inset-0 -z-10 pointer-events-none">
      {photo && (
        <div className="backdrop-photo absolute inset-0 bg-cover bg-center"
          style={{ ['--bg-sm' as any]: `url(${bgUrl(photo.id, 'sm')})`, ['--bg-lg' as any]: `url(${bgUrl(photo.id, 'lg')})` }} />
      )}
      <div className="absolute inset-0" style={{ background: `rgb(var(--canvas) / ${photo ? tint : 1})` }} />
      {appearance.texture && <div className="absolute inset-0 weave" />}
    </div>
  );
}
