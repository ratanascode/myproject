'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { khqrPayload } from '@/lib/khqr';

export function QrImg({ text, size = 220, className = '' }: { text: string; size?: number; className?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(text, { width: size * 2, margin: 1 }).then(setSrc).catch(() => setSrc('')); }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt="QR code" className={className} /> : <div style={{ width: size, height: size }} className="bg-stone-100 rounded-xl" />;
}

/** KHQR card: generated from the Bakong ID (with the amount), or the shop's own uploaded QR picture. */
export default function Khqr({ amount, currency = 'USD', settings, shopName }: { amount: number; currency?: 'USD' | 'KHR'; settings: any; shopName: string }) {
  const k = settings?.khqr || {};
  if (!k.bakong_id && !k.image) return <p className="text-sm text-amber-700 bg-amber-50 rounded-xl p-3">Add your Bakong ID or upload your bank QR in Settings → Payments.</p>;
  return (
    <div className="mx-auto w-[260px] rounded-3xl overflow-hidden shadow-lg border border-stone-100 bg-white">
      <div className="bg-red-600 text-white text-center py-2 font-extrabold tracking-widest">KHQR</div>
      <div className="px-5 pt-3 pb-1">
        <div className="text-sm text-stone-500">{k.merchant_name || shopName}</div>
        <div className="text-2xl font-extrabold">{currency === 'USD' ? '$' + amount.toFixed(2) : Math.round(amount).toLocaleString() + ' ៛'}</div>
      </div>
      <div className="border-t border-dashed mx-4 my-2" />
      <div className="grid place-items-center pb-4">
        {k.bakong_id ? <QrImg text={khqrPayload({ bakongId: k.bakong_id, merchantName: k.merchant_name || shopName, city: k.city, amount, currency })} size={200} /> : <img src={k.image} alt="Shop QR" className="w-[200px] h-[200px] object-contain" />}
      </div>
    </div>
  );
}
