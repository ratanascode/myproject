'use client';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '@/lib/store';
import Icon from '@/components/Icon';
import { Btn, Card, PageHead, inputCls } from '@/components/ui';
import { bestSellers, cogs, expensesIn, group, paidOn } from '@/lib/report';
import { addDays, cls, dayOf, fmtDate, r2, sum, today } from '@/lib/utils';
import type { Order } from '@/lib/types';

type By = 'day' | 'month' | 'year';

export default function Reports() {
  const { data, t, money, nm, shop } = useApp();
  const d = today();
  const presets: Record<string, [string, string, By]> = {
    'Today': [d, d, 'day'], 'Yesterday': [addDays(d, -1), addDays(d, -1), 'day'], 'Last 7 days': [addDays(d, -6), d, 'day'],
    'This month': [d.slice(0, 8) + '01', d, 'day'], 'This year': [d.slice(0, 5) + '01-01', d, 'month'],
  };
  const [from, setFrom] = useState(d.slice(0, 8) + '01');
  const [to, setTo] = useState(d);
  const [by, setBy] = useState<By>('day');

  const r = useMemo(() => {
    const orders = paidOn(data.orders as Order[], from, to);
    const ex = expensesIn(data.expenses, from, to);
    const key = (s: string) => (by === 'day' ? s.slice(0, 10) : by === 'month' ? s.slice(0, 7) : s.slice(0, 4));
    const inc = group(orders, (o) => key(dayOf(o.paid_at || o.created_at)), (o) => o.total);
    const exp = group(ex, (e) => key(e.date), (e) => e.amount);
    const keys = Array.from(new Set([...Array.from(inc.keys()), ...Array.from(exp.keys())])).sort();
    const periods = keys.map((k) => ({ k, income: r2(inc.get(k) || 0), expense: r2(exp.get(k) || 0), profit: r2((inc.get(k) || 0) - (exp.get(k) || 0)), orders: orders.filter((o) => key(dayOf(o.paid_at || o.created_at)) === k).length }));
    const methods = Array.from(group(orders, (o) => o.payment?.method || 'cash', (o) => o.total)).map(([m, v]) => ({ m, v: r2(v), n: orders.filter((o) => (o.payment?.method || 'cash') === m).length })).sort((a, b) => b.v - a.v);
    const staff = Array.from(group(orders, (o) => o.staff_name || '—', (o) => o.total)).map(([m, v]) => ({ m, v: r2(v), n: orders.filter((o) => (o.staff_name || '—') === m).length })).sort((a, b) => b.v - a.v);
    const costs = new Map(data.items.map((i: any) => [i.id, i.cost || 0]));
    const items = bestSellers(orders, 999).map((b) => ({ ...b, cost: r2((costs.get(b.item_id) || 0) * b.qty) }));
    const income = r2(sum(orders, (o) => o.total)), expense = r2(sum(ex, (e) => e.amount));
    const expCats = Array.from(group(ex, (e) => e.category, (e) => e.amount)).map(([c, v]) => ({ c, v: r2(v) })).sort((a, b) => b.v - a.v);
    return { orders, income, expense, profit: r2(income - expense), discounts: r2(sum(orders, (o) => o.discount_amt)), cogs: cogs(orders, data.items), periods, methods, staff, items, expCats };
  }, [data.orders, data.expenses, data.items, from, to, by]);

  const label = (k: string) => (by === 'day' ? fmtDate(k) : k);

  async function excel() {
    const X = await import('xlsx');
    const wb = X.utils.book_new();
    const add = (name: string, rows: any[]) => X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rows), name);
    add('Summary', [{ From: from, To: to, Income: r.income, Expenses: r.expense, Profit: r.profit, Orders: r.orders.length, Discounts: r.discounts, 'Cost of goods': r.cogs }]);
    add('By period', r.periods.map((p) => ({ Period: p.k, Orders: p.orders, Income: p.income, Expenses: p.expense, Profit: p.profit })));
    add('By payment', r.methods.map((m) => ({ Method: m.m, Orders: m.n, Amount: m.v })));
    add('By item', r.items.map((i) => ({ Item: i.name, Qty: i.qty, Sales: i.sales, Cost: i.cost, Margin: r2(i.sales - i.cost) })));
    add('By staff', r.staff.map((s) => ({ Staff: s.m, Orders: s.n, Sales: s.v })));
    add('Expenses', expensesIn(data.expenses, from, to).map((e) => ({ Date: e.date, Category: e.category, Note: e.note, Method: e.method, Amount: e.amount })));
    add('Orders', r.orders.map((o) => ({ No: o.no, Date: dayOf(o.paid_at || o.created_at), Items: o.lines.map((l) => `${l.qty}x ${l.name}`).join(', '), Subtotal: o.subtotal, Discount: o.discount_amt, Total: o.total, Method: o.payment?.method, Staff: o.staff_name })));
    X.writeFile(wb, `report_${from}_${to}.xlsx`);
  }

  const T = ({ title, head, rows }: { title: string; head: string[]; rows: React.ReactNode[][] }) => (
    <Card className="overflow-hidden break-inside-avoid">
      <div className="px-5 pt-4 pb-2 font-bold">{title}</div>
      <table className="w-full text-sm">
        <thead><tr className="text-stone-500 bg-stone-50">{head.map((h, i) => <th key={h} className={cls('px-5 py-2 font-semibold', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-stone-100">{rows.map((rw, i) => <tr key={i}>{rw.map((c, j) => <td key={j} className={cls('px-5 py-2', j ? 'text-right' : '')}>{c}</td>)}</tr>)}</tbody>
      </table>
    </Card>
  );

  return (
    <div className="print-area">
      <PageHead title={t('Reports')} sub={`${shop!.name} · ${fmtDate(from)} – ${fmtDate(to)}`}>
        <div className="no-print flex flex-wrap gap-2">
          <Btn kind="ghost" onClick={() => window.print()}><Icon name="print" size={18} />{t('Print')}</Btn>
          <Btn onClick={excel}><Icon name="download" size={18} />{t('Download Excel')}</Btn>
        </div>
      </PageHead>

      <Card className="p-4 mb-5 no-print">
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(presets).map(([k, [f, tt, b]]) => <button key={k} onClick={() => { setFrom(f); setTo(tt); setBy(b); }} className={cls('px-3 py-2 rounded-xl text-sm font-semibold', from === f && to === tt ? 'bg-ink text-white' : 'bg-stone-100')}>{t(k)}</button>)}
          <div className="flex items-center gap-2 ml-auto">
            <input type="date" className={inputCls + ' w-auto py-2'} value={from} onChange={(e) => setFrom(e.target.value)} />–
            <input type="date" className={inputCls + ' w-auto py-2'} value={to} onChange={(e) => setTo(e.target.value)} />
            <select className={inputCls + ' w-auto py-2'} value={by} onChange={(e) => setBy(e.target.value as By)}><option value="day">{t('By day')}</option><option value="month">{t('By month')}</option><option value="year">{t('By year')}</option></select>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        {[['Income', r.income, 'text-orange-600'], ['Expenses', r.expense, 'text-rose-600'], ['Profit', r.profit, r.profit >= 0 ? 'text-green-600' : 'text-red-600'], ['Orders count', r.orders.length, '']].map(([l, v, c]) => (
          <Card key={l as string} className="p-5"><div className="text-sm text-stone-500">{t(l as string)}</div><div className={cls('text-2xl font-extrabold', c as string)}>{l === 'Orders count' ? v : money(v as number)}</div></Card>
        ))}
      </div>
      <p className="text-sm text-stone-500 mb-5">Discounts given: <b>{money(r.discounts)}</b> · Cost of goods sold (from item costs): <b>{money(r.cogs)}</b> · Gross margin: <b>{money(r2(r.income - r.cogs))}</b></p>

      <Card className="p-5 mb-5 break-inside-avoid">
        <div className="h-72">
          <ResponsiveContainer>
            <BarChart data={r.periods.map((p) => ({ ...p, k: by === 'day' ? p.k.slice(8, 10) + '/' + p.k.slice(5, 7) : p.k }))} margin={{ left: -10 }}>
              <CartesianGrid stroke="#f1ece6" vertical={false} />
              <XAxis dataKey="k" tick={{ fontSize: 12 }} tickLine={false} />
              <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v: any) => money(Number(v))} />
              <Legend />
              <Bar dataKey="income" name={t('Income')} fill="#f97316" radius={[6, 6, 0, 0]} />
              <Bar dataKey="expense" name={t('Expense')} fill="#eab308" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid lg:grid-cols-2 gap-5">
        <T title={t(by === 'day' ? 'By day' : by === 'month' ? 'By month' : 'By year')} head={[t('Date'), t('Orders'), t('Income'), t('Expense'), t('Profit')]} rows={r.periods.map((p) => [label(p.k), p.orders, money(p.income), money(p.expense), <b key="p" className={p.profit < 0 ? 'text-red-600' : ''}>{money(p.profit)}</b>])} />
        <div className="space-y-5">
          <T title={t('By payment method')} head={[t('Method'), t('Orders'), t('Amount')]} rows={r.methods.map((m) => [m.m.toUpperCase(), m.n, money(m.v)])} />
          <T title={t('By staff')} head={[t('Staff'), t('Orders'), t('Sales')]} rows={r.staff.map((s) => [s.m, s.n, money(s.v)])} />
          <T title={t('Expenses')} head={[t('Category'), t('Amount')]} rows={r.expCats.map((e) => [e.c, money(e.v)])} />
        </div>
        <div className="lg:col-span-2"><T title={t('By item')} head={[t('Name'), t('Qty'), t('Sales'), t('Cost'), 'Margin']} rows={r.items.map((i) => [nm(i), i.qty, money(i.sales), i.cost ? money(i.cost) : '—', money(r2(i.sales - i.cost))])} /></div>
      </div>
    </div>
  );
}
