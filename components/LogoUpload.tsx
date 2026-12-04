'use client';
import { useRef, useState } from 'react';
import { imageToDataUrl } from '@/lib/image';
import { Btn } from './ui';
import { toast } from './Toast';

/** Pick an image, shrink it in the browser and hand back a small data URL. */
export function LogoUpload({ value, onChange, label = 'Logo', hint, size = 'md' }: { value?: string | null; onChange: (v: string | null) => void; label?: string; hint?: string; size?: 'sm' | 'md' }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  async function take(f?: File | null) {
    if (!f) return;
    setBusy(true);
    try { onChange(await imageToDataUrl(f)); } catch (e: any) { toast(e.message || 'Could not use that image.', 'bad'); } finally { setBusy(false); }
  }
  const box = size === 'sm' ? 'w-16 h-16' : 'w-28 h-20';
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => ref.current?.click()} aria-label={value ? `Change ${label}` : `Upload ${label}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
        className={`${box} shrink-0 rounded-xl border border-dashed ${over ? 'border-fg bg-panel' : 'border-line'} bg-white grid place-items-center overflow-hidden text-[11px] text-neutral-500`}
        style={{ backgroundImage: 'linear-gradient(45deg,#f2f2f2 25%,transparent 25%,transparent 75%,#f2f2f2 75%),linear-gradient(45deg,#f2f2f2 25%,transparent 25%,transparent 75%,#f2f2f2 75%)', backgroundSize: '10px 10px', backgroundPosition: '0 0,5px 5px' }}>
        {busy ? '…' : value ? <img src={value} alt={label} className="max-w-[90%] max-h-[90%] object-contain" /> : <span className="px-1 text-center leading-tight">Drop image<br />or click</span>}
      </button>
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap gap-2">
          <Btn type="button" className="h-7 text-xs" onClick={() => ref.current?.click()}>{value ? 'Change' : 'Upload'} {label.toLowerCase()}</Btn>
          {value && <Btn type="button" variant="ghost" className="h-7 text-xs" onClick={() => onChange(null)}>Remove</Btn>}
        </div>
        {hint && <p className="text-[11px] text-muted leading-snug">{hint}</p>}
      </div>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
