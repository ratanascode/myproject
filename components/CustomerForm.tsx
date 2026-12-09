'use client';
import { toast } from '@/components/Toast';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadResolver, type Resolver } from '@/lib/customers';
import { useApp } from '@/lib/store';
import { db } from '@/lib/db';
import type { Customer, Profile } from '@/lib/types';
import { Btn, Field, Input, Modal, Select, Textarea } from './ui';
import { LogoUpload } from './LogoUpload';

export function CustomerForm({ open, onClose, initial, profiles, groups, onSaved }: {
  open: boolean; onClose: () => void; initial?: Partial<Customer>; profiles: Profile[]; groups: string[]; onSaved: (c: Customer) => void;
}) {
  const { t, me, audit } = useApp();
  const [c, setC] = useState<Partial<Customer>>(initial || { assigned_to: me?.id, tags: [] });
  const [mapLink, setMapLink] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Customer, v: any) => setC((x) => ({ ...x, [k]: v }));
  // a new customer whose name already exists (or was merged into another customer) is flagged, not added twice
  const [R, setR] = useState<Resolver | null>(null);
  const [anyway, setAnyway] = useState(false);
  useEffect(() => { if (open && !c.id) loadResolver().then(setR).catch(() => {}); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const match = !c.id && R && c.name?.trim() ? R.find(c.name) : null;
  useEffect(() => { setAnyway(false); }, [match?.id]);

  function parseMap(s: string) {
    setMapLink(s);
    const m = s.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{2,3}\.\d+)/) || s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (m) setC((x) => ({ ...x, lat: +m[1], lng: +m[2] }));
  }
  function useGps() {
    navigator.geolocation?.getCurrentPosition((p) => setC((x) => ({ ...x, lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) })));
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
            <Input value={mapLink} onChange={(e) => parseMap(e.target.value)} placeholder="https://maps.google.com/...@11.55,104.92" />
            <Btn type="button" onClick={useGps}>📍 GPS</Btn>
          </div>
          <span className="text-xs text-muted">Pin: {c.lat && c.lng ? `${c.lat}, ${c.lng}` : 'not set'}</span>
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
