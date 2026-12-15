'use client';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

/** A red Google-style pin, drawn in SVG (no image files needed). */
const PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="42" viewBox="0 0 30 42"><path d="M15 41C15 41 28 25.6 28 14.5A13 13 0 0 0 2 14.5C2 25.6 15 41 15 41Z" fill="#EA4335" stroke="#B31412" stroke-width="1.5"/><circle cx="15" cy="14.5" r="5" fill="#7B0D0B"/></svg>`;

/**
 * A street map with a pin you can drag (or tap the map to move it there), for putting a customer's
 * location exactly on their shop.
 */
export function PinPicker({ lat, lng, onChange, height = 260 }: { lat: number; lng: number; onChange: (lat: number, lng: number) => void; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null), marker = useRef<any>(null);
  const cb = useRef(onChange); cb.current = onChange;
  useEffect(() => {
    let alive = true;
    (async () => {
      const L = (await import('leaflet')).default;
      if (!alive || !box.current || map.current) return;
      map.current = L.map(box.current, { zoomControl: true }).setView([lat, lng], 18);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap', className: 'map-tiles' }).addTo(map.current);
      const icon = L.divIcon({ html: PIN_SVG, className: '', iconSize: [30, 42], iconAnchor: [15, 41] });
      marker.current = L.marker([lat, lng], { draggable: true, icon, autoPan: true }).addTo(map.current);
      const put = (p: { lat: number; lng: number }) => cb.current(+p.lat.toFixed(6), +p.lng.toFixed(6));
      marker.current.on('dragend', () => put(marker.current.getLatLng()));
      map.current.on('click', (e: any) => { marker.current.setLatLng(e.latlng); put(e.latlng); });
    })();
    return () => { alive = false; map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // a new pin from outside (pasted link, GPS): move there
  useEffect(() => { if (marker.current && map.current) { const cur = marker.current.getLatLng(); if (Math.abs(cur.lat - lat) > 1e-7 || Math.abs(cur.lng - lng) > 1e-7) { marker.current.setLatLng([lat, lng]); map.current.setView([lat, lng], Math.max(map.current.getZoom(), 17)); } } }, [lat, lng]);
  return <div ref={box} className="rounded-lg border border-line overflow-hidden z-0" style={{ height }} role="application" aria-label="Drag the pin onto the shop" />;
}
