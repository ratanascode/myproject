'use client';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { QrImg } from '@/components/Khqr';
import Icon from '@/components/Icon';
import { Btn, Card, PageHead } from '@/components/ui';

export default function MiniAdmin() {
  const { shop, data, t, updateShop, demo } = useApp();
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  if (!origin) return null;
  const menuUrl = `${origin}/m/${shop!.id}`;
  const checkUrl = `${origin}/checkin/${shop!.id}`;
  const open = shop!.settings.mini_open !== false;

  return (
    <div className="space-y-5">
      <PageHead title={t('Mini App')} sub="Customers scan a QR, browse the menu and order from their phone. Orders land in the POS at once.">
        <Btn kind="ghost" onClick={() => window.print()}><Icon name="print" size={18} />{t('Print')} QR</Btn>
      </PageHead>
      {demo && <p className="rounded-2xl bg-amber-50 text-amber-800 p-3 text-sm">Demo mode: these links only work in this browser. Open one in a new tab to try it, and the order shows up in Orders. With the free cloud connected, they work on any phone.</p>}

      <Card className="p-5 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-3 font-semibold"><input type="checkbox" className="w-5 h-5 accent-orange-500" checked={open} onChange={(e) => updateShop({ settings: { mini_open: e.target.checked } })} /> Take orders from the Mini App</label>
        <a href={menuUrl} target="_blank" className="text-orange-600 font-semibold underline break-all">{menuUrl}</a>
      </Card>

      <div className="print-area">
        <h2 className="font-bold text-lg mb-3">{t('Scan to order')}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-4">
          <QrCard title={t('Take away')} sub={shop!.name} url={menuUrl} />
          {data.tables.map((tb: any) => <QrCard key={tb.id} title={`${t('Table')} ${tb.name}`} sub={shop!.name} url={`${menuUrl}?table=${tb.id}`} />)}
        </div>
        <h2 id="checkin" className="font-bold text-lg mt-8 mb-3">Staff check-in QR</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-4">
          <QrCard title={t('Check in') + ' / ' + t('Check out')} sub="Scan, then type your PIN" url={checkUrl} dark />
        </div>
      </div>
    </div>
  );
}

function QrCard({ title, sub, url, dark }: { title: string; sub: string; url: string; dark?: boolean }) {
  return (
    <a href={url} target="_blank" className={'rounded-3xl p-4 text-center shadow-card border break-inside-avoid ' + (dark ? 'bg-plum-800 text-white border-plum-800' : 'bg-white border-stone-100')}>
      <div className="font-extrabold text-lg">{title}</div>
      <div className={'text-xs mb-3 ' + (dark ? 'text-white/60' : 'text-stone-500')}>{sub}</div>
      <div className="bg-white rounded-2xl p-2 inline-block"><QrImg text={url} size={150} /></div>
    </a>
  );
}
