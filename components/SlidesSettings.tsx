'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { DEMO, db, uid } from '@/lib/db';
import type { Target } from '@/lib/types';
import { uploadImage } from '@/lib/media';
import { DEFAULT_HOME, DEFAULT_LOGIN, HomeSlide, LIBRARY, LoginSlide } from '@/lib/slides';
import { cls } from '@/lib/utils';
import { Badge, Btn, Card, Field, Input, Modal, Select } from './ui';
import { Slider } from './Slider';
import { HomeSlides } from './HomeSlides';
import { toast } from './Toast';

/** Pick a built-in photo or upload your own. */
function ImagePicker({ onPick, onClose }: { onPick: (src: string) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  async function upload(f?: File) {
    if (!f) return;
    setBusy(true);
    try {
      const r = await uploadImage(f);
      if (r.stored === 'inline' && !DEMO) toast('Photo saved inside the app. Ask the admin to run update 009 so photos are stored in the cloud and load faster.', 'ok', { life: 7000 });
      onPick(r.url); onClose();
    } catch (e: any) { toast(e?.message || String(e), 'bad'); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title="Choose a photo" wide footer={<Btn onClick={onClose}>Cancel</Btn>}>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Btn variant="primary" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Uploading…' : '⤒ Upload a photo'}</Btn>
        <span className="text-xs text-muted">Wide photos look best (landscape). Large photos are made smaller automatically.</span>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div className="text-xs text-muted mb-2">Or pick one of your photos already in the app</div>
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {LIBRARY.map((p) => (
          <button key={p.src} onClick={() => { onPick(p.src); onClose(); }} className="btn-fx rounded-xl overflow-hidden border border-line text-left">
            <img src={p.thumb} alt="" className="w-full aspect-square object-cover" /><span className="block px-2 py-1 text-[11px] capitalize truncate">{p.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

const move = <T,>(a: T[], i: number, d: number) => { const j = i + d; if (j < 0 || j >= a.length) return a; const b = [...a]; [b[i], b[j]] = [b[j], b[i]]; return b; };

function Row({ children, on, onToggle, onUp, onDown, onDelete, thumb }: { children: React.ReactNode; on: boolean; onToggle: () => void; onUp: () => void; onDown: () => void; onDelete?: () => void; thumb?: React.ReactNode }) {
  return (
    <li className={cls('rounded-xl border border-line p-3 flex gap-3 items-start bg-bg', !on && 'opacity-60')}>
      {thumb}
      <div className="min-w-0 flex-1 space-y-2">{children}</div>
      <div className="flex flex-col gap-1 shrink-0">
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={on} onChange={onToggle} />Show</label>
        <div className="flex gap-1"><Btn className="h-7 w-7 !px-0" onClick={onUp} aria-label="Move up">↑</Btn><Btn className="h-7 w-7 !px-0" onClick={onDown} aria-label="Move down">↓</Btn></div>
        {onDelete && <button className="text-xs text-muted hover:text-bad" onClick={onDelete}>Delete</button>}
      </div>
    </li>
  );
}

export function SlidesSettings() {
  const { settings, saveSettings, audit } = useApp();
  const { sales, customers, quotations, orders } = useData(['sales', 'customers', 'quotations', 'orders']);
  const [login, setLogin] = useState<LoginSlide[]>(settings.slides?.login?.length ? settings.slides.login : DEFAULT_LOGIN);
  const [home, setHome] = useState<HomeSlide[]>(Array.isArray(settings.slides?.home) ? settings.slides.home : DEFAULT_HOME);
  const [pick, setPick] = useState<null | ((src: string) => void)>(null);
  const [dirty, setDirty] = useState(false);
  const [targets, setTargets] = useState<Target[]>([]);
  useEffect(() => { db.list<Target>('targets').then(setTargets).catch(() => {}); }, []);
  const L = (fn: (x: LoginSlide[]) => LoginSlide[]) => { setLogin(fn); setDirty(true); };
  const H = (fn: (x: HomeSlide[]) => HomeSlide[]) => { setHome(fn); setDirty(true); };
  async function save() {
    await saveSettings({ ...settings, slides: { ...(settings.slides || {}), login, home } });
    await audit('edit', 'settings', 'app', 'Slides');
    setDirty(false); toast('Slides saved for everyone');
  }
  const thumb = (src?: string, onClick?: () => void) => (
    <button onClick={onClick} className="btn-fx shrink-0 w-24 h-16 rounded-lg overflow-hidden border border-line bg-panel grid place-items-center text-[11px] text-muted" title="Change photo">
      {src ? <img src={src.startsWith('/backgrounds/') ? src.replace('.webp', '-thumb.webp') : src} alt="" className="w-full h-full object-cover" /> : 'Add photo'}
    </button>
  );

  return (
    <div className="space-y-4">
      <div className={cls('surface px-4 py-3 flex flex-wrap items-center gap-3 sticky top-14 md:top-2 z-20', !dirty && 'hidden')}>
        <span className="text-sm flex-1">You have unsaved changes to the slides.</span>
        <Btn onClick={() => { setLogin(settings.slides?.login?.length ? settings.slides.login : DEFAULT_LOGIN); setHome(Array.isArray(settings.slides?.home) ? settings.slides.home : DEFAULT_HOME); setDirty(false); }}>Undo changes</Btn>
        <Btn variant="primary" onClick={save}>Save slides</Btn>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        <Card title="Login page slides" actions={<Btn className="h-7 text-xs" onClick={() => setPick(() => (src: string) => L((x) => [...x, { id: uid(), image: src, title: 'New slide', text: '', on: true }]))}>+ Add slide</Btn>}>
          <div className="rounded-xl overflow-hidden h-56 mb-4">
            <Slider dark label="Preview" className="h-full" slides={login.filter((s) => s.on !== false).map((s) => (
              <figure key={s.id} className="relative h-full m-0"><img src={s.image} alt="" className="absolute inset-0 w-full h-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                <figcaption className="absolute left-4 bottom-8 right-4 text-white"><div className="text-xl font-semibold display">{s.title}</div><div className="text-xs opacity-90">{s.text}</div></figcaption></figure>))} />
          </div>
          <ul className="space-y-2">
            {login.map((s, i) => (
              <Row key={s.id} on={s.on !== false} onToggle={() => L((x) => x.map((y) => (y.id === s.id ? { ...y, on: y.on === false } : y)))}
                onUp={() => L((x) => move(x, i, -1))} onDown={() => L((x) => move(x, i, 1))} onDelete={login.length > 1 ? () => L((x) => x.filter((y) => y.id !== s.id)) : undefined}
                thumb={thumb(s.image, () => setPick(() => (src: string) => L((x) => x.map((y) => (y.id === s.id ? { ...y, image: src } : y)))))}>
                <Input value={s.title} placeholder="Headline" aria-label="Headline" onChange={(e) => L((x) => x.map((y) => (y.id === s.id ? { ...y, title: e.target.value } : y)))} />
                <Input value={s.text || ''} placeholder="Short line (optional)" aria-label="Short line" onChange={(e) => L((x) => x.map((y) => (y.id === s.id ? { ...y, text: e.target.value } : y)))} />
              </Row>
            ))}
          </ul>
          <button className="text-xs underline text-muted mt-3" onClick={() => L(() => DEFAULT_LOGIN)}>Reset to the built-in room photos</button>
        </Card>

        <Card title="Home slides" actions={<div className="flex gap-1.5"><Btn className="h-7 text-xs" onClick={() => H((x) => [...x, { id: uid(), kind: 'news', title: 'News headline', text: '', on: true }])}>+ News</Btn><Btn className="h-7 text-xs" onClick={() => setPick(() => (src: string) => H((x) => [...x, { id: uid(), kind: 'collection', image: src, title: 'New collection', text: '', on: true }]))}>+ Collection</Btn></div>}>
          <div className="mb-4"><HomeSlides listOverride={home} sales={sales} targets={targets} customers={customers} quotations={quotations} orders={orders} activities={[]} /></div>
          <ul className="space-y-2">
            {home.map((s, i) => {
              const builtin = s.kind === 'goal' || s.kind === 'supporters';
              const upd = (p: Partial<HomeSlide>) => H((x) => x.map((y) => (y.id === s.id ? { ...y, ...p } : y)));
              return (
                <Row key={s.id} on={s.on !== false} onToggle={() => upd({ on: s.on === false })} onUp={() => H((x) => move(x, i, -1))} onDown={() => H((x) => move(x, i, 1))}
                  onDelete={builtin ? undefined : () => H((x) => x.filter((y) => y.id !== s.id))}
                  thumb={builtin ? <span className="shrink-0 w-24 h-16 rounded-lg bg-soft grid place-items-center text-brand" aria-hidden="true">{s.kind === 'goal'
                    ? <svg viewBox="0 0 40 40" width="34" height="34"><circle cx="20" cy="20" r="15" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="6" /><circle cx="20" cy="20" r="15" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeDasharray="94" strokeDashoffset="32" transform="rotate(-90 20 20)" /></svg>
                    : <span className="text-2xl">★</span>}</span> : thumb(s.image, () => setPick(() => (src: string) => upd({ image: src })))}>
                  {builtin ? <div className="text-sm"><b>{s.kind === 'goal' ? 'My goal and streak' : 'Top supporters'}</b> <Badge>automatic</Badge><p className="text-xs text-muted mt-1">{s.kind === 'goal' ? 'Each person sees their own target and progress this month.' : 'Logos of your best customers this year (change in the banner Options).'}</p></div> : <>
                    <div className="flex gap-2"><Select className="shrink-0 w-44" value={s.kind} onChange={(e) => upd({ kind: e.target.value as any })} aria-label="Type"><option value="news">News or promotion</option><option value="collection">New collection</option></Select>
                      <Input value={s.title || ''} placeholder="Headline" aria-label="Headline" onChange={(e) => upd({ title: e.target.value })} /></div>
                    <Input value={s.text || ''} placeholder="Short text" aria-label="Short text" onChange={(e) => upd({ text: e.target.value })} />
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Button goes to (optional)"><Input value={s.link || ''} placeholder="/products or https://…" onChange={(e) => upd({ link: e.target.value })} /></Field>
                      <Field label="Button text"><Input value={s.linkLabel || ''} placeholder="See prices" onChange={(e) => upd({ linkLabel: e.target.value })} /></Field>
                      <Field label="Show from"><Input type="date" value={s.from || ''} onChange={(e) => upd({ from: e.target.value })} /></Field>
                      <Field label="Show until"><Input type="date" value={s.to || ''} onChange={(e) => upd({ to: e.target.value })} /></Field>
                    </div>
                  </>}
                </Row>
              );
            })}
          </ul>
          <p className="text-xs text-muted mt-3">Slides with dates appear and disappear by themselves. <Link href="/" className="underline">See Home</Link></p>
        </Card>
      </div>
      {pick && <ImagePicker onPick={(src) => pick(src)} onClose={() => setPick(null)} />}
    </div>
  );
}
