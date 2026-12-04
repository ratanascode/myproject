'use client';
import { useEffect, useRef, useState } from 'react';
import { Btn } from './ui';

interface Ask { title: string; message?: React.ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean; typeToConfirm?: string }
let open: ((a: Ask) => Promise<boolean>) | null = null;

/** In-app confirmation window. Usage: if (!(await confirmDialog({ title: 'Delete Q-2026-0104?', danger: true }))) return; */
export function confirmDialog(a: Ask): Promise<boolean> {
  return open ? open(a) : Promise.resolve(window.confirm(a.title));
}

export function ConfirmHost() {
  const [ask, setAsk] = useState<(Ask & { resolve: (v: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    open = (a) => new Promise<boolean>((resolve) => { setTyped(''); setAsk({ ...a, resolve }); });
    return () => { open = null; };
  }, []);
  useEffect(() => {
    if (!ask) return;
    setTimeout(() => okRef.current?.focus(), 30);
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') done(false); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [ask]); // eslint-disable-line
  if (!ask) return null;
  const done = (v: boolean) => { ask.resolve(v); setAsk(null); };
  const blocked = !!ask.typeToConfirm && typed.trim().toUpperCase() !== ask.typeToConfirm.toUpperCase();
  return (
    <div className="backdrop-in no-print fixed inset-0 z-[80] grid place-items-center bg-black/40 backdrop-blur-[2px] p-4" onMouseDown={() => done(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="cfm-title" className="modal-in w-full max-w-sm rounded-2xl border border-line bg-bg shadow-2xl p-5 space-y-3" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex gap-3">
          {ask.danger && <span className="mt-0.5 h-8 w-8 shrink-0 grid place-items-center rounded-full bg-bad/10 text-bad font-bold" aria-hidden="true">!</span>}
          <div className="min-w-0">
            <h3 id="cfm-title" className="font-semibold">{ask.title}</h3>
            {ask.message && <div className="text-sm text-muted mt-1">{ask.message}</div>}
          </div>
        </div>
        {ask.typeToConfirm && (
          <input autoFocus className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-sm outline-none focus:border-fg" placeholder={`Type ${ask.typeToConfirm} to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !blocked) done(true); }} />
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Btn onClick={() => done(false)}>{ask.cancelLabel || 'Cancel'}</Btn>
          <Btn ref={okRef as any} variant={ask.danger ? 'danger' : 'primary'} disabled={blocked} onClick={() => done(true)}
            className={ask.danger ? '!bg-bad !text-white !border-bad hover:opacity-90' : ''}>{ask.confirmLabel || 'OK'}</Btn>
        </div>
      </div>
    </div>
  );
}
