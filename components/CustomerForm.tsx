'use client';
import { toast } from '@/components/Toast';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { loadResolver, type Resolver } from '@/lib/customers';
import { useApp } from '@/lib/store';
import { db } from '@/lib/db';
import type { Customer, Profile } from '@/lib/types';
import { Btn, Field, Input, Modal, Select, Textarea } from './ui';
import { LogoUpload } from './LogoUpload';
import { GooglePlace } from './GooglePlace';
import dynamic from 'next/dynamic';
const PinPicker = dynamic(() => import('./PinPicker').then((m) => m.PinPicker), { ssr: false, loading: () => <div className="h-[260px] rounded-lg bg-panel animate-pulse" /> });
import { isGoogleMapLink, pinFromText } from '@/lib/mapLink';

export function CustomerForm({ open, onClose, initial, profiles, groups, onSaved }: {
  open: boolean; onClose: () => void; initial?: Partial<Customer>; profiles: Profile[]; groups: string[]; onSaved: (c: Customer) => void;
}) {
  const { t, me, audit } = useApp();
  const [c, setC] = useState<Partial<Customer>>(initial || { assigned_to: me?.id, tags: [] });
  const [mapLink, setMapLink] = useState('');
  const [mapNote, setMapNote] = useState<{ text: string; tone: 'ok' | 'warn' | 'bad' | 'muted' } | null>(null);
  const mapTry = useRef(0);
  const [adjust, setAdjust] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Customer, v: any) => setC((x) => ({ ...x, [k]: v }));
  // a new customer whose name already exists (or was merged into another customer) is flagged, not added twice
  const [R, setR] = useState<Resolver | null>(null);
  const [anyway, setAnyway] = useState(false);
  useEffect(() => { if (open && !c.id) loadResolver().then(setR).catch(() => {}); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const match = !c.id && R && c.name?.trim() ? R.find(c.name) : null;
  useEffect(() => { setAnyway(false); }, [match?.id]);

  /** A pasted Google Maps link (short share links too) or typed coordinates → the shop's pin. */
  async function parseMap(s: string) {
    setMapLink(s);
    const n = ++mapTry.current;
    const put = (lat: number, lng: number, how: string) => {
      setC((x) => ({ ...x, lat, lng }));
      setAdjust(how === 'address' || how === 'map centre');
      setMapNote(how === 'map centre' ? { text: 'Read from where the map was centred, which can be a little off. Check the pin below; for the exact spot, open the shop itself in Google Maps and share that.', tone: 'warn' }
        : how === 'address' ? { text: 'Found from the address only, so it may be the street or area. Check the pin below.', tone: 'warn' }
        : { text: 'Location read from the link. Check the pin below.', tone: 'ok' });
    };
    if (!s.trim()) { setMapNote(null); return; }
    const p = pinFromText(s);
    if (p) { put(p.lat, p.lng, p.how); return; }
    if (!isGoogleMapLink(s)) { setMapNote({ text: 'Paste a Google Maps link (in Google Maps: Share → Copy link) or coordinates such as 11.5563, 104.9301.', tone: 'warn' }); return; }
    setMapNote({ text: 'Reading the Google Maps link…', tone: 'muted' });
    try {
      const r = await fetch('/api/maplink?u=' + encodeURIComponent(s.trim()));
      const j = await r.json();
      if (n !== mapTry.current) return;
      if (j.lat && j.lng) { put(j.lat, j.lng, j.how); return; }
      // the link only names a place: look its address up instead (less exact)
      if (j.query) {
        // the shop's name and address first, then the address alone (after the first comma)
        const tries = [j.query, String(j.query).split(',').slice(1).join(',').trim()].filter((x, i, all) => x && all.indexOf(x) === i);
        for (const q of tries) {
          const g = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } }).then((x) => x.json()).catch(() => []);
          if (n !== mapTry.current) return;
          if (g[0]) { put(+(+g[0].lat).toFixed(6), +(+g[0].lon).toFixed(6), 'address'); return; }
        }
      }
      setMapNote({ text: (j.error || 'No location found in that link.') + ' You can also tap 📍 GPS at the shop.', tone: 'bad' });
    } catch { if (n === mapTry.current) setMapNote({ text: 'Could not read the link. Check the internet connection and try again.', tone: 'bad' }); }
  }
  function useGps() {
    if (!navigator.geolocation) { setMapNote({ text: 'This device cannot share its location.', tone: 'bad' }); return; }
    setMapNote({ text: 'Finding where you are…', tone: 'muted' });
    navigator.geolocation.getCurrentPosition(
      (p) => { setC((x) => ({ ...x, lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) })); setMapNote({ text: `Your current location (accurate to about ${Math.round(p.coords.accuracy)} m). Check the pin below.`, tone: 'ok' }); },
      () => setMapNote({ text: 'Location is blocked. Allow location for this site in the browser settings, or paste a Google Maps link.', tone: 'bad' }),
      { enableHighAccuracy: true, timeout: 15000 });
  }

  async function save() {
    if (!c.name?.trim()) { toast('Enter a name for the customer.', 'bad'); return; }
    if (match && !anyway) { toast(`“${match.name}” is already in Customers. Open it, or choose “Add anyway”.`, 'bad'); return; }
    setBusy(true);
    try {
      const row = { ...c, credit_limit: c.credit_limit ? +c.credit_limit : 0, lat: c.lat ? +c.lat : null, lng: c.lng ? +c.lng : null };
      let saved: Customer;
      if (c.id) { saved = (await db.update<Customer>('customers', c.id, row))!; await audit('edit', 'customer', c.id, c.name); }
      else { [saved] = await db.insert<Customer>('customers', row); await audit('create', 'customer', saved.id, c.name); }
      onSaved(saved); onClose();
    } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} wide title={c.id ? `${t('edit')} · ${c.name}` : `${t('new')} ${t('customer')}`}
      footer={<><Btn onClick={onClose}>{t('cancel')}</Btn><Btn variant="primary" onClick={save} disabled={busy}>{t('save')}</Btn></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Field label={t('name') + ' *'}><Input value={c.name || ''} onChange={(e) => set('name', e.target.value)} aria-invalid={!!match && !anyway} /></Field>
          {match && <p className="text-xs mt-1 text-warn">{R?.how(c.name || '') === 'merged' ? <>This name was merged into “{match.name}”.</> : <>“{match.name}” is already in Customers.</>}{' '}
            <Link className="underline" href={`/customers/${match.id}`} onClick={onClose}>Open it</Link>{!anyway && <> · <button type="button" className="underline" onClick={() => setAnyway(true)}>Add anyway</button></>}</p>}
        </div>
        <Field label={t('company')}><Input value={c.company || ''} onChange={(e) => set('company', e.target.value)} /></Field>
        <Field label={t('contact_person')}><Input value={c.contact_person || ''} placeholder="Who you deal with, e.g. Mr. Dara" onChange={(e) => set('contact_person', e.target.value)} /></Field>
        <Field label={t('phone')}><Input value={c.phone || ''} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label={t('telegram')}><Input value={c.telegram || ''} placeholder="@username or phone" onChange={(e) => set('telegram', e.target.value)} /></Field>
        <Field label={t('email')}><Input type="email" value={c.email || ''} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label={t('group')}>
          <Input list="groups" value={c.group_name || ''} onChange={(e) => set('group_name', e.target.value)} />
          <datalist id="groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
        </Field>
        <Field label={t('address')} className="sm:col-span-2"><Textarea rows={2} value={c.address || ''} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label="Location (paste Google Maps link or “lat, lng”)" className="sm:col-span-2">
          <div className="flex gap-2">
            <Input value={mapLink} onChange={(e) => parseMap(e.target.value)} placeholder="https://maps.app.goo.gl/… or 11.5563, 104.9301" inputMode="url" />
            <Btn type="button" onClick={useGps}>📍 GPS</Btn>
          </div>
          {mapNote && <span className={mapNote.tone === 'ok' ? 'text-xs text-ok' : mapNote.tone === 'warn' ? 'text-xs text-warn' : mapNote.tone === 'bad' ? 'text-xs text-bad' : 'text-xs text-muted'}>{mapNote.text}</span>}
          <span className="text-xs text-muted">Pin: {c.lat && c.lng ? `${c.lat}, ${c.lng}` : 'not set'}{c.lat && c.lng ? <> · <button type="button" className="underline" onClick={() => { setC((x) => ({ ...x, lat: null, lng: null })); setMapLink(''); setMapNote(null); }}>Remove pin</button></> : null}</span>
          {c.lat && c.lng ? (adjust
            ? <div className="mt-1 space-y-1"><PinPicker lat={c.lat} lng={c.lng} onChange={(lat, lng) => { setC((x) => ({ ...x, lat, lng })); setMapNote({ text: 'Pin moved. Save to keep it.', tone: 'ok' }); }} />
                <span className="text-xs text-muted">Drag the red pin onto the shop, or tap the map where it is. <button type="button" className="underline" onClick={() => setAdjust(false)}>Done</button></span></div>
            : <div className="mt-1 space-y-1"><GooglePlace lat={c.lat} lng={c.lng} name={c.name} height={180} buttons={false} />
                <button type="button" className="text-xs underline text-muted" onClick={() => setAdjust(true)}>Pin not on the shop? Adjust the pin</button></div>) : null}
          {!(c.lat && c.lng) && <span className="text-xs text-muted">Tip: in Google Maps, open the shop (or touch and hold on it to drop a pin), tap <b>Share → Copy link</b>, and paste it here.</span>}
        </Field>
        <Field label={t('sales_person')}>
          <Select value={c.assigned_to || ''} onChange={(e) => set('assigned_to', e.target.value || null)} disabled={me?.role !== 'admin'}>
            <option value="">—</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label={t('payment_terms')}>
          <Input list="terms" value={c.payment_terms || ''} onChange={(e) => set('payment_terms', e.target.value)} />
          <datalist id="terms"><option value="Cash on delivery" /><option value="Net 7" /><option value="Net 15" /><option value="Net 30" /></datalist>
        </Field>
        <Field label={t('credit_limit') + ' (USD)'}><Input type="number" value={c.credit_limit ?? ''} onChange={(e) => set('credit_limit', e.target.value)} /></Field>
        <Field label={t('tags') + ' (comma separated)'}><Input value={(c.tags || []).join(', ')} onChange={(e) => set('tags', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} /></Field>
        <Field label="Customer logo (optional, for postcards)" className="sm:col-span-2"><LogoUpload size="sm" value={c.logo} onChange={(v) => set('logo', v)} /></Field>
        <Field label={t('notes')} className="sm:col-span-2"><Textarea rows={3} value={c.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
