'use client';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { getMenu, orderStatus, placeOrder } from '@/lib/public';
import { useApp } from '@/lib/store';
import LangSwitch from '@/components/LangSwitch';
import Icon from '@/components/Icon';
import { Btn, Thumb, inputCls } from '@/components/ui';
import { cls, khr, r2, usd } from '@/lib/utils';

/** The shop's Mini App: customers scan a QR, browse the menu and order from their phone. */
export default function MiniApp() {
  const { shop: shopId } = useParams<{ shop: string }>();
  const sp = useSearchParams();
  const { t, nm } = useApp();
  const [menu, setMenu] = useState<any>(null);
  const [err, setErr] = useState('');
  const [cat, setCat] = useState('all');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [step, setStep] = useState<'menu' | 'cart' | 'sent'>('menu');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [table, setTable] = useState(sp.get('table') || '');
  const [sent, setSent] = useState<{ id: string; no: string; total: number } | null>(null);
  const [status, setStatus] = useState('new');
  const [busy, setBusy] = useState(false);

  useEffect(() => { getMenu(shopId).then(setMenu).catch((e) => setErr(e.message || String(e))); }, [shopId]);
  useEffect(() => {
    if (!sent) return;
    const h = setInterval(async () => { const s = await orderStatus(shopId, sent.id).catch(() => null); if (s) setStatus(s); }, 5000);
    return () => clearInterval(h);
  }, [sent, shopId]);

  const items: any[] = menu?.items || [];
  const cats: any[] = (menu?.categories || []).slice().sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));
  const catMap = new Map(cats.map((c) => [c.id, c]));
  const rate = menu?.shop?.settings?.rate || 4100;
  const lines = items.filter((i) => cart[i.id]).map((i) => ({ ...i, qty: cart[i.id] }));
  const total = r2(lines.reduce((s, l) => s + l.price * l.qty, 0));
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const tableName = useMemo(() => menu?.tables?.find((x: any) => x.id === table)?.name, [menu, table]);
  const inc = (id: string, d: number) => setCart((c) => { const n = (c[id] || 0) + d; const x = { ...c }; if (n <= 0) delete x[id]; else x[id] = n; return x; });

  const send = async () => {
    setBusy(true);
    try {
      const r = await placeOrder(shopId, { lines: lines.map((l) => ({ item_id: l.id, qty: l.qty })), table_id: table || null, customer_name: name, note });
      setSent(r); setStep('sent'); setCart({});
    } catch (e: any) { alert(e.message || e); }
    setBusy(false);
  };

  if (err) return <div className="min-h-screen grid place-items-center p-8 text-center text-stone-500">{err}</div>;
  if (!menu) return <div className="min-h-screen grid place-items-center text-stone-400">Loading…</div>;
  const s = menu.shop;
  const closed = s.settings?.mini_open === false;

  return (
    <div className="min-h-screen max-w-xl mx-auto bg-cream pb-28">
      <header className="bg-gradient-to-r from-orange-500 to-pink-500 text-white px-5 pt-6 pb-8 rounded-b-[32px]">
        <div className="flex items-center justify-between"><div className="text-sm text-white/80">{tableName ? `${t('Table')} ${tableName}` : t('Take away')}</div><LangSwitch /></div>
        <div className="flex items-center gap-3 mt-3">
          <div className="w-14 h-14 rounded-2xl bg-white/20 grid place-items-center text-3xl overflow-hidden">{s.settings?.logo ? <img src={s.settings.logo} alt="" className="w-full h-full object-cover" /> : '☕'}</div>
          <div><div className="text-2xl font-extrabold">{s.settings?.name_km || s.name}</div><div className="text-white/80 text-sm">{s.settings?.name_km ? s.name : t('Scan to order')}</div></div>
        </div>
      </header>

      {s.settings?.welcome && step === 'menu' && (
        <div className="mx-4 mt-3 mb-5 rounded-2xl bg-white shadow-card p-3 flex gap-3 items-start text-sm text-stone-600"><span className="text-xl">🧵</span><span>{s.settings.welcome}</span></div>
      )}
      {step === 'sent' && sent ? (
        <div className="p-6 text-center">
          <div className="text-6xl mt-6">{status === 'paid' ? '🎉' : status === 'open' ? '👩‍🍳' : '✅'}</div>
          <h1 className="text-2xl font-extrabold mt-3">{t('Order sent!')}</h1>
          <p className="text-stone-500 mt-1">#{sent.no} · {usd(sent.total)}</p>
          <div className="mt-5 rounded-2xl bg-white shadow-card p-4 text-left">
            {['new', 'open', 'paid'].map((st, i) => <div key={st} className={cls('flex items-center gap-3 py-1.5', ['new', 'open', 'paid'].indexOf(status) >= i ? 'text-green-700 font-semibold' : 'text-stone-400')}><span className="w-6 h-6 rounded-full border-2 grid place-items-center text-xs">{['new', 'open', 'paid'].indexOf(status) >= i ? '✓' : i + 1}</span>{['Received by the shop', 'Being prepared', 'Paid — enjoy!'][i]}</div>)}
            {status === 'void' && <p className="text-red-600">The shop cancelled this order. Please ask the staff.</p>}
          </div>
          <p className="text-sm text-stone-500 mt-4">Pay at the counter, or scan the shop's KHQR.</p>
          {s.settings?.welcome && <p className="text-sm text-stone-600 mt-3">🧵 {s.settings.welcome}</p>}
          <Btn className="mt-6" onClick={() => { setStep('menu'); setSent(null); setStatus('new'); }}>Order more</Btn>
        </div>
      ) : step === 'cart' ? (
        <div className="p-5 space-y-4">
          <button className="flex items-center gap-1 text-stone-500" onClick={() => setStep('menu')}><Icon name="back" size={18} />Menu</button>
          <h2 className="text-xl font-bold">{t('Your order')}</h2>
          {lines.map((l) => (
            <div key={l.id} className="flex items-center gap-3 bg-white rounded-2xl p-3 shadow-card">
              <Thumb photo={l.photo} emoji={catMap.get(l.category_id)?.emoji} color={catMap.get(l.category_id)?.color} />
              <div className="flex-1"><div className="font-semibold">{nm(l)}</div><div className="text-orange-600 font-bold">{usd(l.price * l.qty)}</div></div>
              <button onClick={() => inc(l.id, -1)} className="w-8 h-8 rounded-full border grid place-items-center"><Icon name="minus" size={16} /></button>
              <b className="w-5 text-center">{l.qty}</b>
              <button onClick={() => inc(l.id, 1)} className="w-8 h-8 rounded-full bg-orange-500 text-white grid place-items-center"><Icon name="plus" size={16} /></button>
            </div>
          ))}
          <select className={inputCls} value={table} onChange={(e) => setTable(e.target.value)}><option value="">{t('Take away')}</option>{menu.tables.map((x: any) => <option key={x.id} value={x.id}>{t('Table')} {x.name}</option>)}</select>
          <input className={inputCls} placeholder={t('Your name')} value={name} onChange={(e) => setName(e.target.value)} />
          <textarea className={inputCls} placeholder={t('Note') + ' (less sugar, no ice…)'} value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          <div className="flex justify-between text-lg"><b>{t('Total')}</b><div className="text-right"><b>{usd(total)}</b><div className="text-sm text-stone-500">{khr(total * rate)}</div></div></div>
        </div>
      ) : (
        <>
          <div className={cls("flex gap-2 overflow-x-auto px-4 pb-2", !s.settings?.welcome && "-mt-4")}>
            {[{ id: 'all', name: t('All'), emoji: '✨' }, ...cats].map((c: any) => <button key={c.id} onClick={() => setCat(c.id)} className={cls('shrink-0 rounded-full px-4 py-2 font-semibold text-sm shadow-card', cat === c.id ? 'bg-ink text-white' : 'bg-white')}>{c.emoji} {c.id === 'all' ? c.name : nm(c)}</button>)}
          </div>
          {closed && <p className="m-4 rounded-2xl bg-amber-50 text-amber-800 p-3 text-sm">Online ordering is paused right now. Please order at the counter.</p>}
          <div className="grid grid-cols-2 gap-3 p-4">
            {items.filter((i) => cat === 'all' || i.category_id === cat).map((i) => {
              const c = catMap.get(i.category_id);
              return (
                <div key={i.id} className="bg-white rounded-3xl p-2.5 shadow-card">
                  <Thumb photo={i.photo} emoji={c?.emoji} color={c?.color} className="w-full aspect-square" rounded="rounded-2xl" />
                  <div className="px-1 pt-2 font-semibold leading-tight min-h-[2.5em]">{nm(i)}</div>
                  <div className="flex items-center justify-between px-1 mt-1">
                    <span className="text-orange-600 font-extrabold">{usd(i.price)}</span>
                    {cart[i.id] ? (
                      <div className="flex items-center gap-1"><button onClick={() => inc(i.id, -1)} className="w-7 h-7 rounded-full border grid place-items-center"><Icon name="minus" size={14} /></button><b className="w-4 text-center text-sm">{cart[i.id]}</b><button onClick={() => inc(i.id, 1)} className="w-7 h-7 rounded-full bg-orange-500 text-white grid place-items-center"><Icon name="plus" size={14} /></button></div>
                    ) : <button disabled={closed} onClick={() => inc(i.id, 1)} className="w-8 h-8 rounded-full bg-orange-500 text-white grid place-items-center disabled:opacity-40"><Icon name="plus" size={16} /></button>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {step !== 'sent' && count > 0 && (
        <div className="fixed bottom-0 inset-x-0 p-4 max-w-xl mx-auto">
          {step === 'menu'
            ? <button onClick={() => setStep('cart')} className="w-full rounded-2xl bg-ink text-white px-5 py-4 flex justify-between shadow-2xl"><span className="font-semibold">{count} {t('Items').toLowerCase()}</span><b>{usd(total)} →</b></button>
            : <Btn className="w-full py-4 text-base" disabled={busy || closed} onClick={send}><Icon name="send" size={18} />{t('Send order')} · {usd(total)}</Btn>}
        </div>
      )}
    </div>
  );
}
