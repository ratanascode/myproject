'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/lib/store';
import Icon from '@/components/Icon';
import Receipt from '@/components/Receipt';
import { Btn, Card, Empty, Modal, PageHead, Pill, inputCls } from '@/components/ui';
import { cls, dayOf, fmtTime, r2, sum, today } from '@/lib/utils';
import type { Order } from '@/lib/types';

const TONE = { new: 'red', open: 'orange', paid: 'green', void: 'stone' } as const;

export default function Orders() {
  const { data, t, money, put, nm } = useApp();
  const router = useRouter();
  const [tab, setTab] = useState<'live' | 'paid' | 'void'>('live');
  const [day, setDay] = useState(today());
  const [view, setView] = useState<Order | null>(null);
  const all = data.orders as Order[];
  const tables = new Map(data.tables.map((x: any) => [x.id, x.name]));

  const rows = all
    .filter((o) => (tab === 'live' ? o.status === 'new' || o.status === 'open' : o.status === tab && dayOf(o.paid_at || o.created_at) === day))
    .sort((a, b) => (b.paid_at || b.created_at).localeCompare(a.paid_at || a.created_at));
  const counts = { live: all.filter((o) => o.status === 'new' || o.status === 'open').length };

  const voidIt = async (o: Order) => {
    const reason = prompt('Reason for voiding this order?');
    if (reason === null) return;
    await put('orders', { ...o, status: 'void', void_reason: reason || 'Voided' });
    setView(null);
  };

  return (
    <div>
      <PageHead title={t('Orders')}>
        <div className="inline-flex rounded-xl bg-white border border-stone-200 p-1 text-sm font-semibold">
          {(['live', 'paid', 'void'] as const).map((k) => <button key={k} onClick={() => setTab(k)} className={cls('px-4 py-2 rounded-lg', tab === k ? 'bg-ink text-white' : 'text-stone-500')}>{k === 'live' ? `${t('Open')} (${counts.live})` : k === 'paid' ? t('Paid') : t('Void')}</button>)}
        </div>
        {tab !== 'live' && <input type="date" className={inputCls + ' w-auto'} value={day} onChange={(e) => setDay(e.target.value)} />}
      </PageHead>

      {tab !== 'live' && <p className="text-stone-500 mb-3">{rows.length} {t('Orders').toLowerCase()} · {money(r2(sum(rows, (o) => o.total)))}</p>}

      {!rows.length ? <Card><Empty>No orders.</Empty></Card> : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {rows.map((o) => (
            <Card key={o.id} className={cls('p-4 cursor-pointer hover:-translate-y-0.5 transition', o.status === 'new' && 'ring-2 ring-pink-400')}>
              <div onClick={() => setView(o)}>
                <div className="flex items-center justify-between">
                  <div className="font-bold text-lg">#{o.no}</div>
                  <div className="flex gap-1">{o.source === 'mini' && <Pill tone="blue">Mini App</Pill>}<Pill tone={TONE[o.status]}>{t(o.status === 'new' ? 'New' : o.status === 'open' ? 'Open' : o.status === 'paid' ? 'Paid' : 'Void')}</Pill></div>
                </div>
                <div className="text-sm text-stone-500">{fmtTime(o.paid_at || o.created_at)} · {o.table_id ? tables.get(o.table_id) : t('Take away')}{o.customer_name ? ' · ' + o.customer_name : ''}{o.staff_name ? ' · ' + o.staff_name : ''}</div>
                <ul className="mt-2 text-sm space-y-0.5">
                  {o.lines.slice(0, 4).map((l, i) => <li key={i} className="flex justify-between"><span>{l.qty} × {nm(l)}{l.note && <span className="text-orange-600"> ({l.note})</span>}</span><span>{money(l.price * l.qty)}</span></li>)}
                  {o.lines.length > 4 && <li className="text-stone-400">+{o.lines.length - 4} more</li>}
                </ul>
                {o.customer_note && <div className="mt-2 text-sm rounded-lg bg-amber-50 text-amber-800 px-2 py-1">📝 {o.customer_note}</div>}
                <div className="mt-3 flex items-center justify-between"><span className="text-stone-500 text-sm">{o.payment?.method?.toUpperCase()}</span><span className="text-xl font-extrabold">{money(o.total)}</span></div>
              </div>
              {(o.status === 'new' || o.status === 'open') && (
                <div className="grid grid-cols-2 gap-2 mt-3">
                  {o.status === 'new' ? <Btn kind="dark" onClick={() => put('orders', { ...o, status: 'open' })}><Icon name="check" size={18} />{t('Accept')}</Btn> : <Btn kind="ghost" onClick={() => setView(o)}>{t('Print')}</Btn>}
                  <Btn onClick={() => router.push('/pos?order=' + o.id)}>{t('Pay')}</Btn>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!view} onClose={() => setView(null)} title={`#${view?.no}`} footer={view && <>
        {view.status !== 'void' && <Btn kind="danger" onClick={() => voidIt(view)}>{t('Void')}</Btn>}
        <Btn kind="ghost" onClick={() => window.print()}><Icon name="print" size={18} />{t('Print')}</Btn>
        {view.status !== 'paid' && view.status !== 'void' && <Btn onClick={() => router.push('/pos?order=' + view.id)}>{t('Pay')}</Btn>}
      </>}>
        {view && <>
          {view.status === 'void' && <p className="mb-3 rounded-xl bg-red-50 text-red-700 p-3 text-sm">Voided: {view.void_reason}</p>}
          <div className="print-area border rounded-xl"><Receipt order={view} /></div>
        </>}
      </Modal>
    </div>
  );
}
