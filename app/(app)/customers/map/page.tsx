'use client';
import 'leaflet/dist/leaflet.css';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Badge, Btn, Crumbs, Denied, Modal, MultiSelect, PageHeader, Select } from '@/components/ui';
import { db } from '@/lib/db';
import { toast } from '@/components/Toast';
import type { Customer } from '@/lib/types';
import { daysBetween, today } from '@/lib/utils';
import { googleDirectionsUrl, googleMapsUrl } from '@/lib/mapLink';

const PEOPLE_COLORS = ['#111111', '#2563eb', '#9333ea', '#0e7490', '#b45309', '#be185d', '#4d7c0f', '#475569'];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export default function CustomerMap() {
  const { t, can, money, settings, me } = useApp();
  const { customers, sales, profiles } = useData(['customers', 'sales', 'profiles']);
  const [mode, setMode] = useState<'person' | 'status'>('status');
  const [groups, setGroups] = useState<string[]>([]);
  const [geo, setGeo] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const layer = useRef<any>(null);

  const td = today(); const y = td.slice(0, 4);
  const stats = useMemo(() => {
    const m = new Map<string, { ytd: number; last: string }>();
    sales.forEach((s) => { const x = m.get(s.customer_id) || { ytd: 0, last: '' }; if (s.date.startsWith(y)) x.ytd += s.amount; if (s.date > x.last) x.last = s.date; m.set(s.customer_id, x); });
    return m;
  }, [sales, y]);
  const pcolor = useMemo(() => new Map(profiles.map((p, i) => [p.id, PEOPLE_COLORS[i % PEOPLE_COLORS.length]])), [profiles]);
  const shown = customers.filter((c) => (!groups.length || groups.includes(c.group_name || '')));
  const pinned = shown.filter((c) => c.lat && c.lng);
  const inactiveDays = settings.inactive_days || 60;
  const isInactive = (id: string) => { const l = stats.get(id)?.last; return !l || daysBetween(l, td) > inactiveDays; };

  useEffect(() => {
    let alive = true;
    (async () => {
      const L = (await import('leaflet')).default;
      if (!alive || !box.current) return;
      if (!map.current) {
        map.current = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([12.5, 104.9], 7);
        // OpenStreetMap's free street map in full colour (roads, shops, place names); a little dimmer in dark mode
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', className: 'map-tiles',
        }).addTo(map.current);
      }
      layer.current?.remove();
      layer.current = L.layerGroup().addTo(map.current);
      pinned.forEach((c) => {
        const st = stats.get(c.id);
        const inactive = isInactive(c.id);
        const color = mode === 'person' ? pcolor.get(c.assigned_to || '') || '#888' : inactive ? '#d97706' : '#111111';
        const size = 6 + Math.min(10, Math.sqrt((st?.ytd || 0) / 150));
        L.circleMarker([c.lat as number, c.lng as number], { radius: size, color: '#fff', weight: 2, fillColor: color, fillOpacity: 0.9 })
          .bindPopup(`<div style="font:13px Inter,sans-serif;min-width:170px"><b>${esc(c.name)}</b><br><span style="color:#666">${esc([c.group_name, profiles.find((p) => p.id === c.assigned_to)?.name].filter(Boolean).join(' · '))}</span><br>${y} sales: <b>${money(st?.ytd || 0)}</b><br>Last order: ${st?.last || '—'}${inactive ? ' <span style="color:#d97706">(inactive)</span>' : ''}<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px"><a href="/customers/${c.id}" style="text-decoration:underline">Open customer ›</a><a href="${googleMapsUrl(c.lat as number, c.lng as number)}" target="_blank" rel="noopener" style="text-decoration:underline">Google Maps</a><a href="${googleDirectionsUrl(c.lat as number, c.lng as number)}" target="_blank" rel="noopener" style="text-decoration:underline">Directions</a></div></div>`)
          .addTo(layer.current);
      });
      if (pinned.length) map.current.fitBounds(L.latLngBounds(pinned.map((c) => [c.lat as number, c.lng as number])), { padding: [40, 40], maxZoom: 13 });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned.map((c) => c.id + c.lat + c.lng).join(), mode, stats]);
  useEffect(() => () => { map.current?.remove(); map.current = null; }, []);
  /** Centre the map on where you are now (on the phone, while visiting shops). */
  function nearMe() {
    if (!navigator.geolocation) { toast('This device cannot share its location.', 'bad'); return; }
    navigator.geolocation.getCurrentPosition(async (p) => {
      const L = (await import('leaflet')).default; if (!map.current) return;
      const at: [number, number] = [p.coords.latitude, p.coords.longitude];
      map.current.setView(at, 15);
      L.circleMarker(at, { radius: 7, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('You are here').addTo(layer.current || map.current);
    }, () => toast('Location is blocked. Allow location for this site in the browser settings.', 'bad'), { enableHighAccuracy: true, timeout: 15000 });
  }

  if (!can('customers')) return <Denied />;
  const missing = shown.length - pinned.length;
  return (
    <div>
      <Crumbs items={[{ label: t('customers'), href: '/customers' }, { label: t('customer_map') }]} />
      <PageHeader title={t('customer_map')} subtitle={`${pinned.length} of ${shown.length} customers have a location`}
        actions={<>
          <MultiSelect label={t('group')} value={groups} onChange={setGroups} options={Array.from(new Set(customers.map((c) => c.group_name || '').filter(Boolean))).map((g) => ({ value: g, label: g }))} />
          <Select value={mode} onChange={(e) => setMode(e.target.value as any)} aria-label="Colour pins by"><option value="status">Colour: active / inactive</option><option value="person">Colour: sales person</option></Select>
        </>} />
      <div className="flex flex-wrap gap-3 mb-3 text-xs items-center">
        {mode === 'status'
          ? <><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-[#111]" />Ordered in the last {inactiveDays} days</span><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-[#d97706]" />{t('inactive')}</span></>
          : profiles.filter((p) => me?.role === 'admin' || p.id === me?.id).map((p) => <span key={p.id} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: pcolor.get(p.id) }} />{p.name}</span>)}
        <span className="text-muted">Bigger circle = more sales this year. Tap a pin for details, Google Maps and directions.</span>
        <button type="button" className="ml-auto btn-fx h-8 px-3 rounded-lg border border-line bg-bg text-xs font-medium hover:bg-panel" onClick={nearMe}>📍 Near me</button>
      </div>
      <div ref={box} className="surface overflow-hidden h-[calc(100vh-260px)] min-h-[380px] z-0" role="application" aria-label="Map of customers" />
      {missing > 0 && (
        <div className="surface p-4 mt-3 text-sm flex flex-wrap items-center gap-3">
          <Badge tone="warn">{missing}</Badge>
          <span className="flex-1 min-w-[240px]">customers have no location yet. Find them from their saved addresses, or open a customer, click <b>Edit</b> and paste their Google Maps link (or tap 📍 GPS at their shop).</span>
          {can('customers', 'edit') && <Btn variant="primary" onClick={() => setGeo(true)}>Find locations from addresses</Btn>}
          <Link href="/customers"><Btn>Go to customers</Btn></Link>
        </div>
      )}
      {geo && <Geocode list={shown.filter((c) => !(c.lat && c.lng))} onClose={() => setGeo(false)} />}
    </div>
  );
}

interface Hit { c: Customer; q: string; lat?: number; lng?: number; place?: string; status: 'waiting' | 'found' | 'none' | 'error'; use: boolean }

/** Look up customers' saved addresses on OpenStreetMap (one per second, as their free service asks), then save the ones you tick. */
function Geocode({ list, onClose }: { list: Customer[]; onClose: () => void }) {
  const { audit } = useApp();
  const withAddr = list.filter((c) => (c.address || '').trim().length > 3);
  const [hits, setHits] = useState<Hit[]>(() => withAddr.map((c) => ({ c, q: c.address!.trim(), status: 'waiting', use: false })));
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const stop = useRef(false);
  async function run() {
    setRunning(true); stop.current = false;
    for (let i = 0; i < hits.length; i++) {
      if (stop.current) break;
      if (hits[i].status !== 'waiting') continue;
      const q = /cambodia|កម្ពុជា/i.test(hits[i].q) ? hits[i].q : `${hits[i].q}, Cambodia`;
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=kh&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
        const j = await r.json();
        setHits((h) => h.map((x, k) => (k === i ? (j[0] ? { ...x, status: 'found', lat: +j[0].lat, lng: +j[0].lon, place: j[0].display_name, use: true } : { ...x, status: 'none' }) : x)));
      } catch { setHits((h) => h.map((x, k) => (k === i ? { ...x, status: 'error' } : x))); }
      await new Promise((res) => setTimeout(res, 1100));
    }
    setRunning(false);
  }
  async function save() {
    setSaving(true);
    const pick = hits.filter((h) => h.status === 'found' && h.use);
    try {
      for (const h of pick) await db.update('customers', h.c.id, { lat: +h.lat!.toFixed(6), lng: +h.lng!.toFixed(6) });
      await audit('edit', 'customer', undefined, `Locations found for ${pick.length} customers`);
      toast(`Saved locations for ${pick.length} customers`); onClose();
    } catch (e: any) { toast('Could not save: ' + (e.message || e), 'bad'); setSaving(false); }
  }
  const found = hits.filter((h) => h.status === 'found').length;
  const done = hits.filter((h) => h.status !== 'waiting').length;
  return (
    <Modal open wide onClose={() => { stop.current = true; onClose(); }} title="Find locations from addresses"
      footer={<><Btn onClick={() => { stop.current = true; onClose(); }}>Close</Btn>
        {!running && done < hits.length && <Btn onClick={run}>{done ? 'Continue' : 'Start looking up'}</Btn>}
        {running && <Btn onClick={() => { stop.current = true; }}>Pause</Btn>}
        <Btn variant="primary" disabled={!found || running || saving} onClick={save}>Save {hits.filter((h) => h.status === 'found' && h.use).length} locations</Btn></>}>
      <div className="space-y-3 text-sm">
        <p className="text-muted">Looks up each saved address on OpenStreetMap, one per second. Matches are often only the street, district or city, so <b>check each one</b> and untick any that look wrong. For an exact pin, paste the shop’s Google Maps link in the customer’s details instead.</p>
        <p>{withAddr.length} of {list.length} customers without a location have an address. {done > 0 && <>Checked {done}, found {found}.</>}</p>
        {running && <div className="h-1.5 rounded-full bg-panel overflow-hidden"><div className="h-full bg-brand transition-all" style={{ width: `${(done / Math.max(1, hits.length)) * 100}%` }} /></div>}
        <div className="max-h-[50vh] overflow-y-auto divide-y divide-line border border-line rounded-lg">
          {hits.map((h, i) => (
            <label key={h.c.id} className="flex items-start gap-3 px-3 py-2">
              <input type="checkbox" className="mt-1" disabled={h.status !== 'found'} checked={h.use} onChange={(e) => setHits(hits.map((x, k) => (k === i ? { ...x, use: e.target.checked } : x)))} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium truncate">{h.c.name}</span>
                <span className="block text-xs text-muted truncate">Address: {h.q}</span>
                {h.status === 'found' && <span className="block text-xs truncate">→ {h.place}</span>}
                {h.status === 'none' && <span className="block text-xs text-warn">Not found. Add a Google Maps link instead.</span>}
                {h.status === 'error' && <span className="block text-xs text-bad">Could not look this up. Try again later.</span>}
              </span>
            </label>
          ))}
          {!hits.length && <p className="p-4 text-muted">None of these customers has an address saved yet.</p>}
        </div>
      </div>
    </Modal>
  );
}
