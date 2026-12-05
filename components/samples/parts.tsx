'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { DEMO } from '@/lib/db';
import { imageToDataUrl } from '@/lib/image';
import { uploadImage } from '@/lib/media';
import { cls } from '@/lib/utils';
import { Btn, Modal } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { toast } from '@/components/Toast';

/** Sub-menu shown on every Samples page (handy on the phone, where the side menu is hidden). */
export function SamplesTabs() {
  const path = usePathname();
  const tabs = [
    { href: '/samples', label: 'Home' },
    { href: '/samples/records', label: 'Records' },
    { href: '/samples/books', label: 'Books' },
    { href: '/samples/customers', label: 'Customers' },
    { href: '/samples/report', label: 'Monthly report' },
    { href: '/samples/import', label: 'Import' },
  ];
  return (
    <nav aria-label="Samples" className="no-print -mx-1 mb-4 flex gap-1 overflow-x-auto pb-1">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? 'page' : undefined}
          className={cls('shrink-0 rounded-full px-3.5 h-9 inline-flex items-center text-sm transition-colors', path === t.href ? 'bg-brand text-brandfg font-medium' : 'bg-panel text-muted hover:text-fg')}>{t.label}</Link>
      ))}
    </nav>
  );
}

/** "No internet — 3 records waiting" bar. */
export function OfflineBar({ online, pending, fromCopy }: { online: boolean; pending: number; fromCopy?: boolean }) {
  if (online && !pending && !fromCopy) return null;
  return (
    <div role="status" className={cls('mb-4 rounded-xl border px-3 py-2 text-sm flex items-center gap-2', online ? 'border-warn/40 bg-warn/10' : 'border-line bg-panel')}>
      <span className={cls('h-2 w-2 rounded-full shrink-0', online ? 'bg-warn' : 'bg-muted')} aria-hidden="true" />
      {!online ? <span><b>No internet.</b> You can keep recording; {pending ? `${pending} record${pending > 1 ? 's' : ''} will` : 'records will'} be sent when the signal is back.</span>
        : pending ? <span>Sending {pending} record{pending > 1 ? 's' : ''} saved on this phone…</span>
          : <span>Showing the copy saved on this phone. Pull to refresh when you have signal.</span>}
    </div>
  );
}

export function Thumb({ src, alt, size = 44, className }: { src?: string | null; alt: string; size?: number; className?: string }) {
  return src
    ? <img src={src} alt={alt} loading="lazy" className={cls('rounded-lg object-cover bg-panel shrink-0', className)} style={{ width: size, height: Math.round(size * 1.3) }} />
    : <span className={cls('rounded-lg bg-soft text-muted grid place-items-center shrink-0', className)} style={{ width: size, height: Math.round(size * 1.3) }} aria-hidden="true"><Icon name="menu_book" size={Math.round(size * 0.45)} /></span>;
}

/** Take a photo with the camera or pick one from the gallery. Stored in the cloud when online, on the phone when offline. */
export function PhotoInput({ value, onChange, label = 'Photo' }: { value?: string | null; onChange: (v: string | null) => void; label?: string }) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(f?: File) {
    if (!f) return;
    setBusy(true);
    try {
      if (DEMO || !navigator.onLine) onChange(await imageToDataUrl(f, 720));
      else onChange((await uploadImage(f, 'samples')).url);
    } catch (e: any) { toast(e.message || 'Could not use that photo', 'bad'); }
    finally { setBusy(false); if (cam.current) cam.current.value = ''; if (gal.current) gal.current.value = ''; }
  }
  return (
    <div className="flex items-center gap-3">
      {value ? <img src={value} alt={`${label} preview`} className="h-20 w-16 rounded-lg object-cover border border-line" />
        : <span className="h-20 w-16 rounded-lg border border-dashed border-line grid place-items-center text-muted"><Icon name="photo_camera" size={22} /></span>}
      <div className="flex flex-wrap gap-2">
        <Btn type="button" onClick={() => cam.current?.click()} disabled={busy} className="h-10"><Icon name="photo_camera" size={18} />{busy ? 'Saving…' : value ? 'Retake' : 'Take photo'}</Btn>
        <Btn type="button" variant="ghost" onClick={() => gal.current?.click()} disabled={busy} className="h-10">Gallery</Btn>
        {value && <Btn type="button" variant="ghost" onClick={() => onChange(null)} className="h-10 text-muted">Remove</Btn>}
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} aria-label={`${label}: take with camera`} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} aria-label={`${label}: choose from gallery`} />
    </div>
  );
}

/** Customer signs with a finger as proof of delivery. */
export function SignaturePad({ value, onChange }: { value?: string | null; onChange: (v: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    if (value) { const i = new Image(); i.onload = () => ctx.drawImage(i, 0, 0, c.width, c.height); i.src = value; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * ref.current!.width, y: ((e.clientY - r.top) / r.height) * ref.current!.height }; };
  return (
    <div className="flex flex-col gap-1.5">
      <canvas ref={ref} width={600} height={200} aria-label="Signature box: sign with your finger"
        className="w-full h-[120px] rounded-lg border border-line bg-white touch-none cursor-crosshair"
        onPointerDown={(e) => { drawing.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); const ctx = ref.current!.getContext('2d')!; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); }}
        onPointerMove={(e) => { if (!drawing.current) return; const ctx = ref.current!.getContext('2d')!; const p = pos(e); ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.strokeStyle = '#111'; ctx.lineTo(p.x, p.y); ctx.stroke(); dirty.current = true; }}
        onPointerUp={() => { drawing.current = false; if (dirty.current) onChange(ref.current!.toDataURL('image/png')); }} />
      <div className="flex justify-between text-xs text-muted"><span>Sign above</span>
        <button type="button" className="underline" onClick={() => { const c = ref.current!; const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); dirty.current = false; onChange(null); }}>Clear</button></div>
    </div>
  );
}

/** Scan a barcode / ISBN with the phone camera. Uses the phone's own scanner where it has one, otherwise a built-in reader. */
export function ScanDialog({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('Starting camera…');
  const cb = useRef({ onClose, onCode });
  cb.current = { onClose, onCode };
  useEffect(() => {
    if (!open) return;
    setMsg('Starting camera…');
    let stream: MediaStream | null = null; let stop = false; let timer: any;
    (async () => {
      try {
        const Det: any = (window as any).BarcodeDetector || (await import('barcode-detector/ponyfill')).BarcodeDetector;
        const det = new Det({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stop) return;
        video.current!.srcObject = stream; await video.current!.play();
        setMsg('Point the camera at the barcode');
        const tick = async () => {
          if (stop) return;
          try { const r = await det.detect(video.current!); if (r?.[0]?.rawValue) { navigator.vibrate?.(60); cb.current.onCode(r[0].rawValue); cb.current.onClose(); return; } } catch {}
          timer = setTimeout(tick, 250);
        };
        tick();
      } catch (e: any) { setMsg(e?.name === 'NotAllowedError' ? 'Camera permission was refused. Allow the camera for this site, or type the code instead.' : 'Could not start the scanner on this device. Please type the code instead.'); }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Scan barcode">
      <div className="flex flex-col gap-3">
        <video ref={video} playsInline muted className="w-full aspect-[4/3] rounded-xl bg-black object-cover" />
        <p className="text-sm text-muted" role="status">{msg}</p>
      </div>
    </Modal>
  );
}

/** Search-as-you-type picker that works well on phones. */
export function Picker<T extends { id: string }>({ items, value, onChange, label, render, sub, search, placeholder, onAdd, addLabel, thumb }: {
  items: T[]; value: string | null; onChange: (id: string | null) => void; label: string; render: (x: T) => string; sub?: (x: T) => string | undefined;
  search: (x: T) => string; placeholder?: string; onAdd?: (text: string) => void; addLabel?: string; thumb?: (x: T) => React.ReactNode;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const cur = items.find((x) => x.id === value) || null;
  const list = (q ? items.filter((x) => search(x).toLowerCase().includes(q.toLowerCase())) : items).slice(0, 40);
  const id = React.useId();
  return (
    <div className="relative">
      <input id={id} aria-label={label} role="combobox" aria-expanded={open} aria-controls={id + '-list'} autoComplete="off"
        className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-[15px] outline-none focus:border-fg"
        placeholder={placeholder} value={open ? q : cur ? render(cur) : ''}
        onFocus={() => { setOpen(true); setQ(''); }} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => setQ(e.target.value)} />
      {open && (
        <ul id={id + '-list'} role="listbox" className="absolute z-40 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-line bg-bg shadow-xl">
          {list.map((x) => (
            <li key={x.id} role="option" aria-selected={x.id === value}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(x.id); setOpen(false); }}
                className={cls('w-full text-left px-3 py-2 flex items-center gap-2.5 hover:bg-panel', x.id === value && 'bg-soft')}>
                {thumb?.(x)}
                <span className="min-w-0"><span className="block truncate text-sm">{render(x)}</span>{sub?.(x) && <span className="block truncate text-xs text-muted">{sub(x)}</span>}</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="px-3 py-2 text-sm text-muted">Nothing found</li>}
          {onAdd && q.trim() && (
            <li><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onAdd(q.trim()); setOpen(false); }} className="w-full text-left px-3 py-2.5 text-sm font-medium text-brand hover:bg-panel border-t border-line">+ {addLabel || 'Add'} “{q.trim()}”</button></li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Big − / + buttons for quantity, easy to tap. */
export function QtyInput({ value, onChange, allowNegative }: { value: number; onChange: (n: number) => void; allowNegative?: boolean }) {
  const set = (n: number) => onChange(allowNegative ? n : Math.max(1, n));
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="One less" onClick={() => set(value - 1)} className="btn-fx h-11 w-11 rounded-lg border border-line text-xl">−</button>
      <input type="number" inputMode="numeric" aria-label="Quantity" value={Number.isFinite(value) ? value : ''} onChange={(e) => set(parseInt(e.target.value || '0', 10))}
        className="h-11 w-20 rounded-lg border border-line bg-bg text-center text-lg font-semibold outline-none focus:border-fg" />
      <button type="button" aria-label="One more" onClick={() => set(value + 1)} className="btn-fx h-11 w-11 rounded-lg border border-line text-xl">+</button>
      {[5, 10, 20].map((n) => <button key={n} type="button" onClick={() => set(n)} className="btn-fx h-9 px-2.5 rounded-full bg-panel text-sm">{n}</button>)}
    </div>
  );
}
