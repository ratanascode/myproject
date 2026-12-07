'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useApp } from '@/lib/store';
import { uid } from '@/lib/db';
import Icon from '@/components/Icon';
import { Btn, Modal, Pill, Thumb, inputCls } from '@/components/ui';
import Receipt from '@/components/Receipt';
import Khqr from '@/components/Khqr';
import { cls, r2, roundRiel } from '@/lib/utils';
import type { Category, Item, Order, OrderLine, PayMethod } from '@/lib/types';

export default function PosPage() { return <Suspense><Pos /></Suspense>; }

function nextNo(orders: Order[]) {
  const nums = orders.map((o) => parseInt(o.no, 10)).filter((n) => !isNaN(n));
  return String(nums.length ? Math.max(...nums) + 1 : 1001);
}

function Pos() {
  const { data, t, nm, money, riel, rate, put, deductStock, shop, me } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const cats = (data.categories as Category[]).slice().sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const items = (data.items as Item[]).filter((i) => i.available !== false);
  const catMap = new Map(cats.map((c) => [c.id, c]));

  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [type, setType] = useState<'dine' | 'take'>('take');
  const [table, setTable] = useState<string>('');
  const [disc, setDisc] = useState<{ type: '%' | '$'; value: number } | null>(null);
  const [cashier, setCashier] = useState(me?.name || '');
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<Order | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [noteFor, setNoteFor] = useState<number | null>(null);

  // resume an open order (?order=id) from Orders or Tables
  const resumeId = params.get('order');
  useEffect(() => {
    if (!resumeId) return;
    const o = (data.orders as Order[]).find((x) => x.id === resumeId);
    if (!o) return;
    setOrderId(o.id); setLines(o.lines); setType(o.type || 'take'); setTable(o.table_id || ''); setDisc(o.discount || null);
    if (o.staff_name) setCashier(o.staff_name);
    router.replace('/pos');
  }, [resumeId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const tb = params.get('table'); if (tb) { setType('dine'); setTable(tb); router.replace('/pos'); } }, [params]); // eslint-disable-line

  const shown = items.filter((i) => (cat === 'all' || i.category_id === cat) && (!q || (i.name + ' ' + (i.name_km || '')).toLowerCase().includes(q.toLowerCase())));
  const subtotal = r2(lines.reduce((s, l) => s + l.price * l.qty, 0));
  const discAmt = !disc ? 0 : r2(Math.min(subtotal, disc.type === '%' ? subtotal * disc.value / 100 : disc.value));
  const total = r2(subtotal - discAmt);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const openTickets = (data.orders as Order[]).filter((o) => o.status === 'open' || o.status === 'new');

  const add = (i: Item) => setLines((ls) => {
    const k = ls.findIndex((l) => l.item_id === i.id && !l.note);
    if (k >= 0) return ls.map((l, j) => (j === k ? { ...l, qty: l.qty + 1 } : l));
    return [...ls, { item_id: i.id, name: i.name, name_km: i.name_km, price: i.price, qty: 1 }];
  });
  const qty = (k: number, d: number) => setLines((ls) => ls.flatMap((l, j) => (j !== k ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: l.qty + d }])));
  const reset = () => { setLines([]); setOrderId(null); setDisc(null); setTable(''); setType('take'); setShowCart(false); };

  const build = (status: Order['status']): Order => {
    const prev = (data.orders as Order[]).find((o) => o.id === orderId);
    return {
      ...(prev || {}),
      id: orderId || uid(), no: prev?.no || nextNo(data.orders), created_at: prev?.created_at || new Date().toISOString(),
      status, source: prev?.source || 'pos', type, table_id: type === 'dine' ? table || null : null,
      lines, subtotal, discount: disc, discount_amt: discAmt, total, staff_name: cashier || me?.name,
    } as Order;
  };

  const hold = async () => { if (!lines.length) return; await put('orders', build('open')); reset(); };

  const pay = async (method: PayMethod, paidUsd: number, paidKhr: number) => {
    const received = paidUsd + paidKhr / rate;
    const change = method === 'cash' ? Math.max(0, r2(received - total)) : 0;
    // give change in dollars (whole notes) and the rest in riel
    const chUsd = Math.floor(change);
    const chKhr = roundRiel((change - chUsd) * rate);
    const o: Order = { ...build('paid'), paid_at: new Date().toISOString(), payment: { method, paid_usd: paidUsd, paid_khr: paidKhr, change_usd: chUsd, change_khr: chKhr, rate } };
    await put('orders', o);
    await deductStock(o);
    setPaying(false); setDone(o); reset();
  };

  const cart = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-stone-100 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-lg">{t('Cart')} {orderId && <Pill tone="orange">#{build('open').no}</Pill>}</h2>
          <button onClick={() => setShowCart(false)} className="lg:hidden p-2"><Icon name="x" /></button>
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 rounded-xl text-sm font-semibold">
          {(['take', 'dine'] as const).map((x) => <button key={x} onClick={() => setType(x)} className={cls('py-2 rounded-lg', type === x ? 'bg-white shadow-sm' : 'text-stone-500')}>{t(x === 'take' ? 'Take away' : 'Dine in')}</button>)}
        </div>
        <div className="flex gap-2">
          {type === 'dine' && (
            <select className={inputCls + ' py-2'} value={table} onChange={(e) => setTable(e.target.value)}>
              <option value="">{t('No table')}</option>
              {data.tables.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          )}
          <select className={inputCls + ' py-2'} value={cashier} onChange={(e) => setCashier(e.target.value)} title={t('Cashier')}>
            {me?.name && <option value={me.name}>{me.name}</option>}
            {data.staff.filter((s: any) => s.active !== false && s.name !== me?.name).map((s: any) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto scroll-thin p-3 space-y-2">
        {!lines.length && <div className="text-center text-stone-400 py-16"><div className="text-4xl mb-2">🛒</div>Tap an item to add it</div>}
        {lines.map((l, k) => (
          <div key={k} className="flex items-center gap-3 rounded-2xl bg-stone-50 p-2.5">
            <div className="flex-1 min-w-0">
              <div className="font-semibold truncate">{nm(l)}</div>
              <div className="text-xs text-stone-500">{money(l.price)} {l.note && <span className="text-orange-600">· {l.note}</span>}</div>
              <button className="text-xs text-stone-400 hover:text-orange-600" onClick={() => setNoteFor(k)}>+ {t('Note')}</button>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => qty(k, -1)} className="w-8 h-8 rounded-full bg-white border grid place-items-center"><Icon name="minus" size={16} /></button>
              <span className="w-7 text-center font-bold">{l.qty}</span>
              <button onClick={() => qty(k, 1)} className="w-8 h-8 rounded-full bg-orange-500 text-white grid place-items-center"><Icon name="plus" size={16} /></button>
            </div>
            <div className="w-16 text-right font-bold">{money(l.price * l.qty)}</div>
          </div>
        ))}
      </div>
      <div className="p-4 border-t border-stone-100 space-y-2">
        <div className="flex justify-between text-stone-500"><span>{t('Subtotal')}</span><span>{money(subtotal)}</span></div>
        <div className="flex justify-between items-center text-stone-500">
          <span>{t('Discount')}</span>
          <div className="flex items-center gap-1">
            {[0, 5, 10, 20].map((p) => <button key={p} onClick={() => setDisc(p ? { type: '%', value: p } : null)} className={cls('px-2 py-1 rounded-lg text-xs font-semibold', (disc?.type === '%' && disc.value === p) || (!disc && !p) ? 'bg-ink text-white' : 'bg-stone-100')}>{p ? p + '%' : '0'}</button>)}
            <button onClick={() => { const v = prompt('Discount in $', String(disc?.type === '$' ? disc.value : '')); if (v !== null) setDisc(Number(v) > 0 ? { type: '$', value: Number(v) } : null); }} className={cls('px-2 py-1 rounded-lg text-xs font-semibold', disc?.type === '$' ? 'bg-ink text-white' : 'bg-stone-100')}>$</button>
            {discAmt > 0 && <span className="ml-1 text-red-600 font-semibold">-{money(discAmt)}</span>}
          </div>
        </div>
        <div className="flex justify-between items-end pt-1"><span className="font-bold text-lg">{t('Total')}</span><div className="text-right"><div className="text-2xl font-extrabold">{money(total)}</div><div className="text-xs text-stone-500">{riel(total * rate)}</div></div></div>
        <div className="grid grid-cols-4 gap-2 pt-1">
          <Btn kind="ghost" onClick={reset} disabled={!lines.length} title={t('Clear')}><Icon name="trash" size={18} /></Btn>
          <Btn kind="ghost" onClick={hold} disabled={!lines.length}>{t('Hold')}</Btn>
          <Btn className="col-span-2 text-base" onClick={() => setPaying(true)} disabled={!lines.length}>{t('Pay')} {money(total)}</Btn>
        </div>
      </div>
    </div>
  );

  return (
    <div className="lg:-m-7 -m-4 lg:h-[calc(100vh-4rem)] flex">
      <div className="flex-1 min-w-0 flex flex-col p-4 lg:p-6 pb-28 lg:pb-6">
        <div className="flex gap-2 mb-3">
          <div className="relative flex-1"><Icon name="search" size={18} className="absolute left-3 top-3 text-stone-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search')} className={inputCls + ' pl-10'} /></div>
          {openTickets.length > 0 && <OpenTickets orders={openTickets} />}
        </div>
        <div className="flex gap-2 overflow-x-auto scroll-thin pb-2 -mx-1 px-1">
          {[{ id: 'all', name: t('All'), emoji: '✨' } as any, ...cats].map((c) => (
            <button key={c.id} onClick={() => setCat(c.id)} className={cls('shrink-0 rounded-2xl px-4 py-2.5 font-semibold text-sm border transition', cat === c.id ? 'bg-ink text-white border-ink' : 'bg-white border-stone-200 text-stone-600')}>{c.emoji} {c.id === 'all' ? c.name : nm(c)}</button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto scroll-thin mt-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
            {shown.map((i) => {
              const c = catMap.get(i.category_id);
              const inCart = lines.filter((l) => l.item_id === i.id).reduce((s, l) => s + l.qty, 0);
              return (
                <button key={i.id} onClick={() => add(i)} className="relative text-left bg-white rounded-3xl border border-stone-100 shadow-card p-2.5 active:scale-[.97] transition hover:border-orange-200">
                  <Thumb photo={i.photo} emoji={c?.emoji} color={c?.color} className="w-full aspect-[4/3]" rounded="rounded-2xl" />
                  <div className="px-1 pt-2">
                    <div className="font-semibold leading-tight line-clamp-2 min-h-[2.5em]">{nm(i)}</div>
                    <div className="text-orange-600 font-extrabold mt-1">{money(i.price)}</div>
                  </div>
                  {inCart > 0 && <span className="absolute top-3 right-3 min-w-7 h-7 px-2 rounded-full bg-orange-500 text-white font-bold grid place-items-center shadow">{inCart}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <aside className={cls('bg-white border-l border-stone-100 w-full lg:w-[380px] shrink-0 fixed lg:static inset-0 z-40 lg:z-auto transition-transform', showCart ? 'translate-y-0' : 'translate-y-full lg:translate-y-0')}>{cart}</aside>

      {!showCart && lines.length > 0 && (
        <button onClick={() => setShowCart(true)} className="lg:hidden fixed bottom-4 inset-x-4 z-30 rounded-2xl bg-ink text-white px-5 py-4 flex items-center justify-between shadow-2xl">
          <span className="font-semibold">{count} {t('Items').toLowerCase()} · {t('Cart')}</span><span className="text-lg font-extrabold">{money(total)} →</span>
        </button>
      )}

      {paying && <PayModal total={total} onClose={() => setPaying(false)} onPay={pay} />}
      <Modal open={!!done} onClose={() => setDone(null)} title={`✅ ${t('Paid')} #${done?.no}`} footer={<><Btn kind="ghost" onClick={() => window.print()}><Icon name="print" size={18} />{t('Print receipt')}</Btn><Btn onClick={() => setDone(null)}>{t('New sale')}</Btn></>}>
        {done && <>
          {done.payment?.method === 'cash' && (done.payment.change_usd > 0 || done.payment.change_khr > 0) && (
            <div className="mb-4 rounded-2xl bg-green-50 text-green-800 p-4 text-center">
              <div className="text-sm">{t('Change')}</div>
              <div className="text-3xl font-extrabold">{done.payment.change_usd > 0 && money(done.payment.change_usd)}{done.payment.change_usd > 0 && done.payment.change_khr > 0 && ' + '}{done.payment.change_khr > 0 && riel(done.payment.change_khr)}</div>
            </div>
          )}
          <div className="print-area border rounded-xl"><Receipt order={done} /></div>
        </>}
      </Modal>
      <Modal open={noteFor !== null} onClose={() => setNoteFor(null)} title={t('Note')}>
        <div className="flex flex-wrap gap-2 mb-3">{['Less sugar', 'No sugar', 'Less ice', 'No ice', 'Extra shot', 'Hot'].map((n) => <button key={n} className="px-3 py-1.5 rounded-full bg-stone-100 text-sm" onClick={() => { setLines((ls) => ls.map((l, j) => (j === noteFor ? { ...l, note: l.note ? l.note + ', ' + n : n } : l))); }}>{n}</button>)}</div>
        <input autoFocus className={inputCls} value={noteFor !== null ? lines[noteFor]?.note || '' : ''} onChange={(e) => setLines((ls) => ls.map((l, j) => (j === noteFor ? { ...l, note: e.target.value } : l)))} onKeyDown={(e) => e.key === 'Enter' && setNoteFor(null)} />
      </Modal>
    </div>
  );

  function OpenTickets({ orders }: { orders: Order[] }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Btn kind="ghost" onClick={() => setOpen(true)}><Icon name="orders" size={18} />{orders.length}</Btn>
        <Modal open={open} onClose={() => setOpen(false)} title={t('Open') + ' ' + t('Orders').toLowerCase()}>
          <div className="space-y-2">
            {orders.map((o) => (
              <button key={o.id} onClick={() => { setOpen(false); router.push('/pos?order=' + o.id); }} className="w-full text-left rounded-2xl border border-stone-100 p-3 hover:bg-orange-50 flex items-center gap-3">
                <div className="flex-1"><div className="font-semibold">#{o.no} {o.source === 'mini' && <Pill tone="blue">Mini App</Pill>} {o.status === 'new' && <Pill tone="red">{t('New')}</Pill>}</div><div className="text-sm text-stone-500">{data.tables.find((x: any) => x.id === o.table_id)?.name || t('Take away')} · {o.lines.reduce((s, l) => s + l.qty, 0)} {t('Items').toLowerCase()}</div></div>
                <div className="font-bold">{money(o.total)}</div>
              </button>
            ))}
          </div>
        </Modal>
      </>
    );
  }
}

function PayModal({ total, onClose, onPay }: { total: number; onClose: () => void; onPay: (m: PayMethod, usd: number, khr: number) => void }) {
  const { t, money, riel, rate, shop } = useApp();
  const [method, setMethod] = useState<PayMethod>('cash');
  const [pUsd, setPUsd] = useState('');
  const [pKhr, setPKhr] = useState('');
  const [busy, setBusy] = useState(false);
  const received = (Number(pUsd) || 0) + (Number(pKhr) || 0) / rate;
  const left = r2(total - received);
  const change = Math.max(0, -left);
  const chUsd = Math.floor(change), chKhr = roundRiel((change - chUsd) * rate);
  const quickUsd = useMemo(() => Array.from(new Set([Math.ceil(total), 5, 10, 20, 50].filter((x) => x >= total))).sort((a, b) => a - b).slice(0, 4), [total]);
  const quickKhr = useMemo(() => Array.from(new Set([roundRiel(total * rate + 49), 10000, 20000, 50000, 100000].filter((x) => x >= total * rate - 1))).sort((a, b) => a - b).slice(0, 4), [total, rate]);
  const canPay = method !== 'cash' || received + 0.005 >= total || (!pUsd && !pKhr);

  const go = async () => {
    setBusy(true);
    // cash with nothing typed means exact amount
    if (method === 'cash' && !pUsd && !pKhr) await onPay('cash', total, 0);
    else await onPay(method, method === 'cash' ? Number(pUsd) || 0 : total, method === 'cash' ? Number(pKhr) || 0 : 0);
    setBusy(false);
  };

  const methods: { id: PayMethod; label: string; icon: string }[] = [
    { id: 'cash', label: t('Cash'), icon: '💵' }, { id: 'khqr', label: 'KHQR', icon: '📱' }, { id: 'aba', label: 'ABA', icon: '🏦' }, { id: 'card', label: 'Card', icon: '💳' },
  ];
  return (
    <Modal open onClose={onClose} title={`${t('Pay')} ${money(total)}`} footer={<><Btn kind="ghost" onClick={onClose}>{t('Cancel')}</Btn><Btn onClick={go} disabled={!canPay || busy} className="min-w-[140px]"><Icon name="check" size={18} />{t('Paid')}</Btn></>}>
      <div className="text-center mb-4"><div className="text-4xl font-extrabold">{money(total)}</div><div className="text-stone-500">{riel(total * rate)} · 1$ = {riel(rate)}</div></div>
      <div className="grid grid-cols-4 gap-2 mb-5">
        {methods.map((m) => <button key={m.id} onClick={() => setMethod(m.id)} className={cls('rounded-2xl border-2 py-3 text-sm font-semibold', method === m.id ? 'border-orange-500 bg-orange-50' : 'border-stone-100')}><div className="text-2xl">{m.icon}</div>{m.label}</button>)}
      </div>
      {method === 'cash' && (
        <div className="space-y-4">
          <div>
            <div className="text-sm font-medium text-stone-600 mb-1">{t('Received')} USD</div>
            <input inputMode="decimal" className={inputCls + ' text-lg font-bold'} value={pUsd} onChange={(e) => setPUsd(e.target.value)} placeholder="0.00" />
            <div className="flex gap-2 mt-2">{quickUsd.map((v) => <button key={v} onClick={() => setPUsd(String(v))} className="flex-1 rounded-xl bg-green-50 text-green-800 py-2 font-semibold">${v}</button>)}</div>
          </div>
          <div>
            <div className="text-sm font-medium text-stone-600 mb-1">{t('Received')} KHR (៛)</div>
            <input inputMode="numeric" className={inputCls + ' text-lg font-bold'} value={pKhr} onChange={(e) => setPKhr(e.target.value)} placeholder="0" />
            <div className="flex gap-2 mt-2">{quickKhr.map((v) => <button key={v} onClick={() => setPKhr(String(v))} className="flex-1 rounded-xl bg-sky-50 text-sky-800 py-2 font-semibold text-sm">{v.toLocaleString()}៛</button>)}</div>
          </div>
          {(pUsd || pKhr) && (left > 0.004
            ? <div className="rounded-2xl bg-red-50 text-red-700 p-3 text-center font-semibold">Still to pay: {money(left)} · {riel(roundRiel(left * rate))}</div>
            : <div className="rounded-2xl bg-green-50 text-green-800 p-3 text-center"><div className="text-sm">{t('Change')}</div><div className="text-2xl font-extrabold">{money(change)}</div><div className="text-sm">= {chUsd > 0 ? `$${chUsd} + ` : ''}{riel(chKhr)} · or {riel(roundRiel(change * rate))}</div></div>)}
          {!pUsd && !pKhr && <p className="text-sm text-stone-400 text-center">Leave empty for exact amount.</p>}
        </div>
      )}
      {method === 'khqr' && <div><Khqr amount={total} settings={shop!.settings} shopName={shop!.name} /><p className="text-center text-sm text-stone-500 mt-3">{t('Scan to pay')} — check the payment in your bank app, then tap {t('Paid')}.</p></div>}
      {(method === 'aba' || method === 'card') && <p className="text-center text-stone-500 py-6">Take the payment on your {method === 'aba' ? 'ABA app / ABA PayWay' : 'card terminal'}, then tap {t('Paid')}.</p>}
    </Modal>
  );
}
