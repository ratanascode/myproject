'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '@/lib/store';
import Icon from '@/components/Icon';
import { Card, Thumb } from '@/components/ui';
import { addDays, fmtDate, r2, sum, today } from '@/lib/utils';
import { bestSellers, expensesIn, paidOn } from '@/lib/report';
import type { Ingredient, Order } from '@/lib/types';

export default function Dashboard() {
  const { data, shop, t, money, nm, lang } = useApp();
  const d = today();
  const m0 = d.slice(0, 8) + '01';
  const orders = data.orders as Order[];

  const s = useMemo(() => {
    const todayO = paidOn(orders, d, d);
    const monthO = paidOn(orders, m0, d);
    const incToday = r2(sum(todayO, (o) => o.total));
    const incMonth = r2(sum(monthO, (o) => o.total));
    const expMonth = r2(sum(expensesIn(data.expenses, m0, d), (e) => e.amount));
    const series = Array.from({ length: 30 }, (_, i) => {
      const day = addDays(d, i - 29);
      return { day: day.slice(8, 10) + '/' + day.slice(5, 7), income: r2(sum(paidOn(orders, day, day), (o) => o.total)), expense: r2(sum(expensesIn(data.expenses, day, day), (e) => e.amount)) };
    });
    return { incToday, incMonth, expMonth, profit: r2(incMonth - expMonth), countToday: todayO.length, series, best: bestSellers(monthO, 5) };
  }, [orders, data.expenses, data.items, d, m0]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const low = (data.ingredients as Ingredient[]).filter((g) => g.qty <= g.min);
  const items = new Map(data.items.map((i: any) => [i.id, i]));
  const cats = new Map(data.categories.map((c: any) => [c.id, c]));

  const kpis = [
    { label: 'Income today', value: money(s.incToday), icon: 'money', bg: 'from-orange-500 to-orange-700' },
    { label: 'Income this month', value: money(s.incMonth), icon: 'trend', bg: 'from-sky-500 to-sky-700' },
    { label: 'Expenses this month', value: money(s.expMonth), icon: 'wallet', bg: 'from-rose-500 to-rose-700' },
    { label: 'Profit this month', value: money(s.profit), icon: 'piggy', bg: 'from-amber-500 to-amber-700' },
  ];
  const records = [
    ['Menu categories', data.categories.length, 'tag', '/categories'], ['Menu items', data.items.length, 'cup', '/items'],
    ['Tables', data.tables.length, 'table', '/tables'], ['Ingredient stock', data.ingredients.length, 'box', '/stock'],
    ['Staff', data.staff.length, 'staff', '/staff'], ['Staff attendance', data.attendance.filter((a: any) => a.date === d).length, 'clock', '/attendance'],
  ] as const;

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-r from-orange-500 via-orange-500 to-pink-500 text-white p-6 sm:p-7 shadow-lg">
        <div className="absolute -right-10 -top-16 w-64 h-64 rounded-full bg-white/10" /><div className="absolute right-40 -bottom-24 w-56 h-56 rounded-full bg-white/10" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div>
            <div className="text-white/90">{t(greet)} 👋</div>
            <div className="text-3xl font-extrabold mt-1">{lang === 'km' && shop!.settings.name_km ? shop!.settings.name_km : shop!.name}</div>
            <div className="text-white/80 text-sm mt-1">{t('Today is')} {fmtDate(d)}</div>
            <Link href="/pos" className="mt-4 inline-flex items-center gap-2 bg-white text-orange-700 font-bold rounded-full px-5 py-2.5 shadow"><Icon name="pos" size={18} />{t('Open POS')}</Link>
          </div>
          <div className="rounded-2xl bg-white/20 backdrop-blur px-5 py-4 min-w-[220px]">
            <div className="text-sm text-white/85">{t('Income today')}</div>
            <div className="text-3xl font-extrabold">{money(s.incToday)}</div>
            <div className="text-xs text-white/80 mt-1">{s.countToday} {t('Orders').toLowerCase()} · {t('Income this month')}: {money(s.incMonth)}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div key={k.label} className={`rounded-3xl bg-gradient-to-br ${k.bg} text-white p-5 shadow-md flex items-center gap-4`}>
            <div className="w-12 h-12 shrink-0 rounded-2xl bg-white/20 grid place-items-center"><Icon name={k.icon} size={24} /></div>
            <div className="min-w-0"><div className="text-sm text-white/85 leading-tight">{t(k.label)}</div><div className="text-2xl font-extrabold truncate">{k.value}</div></div>
          </div>
        ))}
      </div>

      <div className="grid xl:grid-cols-3 gap-5">
        <Card className="xl:col-span-2 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-lg">{t('Last 30 days')}</h2>
            <div className="flex gap-4 text-sm text-stone-500"><span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-orange-500" />{t('Income')}</span><span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full bg-yellow-500" />{t('Expense')}</span></div>
          </div>
          <div className="h-72">
            <ResponsiveContainer>
              <AreaChart data={s.series} margin={{ left: -15, right: 5, top: 5 }}>
                <defs><linearGradient id="gi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f97316" stopOpacity={0.25} /><stop offset="1" stopColor="#f97316" stopOpacity={0.03} /></linearGradient></defs>
                <CartesianGrid stroke="#f1ece6" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#78716c' }} tickLine={false} axisLine={{ stroke: '#e7e5e4' }} interval={2} />
                <YAxis tick={{ fontSize: 12, fill: '#78716c' }} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v: any) => money(Number(v))} contentStyle={{ borderRadius: 12, border: '1px solid #eee' }} />
                <Area type="monotone" dataKey="income" name={t('Income')} stroke="#ea580c" strokeWidth={2} fill="url(#gi)" />
                <Area type="monotone" dataKey="expense" name={t('Expense')} stroke="#eab308" strokeWidth={2} fill="#eab308" fillOpacity={0.08} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-bold text-lg mb-2">{t('Records')}</h2>
          <div className="divide-y divide-stone-100">
            {records.map(([l, n, ic, href]) => (
              <Link key={l} href={href} className="flex items-center gap-3 py-2.5 text-stone-700 hover:text-orange-600"><Icon name={ic} size={18} /><span className="flex-1">{t(l)}</span><b>{n}</b></Link>
            ))}
          </div>
          <div className="mt-4">
            <div className="flex items-center gap-2 text-red-600 font-bold"><Icon name="alert" size={18} />{t('Low stock')}</div>
            {low.length ? (
              <ul className="mt-2 space-y-1.5">{low.map((g) => <li key={g.id} className="flex justify-between text-sm"><span>{g.name}</span><span className="text-red-600 font-semibold">{g.qty} {g.unit}</span></li>)}</ul>
            ) : <p className="text-sm text-stone-400 mt-1">All good ✓</p>}
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="font-bold text-lg mb-3">{t('Best sellers')} · {t('This month')}</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {s.best.map((b, i) => {
            const it: any = items.get(b.item_id); const c: any = cats.get(it?.category_id);
            return (
              <div key={b.item_id} className="flex items-center gap-3 rounded-2xl bg-stone-50 p-3">
                <div className="relative"><Thumb photo={it?.photo} emoji={c?.emoji} color={c?.color} /><span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-ink text-white text-[11px] font-bold grid place-items-center">{i + 1}</span></div>
                <div className="min-w-0"><div className="font-semibold truncate">{nm(b)}</div><div className="text-xs text-stone-500">{b.qty} sold · {money(b.sales)}</div></div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
