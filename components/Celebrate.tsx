'use client';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/store';

type Party = { title: string; sub?: string; big?: boolean };
const listeners = new Set<(p: Party) => void>();

/** Confetti and a short message, e.g. when a quotation is won or an invoice is fully paid. */
export function celebrate(p: Party) { listeners.forEach((l) => l(p)); }

/** Celebrate only once per key on this device (e.g. "target reached in May"). */
export function celebrateOnce(key: string, p: Party) {
  try { if (localStorage.getItem('party:' + key)) return; localStorage.setItem('party:' + key, '1'); } catch { return; }
  celebrate(p);
}

const COLORS = ['#111111', '#e11d48', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#d4d4d4'];

export function CelebrateHost() {
  const { me } = useApp();
  const [msg, setMsg] = useState<(Party & { n: number }) | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const off = me?.prefs?.celebrate === false;
  useEffect(() => {
    const h = (p: Party) => {
      if (off) return;
      setMsg({ ...p, n: Date.now() });
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduce) burst(cv.current, p.big ? 220 : 130);
    };
    listeners.add(h); return () => { listeners.delete(h); };
  }, [off]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), msg.big ? 3400 : 2600); return () => clearTimeout(t); }, [msg]);
  return (
    <>
      <canvas ref={cv} className="fixed inset-0 z-[90] pointer-events-none w-screen h-screen" aria-hidden="true" />
      {msg && (
        <div key={msg.n} role="status" className="party-pop fixed left-1/2 top-[38%] z-[91] -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div className="rounded-2xl bg-fg text-bg shadow-2xl px-6 py-4 text-center min-w-[240px] max-w-[90vw]">
            <div className="text-lg font-semibold tracking-tight">{msg.title}</div>
            {msg.sub && <div className="text-sm opacity-75 mt-0.5">{msg.sub}</div>}
          </div>
        </div>
      )}
    </>
  );
}

function burst(c: HTMLCanvasElement | null, n: number) {
  if (!c) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = window.innerWidth, H = window.innerHeight;
  c.width = W * dpr; c.height = H * dpr;
  const ctx = c.getContext('2d')!; ctx.scale(dpr, dpr);
  const ps = Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0;
    return { x: left ? -10 : W + 10, y: H * 0.65, vx: (left ? 1 : -1) * (6 + Math.random() * 9), vy: -(10 + Math.random() * 12), r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.4, s: 6 + Math.random() * 7, c: COLORS[(Math.random() * COLORS.length) | 0], shape: Math.random() < 0.3 };
  });
  let f = 0;
  const tick = () => {
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.vy += 0.32; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
      if (p.shape) { ctx.beginPath(); ctx.arc(0, 0, p.s / 3, 0, 6.3); ctx.fill(); } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    }
    if (++f < 170) requestAnimationFrame(tick); else ctx.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(tick);
}
