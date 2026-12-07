'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { checkin } from '@/lib/public';
import { useApp } from '@/lib/store';
import { Logo } from '@/components/ui';
import LangSwitch from '@/components/LangSwitch';
import { cls, fmtTime } from '@/lib/utils';

/** Staff scan the shop's check-in QR and type their PIN. Arriving or leaving is worked out for them. */
export default function CheckIn() {
  const { shop } = useParams<{ shop: string }>();
  const { t } = useApp();
  const [pin, setPin] = useState('');
  const [res, setRes] = useState<{ name: string; action: 'in' | 'out'; at: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(new Date());
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(h); }, []);

  const press = async (k: string) => {
    setErr('');
    if (k === '⌫') return setPin((p) => p.slice(0, -1));
    const next = (pin + k).slice(0, 6);
    setPin(next);
    if (next.length === 4) {
      setBusy(true);
      try { setRes(await checkin(shop, next)); } catch (e: any) { setErr(e.message || String(e)); }
      setBusy(false); setPin('');
    }
  };
  useEffect(() => { if (!res) return; const h = setTimeout(() => setRes(null), 6000); return () => clearTimeout(h); }, [res]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-plum-800 to-plum-900 text-white flex flex-col items-center p-6">
      <div className="w-full max-w-xs flex justify-between items-center"><Logo light /><LangSwitch /></div>
      <div className="mt-8 text-5xl font-extrabold tabular-nums">{fmtTime(now.toISOString())}</div>
      <div className="text-white/60">{now.toLocaleDateString()}</div>
      {res ? (
        <div className="mt-10 text-center">
          <div className="text-6xl">{res.action === 'in' ? '👋' : '🏠'}</div>
          <div className="text-2xl font-bold mt-3">{t(res.action === 'in' ? 'Welcome' : 'Goodbye')}, {res.name}!</div>
          <div className="text-white/70 mt-1">{t(res.action === 'in' ? 'Check in' : 'Check out')} · {fmtTime(res.at)}</div>
        </div>
      ) : (
        <>
          <div className="mt-8 text-white/80">{t('Enter your PIN')}</div>
          <div className="flex gap-3 mt-3 h-5">{[0, 1, 2, 3].map((i) => <span key={i} className={cls('w-4 h-4 rounded-full border-2 border-white/70', i < pin.length && 'bg-white')} />)}</div>
          <div className="h-6 mt-2 text-red-300">{err}</div>
          <div className="grid grid-cols-3 gap-3 mt-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) => k ? <button key={k} disabled={busy} onClick={() => press(k)} className="w-20 h-20 rounded-full bg-white/10 hover:bg-white/20 text-2xl font-bold active:scale-95">{k}</button> : <span key="x" />)}
          </div>
        </>
      )}
    </div>
  );
}
