'use client';
import { googleDirectionsUrl, googleEmbedUrl, googleMapsUrl } from '@/lib/mapLink';
import { cls } from '@/lib/utils';

/** Google's own map of one saved pin, with buttons that open the place or directions in Google Maps (the app, on a phone). */
export function GooglePlace({ lat, lng, name, height = 200, className, buttons = true }: { lat: number; lng: number; name?: string; height?: number; className?: string; buttons?: boolean }) {
  return (
    <div className={cls('space-y-2', className)}>
      <div className="overflow-hidden rounded-lg border border-line bg-panel" style={{ height }}>
        <iframe title={name ? `Map of ${name}` : 'Map'} src={googleEmbedUrl(lat, lng)} className="h-full w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
      </div>
      {buttons && (
        <div className="flex flex-wrap gap-2">
          <a className="btn-fx inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-bg px-3 text-xs font-medium hover:bg-panel" href={googleMapsUrl(lat, lng)} target="_blank" rel="noopener">📍 Open in Google Maps</a>
          <a className="btn-fx inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-bg px-3 text-xs font-medium hover:bg-panel" href={googleDirectionsUrl(lat, lng)} target="_blank" rel="noopener">➜ Directions</a>
        </div>
      )}
    </div>
  );
}
