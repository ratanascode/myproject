'use client';
import { useApp } from '@/lib/store';
import { fmtDate, fmtTime, khr, usd } from '@/lib/utils';
import type { Order } from '@/lib/types';

/** 80 mm thermal-printer receipt. Wrap in .print-area to print only this. */
export default function Receipt({ order }: { order: Order }) {
  const { shop, data } = useApp();
  const s = shop!.settings;
  const table = data.tables.find((x: any) => x.id === order.table_id);
  const p = order.payment;
  const row = (a: React.ReactNode, b: React.ReactNode, bold = false) => <div className={'flex justify-between ' + (bold ? 'font-bold' : '')}><span>{a}</span><span>{b}</span></div>;
  return (
    <div className="receipt mx-auto bg-white p-3">
      <div className="text-center">
        <div className="font-bold text-base">{shop!.name}</div>
        {s.name_km && <div>{s.name_km}</div>}
        {s.address && <div>{s.address}</div>}
        {s.phone && <div>Tel: {s.phone}</div>}
      </div>
      <div className="border-t border-dashed border-black my-2" />
      {row(`#${order.no}`, `${fmtDate(order.paid_at || order.created_at)} ${fmtTime(order.paid_at || order.created_at)}`)}
      {row(order.type === 'dine' ? `Dine in${table ? ' · ' + table.name : ''}` : 'Take away', order.staff_name || '')}
      <div className="border-t border-dashed border-black my-2" />
      {order.lines.map((l, i) => (
        <div key={i}>
          {row(`${l.qty} × ${l.name}`, usd(l.price * l.qty))}
          {l.note && <div className="pl-3 italic">- {l.note}</div>}
        </div>
      ))}
      <div className="border-t border-dashed border-black my-2" />
      {row('Subtotal', usd(order.subtotal))}
      {order.discount_amt > 0 && row(`Discount${order.discount?.type === '%' ? ` ${order.discount.value}%` : ''}`, '-' + usd(order.discount_amt))}
      {row('TOTAL', usd(order.total), true)}
      {row('', khr(order.total * (p?.rate || s.rate || 4100)))}
      {p && (
        <>
          <div className="border-t border-dashed border-black my-2" />
          {row('Paid by', p.method.toUpperCase())}
          {p.method === 'cash' && <>
            {p.paid_usd > 0 && row('Received USD', usd(p.paid_usd))}
            {p.paid_khr > 0 && row('Received KHR', khr(p.paid_khr))}
            {(p.change_usd > 0 || p.change_khr > 0) && row('Change', `${p.change_usd > 0 ? usd(p.change_usd) : ''}${p.change_usd > 0 && p.change_khr > 0 ? ' + ' : ''}${p.change_khr > 0 ? khr(p.change_khr) : ''}`)}
          </>}
          {row('Rate', `1$ = ${khr(p.rate)}`)}
        </>
      )}
      <div className="border-t border-dashed border-black my-2" />
      <div className="text-center">{s.receipt_footer || 'Thank you!'}</div>
    </div>
  );
}
