'use client';
import 'leaflet/dist/leaflet.css';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Badge, Crumbs, Denied, MultiSelect, PageHeader, Select } from '@/components/ui';
import { daysBetween, today } from '@/lib/utils';

const PEOPLE_COLORS = ['#111111', '#2563eb', '#9333ea', '#0e7490', '#b45309', '#be185d', '#4d7c0f', '#475569'];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export default function CustomerMap() {
  const { t, can, money, settings, me } = useApp();
  const { customers, sales, profiles } = useData(['customers', 'sales', 'profiles']);
  const [mode, setMode] = useState<'person' | 'status'>('status');
  const [groups, setGroups] = useState<string[]>([]);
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
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
          maxZoom: 19, subdomains: 'abcd', attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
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
          .bindPopup(`<div style="font:13px Inter,sans-serif;min-width:170px"><b>${esc(c.name)}</b><br><span style="color:#666">${esc([c.group_name, profiles.find((p) => p.id === c.assigned_to)?.name].filter(Boolean).join(' · '))}</span><br>${y} sales: <b>${money(st?.ytd || 0)}</b><br>Last order: ${st?.last || '—'}${inactive ? ' <span style="color:#d97706">(inactive)</span>' : ''}<br><a href="/customers/${c.id}" style="text-decoration:underline">Open customer ›</a></div>`)
          .addTo(layer.current);
      });
      if (pinned.length) map.current.fitBounds(L.latLngBounds(pinned.map((c) => [c.lat as number, c.lng as number])), { padding: [40, 40], maxZoom: 13 });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned.map((c) => c.id + c.lat + c.lng).join(), mode, stats]);
  useEffect(() => () => { map.current?.remove(); map.current = null; }, []);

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
        <span className="text-muted">Bigger circle = more sales this year. Tap a pin for details.</span>
      </div>
      <div ref={box} className="surface overflow-hidden h-[calc(100vh-260px)] min-h-[380px] z-0" role="application" aria-label="Map of customers" />
      {missing > 0 && (
        <p className="text-sm text-muted mt-3">
          <Badge tone="warn">{missing}</Badge> customers have no location yet. Open a customer, click <b>Edit</b> and paste their Google Maps link (or tap 📍 GPS while you are at their shop).{' '}
          <Link className="underline" href="/customers">Go to customers</Link>
        </p>
      )}
    </div>
  );
}
