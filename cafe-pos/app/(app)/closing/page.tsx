'use client';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { uid } from '@/lib/db';
import Icon from '@/components/Icon';
import { Btn, Card, Field, Modal, PageHead, Pill, inputCls } from '@/components/ui';
import { bestSellers, expensesIn, paidOn } from '@/lib/report';
import { cls, fmtDate, fmtTime, r2, sum, today } from '@/lib/utils';
import type { Closing, Order } from '@/lib/types';

const USD_NOTES = [100, 50, 20, 10, 5, 1];
const KHR_NOTES = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 100];

export default function ClosingPage() {
  const { data, t, money, riel, rate, put, me } = useApp();
  const [day, setDay] = useState(today());
  const [float, setFloat] = useState('20');
  const [cu, setCu] = useState<Record<number, string>>({});
  const [ck, setCk] = useState<Record<number, string>>({});
  const [note, setNote] = useState('');
  const [view, setView] = useState<Closing | null>(null);

  const z = useMemo(() => {
    const all = (data.orders as Order[]).filter((o) => (o.paid_at || o.created_at).slice(0, 10) <= day);
    const paid = paidOn(all, day, day);
    const voids = (data.orders as Order[]).filter((o) => o.status === 'void' && (o.paid_at || o.created_at) && new Date(o.paid_at || o.created_at).toDateString() === new Date(day + 'T00:00').toDateString()).length;
    const by: Record<string, number> = {};
    for (const o of paid) by[o.payment?.method || 'cash'] = r2((by[o.payment?.method || 'cash'] || 0) + o.total);
    const cashExp = r2(sum(expensesIn(data.expenses, day, day).filter((e) => (e.method || 'cash') === 'cash'), (e) => e.amount));
    return { orders: paid.length, gross: r2(sum(paid, (o) => o.subtotal)), discounts: r2(sum(paid, (o) => o.discount_amt)), net: r2(sum(paid, (o) => o.total)), voids, by_method: by, cash_expenses: cashExp, best: bestSellers(paid, 5) };
  }, [data.orders, data.expenses, day]);

  const countedUsd = sum(USD_NOTES, (n) => n * (Number(cu[n]) || 0));
  const countedKhr = sum(KHR_NOTES, (n) => n * (Number(ck[n]) || 0));
  const countedTotal = r2(countedUsd + countedKhr / rate);
  const expected = r2((Number(float) || 0) + (z.by_method.cash || 0) - z.cash_expenses);
  const diff = r2(countedTotal - expected);
  const history = (data.closings as Closing[]).slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
  const already = history.find((c) => c.date === day);

  const close = async () => {
    const c: Closing = { id: uid(), date: day, created_at: new Date().toISOString(), staff_name: me?.name, opening_float: Number(float) || 0, counted_usd: countedUsd, counted_khr: countedKhr, rate, expected_cash: expected, counted_total: countedTotal, diff, note, z: { orders: z.orders, gross: z.gross, discounts: z.discounts, net: z.net, voids: z.voids, by_method: z.by_method, cash_expenses: z.cash_expenses } };
    await put('closings', c);
    setView(c); setCu({}); setCk({}); setNote('');
  };

  const NoteGrid = ({ notes, val, set, fmt }: { notes: number[]; val: Record<number, string>; set: (v: Record<number, string>) => void; fmt: (n: number) => string }) => (
    <div className="grid grid-cols-3 gap-2">
      {notes.map((n) => (
        <label key={n} className="rounded-xl border border-stone-200 p-2 flex items-center gap-2">
          <span className="text-xs font-semibold text-stone-500 w-16 shrink-0">{fmt(n)}</span>
          <input inputMode="numeric" className="w-full outline-none font-bold text-right" placeholder="0" value={val[n] || ''} onChange={(e) => set({ ...val, [n]: e.target.value.replace(/\D/g, '') })} />
        </label>
      ))}
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHead title={t('Day closing')} sub="Count the drawer, see at once if cash is over or short, and keep a Z-report.">
        <input type="date" className={inputCls + ' w-auto'} value={day} onChange={(e) => setDay(e.target.value)} />
      </PageHead>
      {already && <p className="rounded-2xl bg-amber-50 text-amber-800 p-3 text-sm">This day was already closed at {fmtTime(already.created_at)} by {already.staff_name}. <button className="underline font-semibold" onClick={() => setView(already)}>See Z-report</button></p>}

      <div className="grid xl:grid-cols-3 gap-5">
        <Card className="p-5 xl:col-span-2 space-y-5">
          <Field label={t('Opening float') + ' ($)'} hint="Cash put in the drawer at opening"><input inputMode="decimal" className={inputCls + ' max-w-[200px]'} value={float} onChange={(e) => setFloat(e.target.value)} /></Field>
          <div><div className="font-semibold mb-2">💵 USD — {t('Counted')}: {money(countedUsd)}</div><NoteGrid notes={USD_NOTES} val={cu} set={setCu} fmt={(n) => '$' + n} /></div>
          <div><div className="font-semibold mb-2">🇰🇭 KHR — {t('Counted')}: {riel(countedKhr)}</div><NoteGrid notes={KHR_NOTES} val={ck} set={setCk} fmt={(n) => n.toLocaleString() + '៛'} /></div>
          <Field label={t('Note')}><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </Card>

        <div className="space-y-5">
          <Card className="p-5 space-y-2">
            <div className="flex justify-between"><span className="text-stone-500">{t('Opening float')}</span><b>{money(Number(float) || 0)}</b></div>
            <div className="flex justify-between"><span className="text-stone-500">+ {t('Cash')} {t('Sales').toLowerCase()}</span><b>{money(z.by_method.cash || 0)}</b></div>
            <div className="flex justify-between"><span className="text-stone-500">− {t('Cash')} {t('Expenses').toLowerCase()}</span><b>{money(z.cash_expenses)}</b></div>
            <div className="flex justify-between border-t pt-2"><span>{t('Expected cash')}</span><b>{money(expected)}</b></div>
            <div className="flex justify-between"><span>{t('Counted')}</span><b>{money(countedTotal)}</b></div>
            <div className={cls('rounded-2xl p-4 text-center mt-2', Math.abs(diff) < 0.01 ? 'bg-green-50 text-green-800' : diff > 0 ? 'bg-sky-50 text-sky-800' : 'bg-red-50 text-red-700')}>
              <div className="text-sm font-semibold">{Math.abs(diff) < 0.01 ? t('Balanced') : diff > 0 ? t('Over') : t('Short')}</div>
              <div className="text-3xl font-extrabold">{diff > 0 ? '+' : ''}{money(diff)}</div>
              <div className="text-xs">{riel(diff * rate)}</div>
            </div>
            <Btn className="w-full mt-2" onClick={close}><Icon name="safe" size={18} />{t('Close the day')}</Btn>
          </Card>
          <Card className="p-5 text-sm space-y-1.5">
            <div className="font-bold text-base mb-1">Z-report · {fmtDate(day)}</div>
            <div className="flex justify-between"><span>{t('Orders')}</span><b>{z.orders}</b></div>
            <div className="flex justify-between"><span>Gross</span><b>{money(z.gross)}</b></div>
            <div className="flex justify-between"><span>{t('Discount')}</span><b>-{money(z.discounts)}</b></div>
            <div className="flex justify-between"><span>Net</span><b>{money(z.net)}</b></div>
            {Object.entries(z.by_method).map(([m, v]) => <div key={m} className="flex justify-between pl-3 text-stone-500"><span>{m.toUpperCase()}</span><span>{money(v)}</span></div>)}
            <div className="flex justify-between"><span>{t('Void')}</span><b>{z.voids}</b></div>
          </Card>
        </div>
      </div>

      <Card className="overflow-x-auto">
        <div className="p-4 font-bold">History</div>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-stone-500 bg-stone-50"><th className="px-4 py-2">{t('Date')}</th><th className="px-4 py-2">By</th><th className="px-4 py-2">Net</th><th className="px-4 py-2">{t('Expected cash')}</th><th className="px-4 py-2">{t('Counted')}</th><th className="px-4 py-2">±</th><th /></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {history.map((c) => <tr key={c.id}><td className="px-4 py-2">{fmtDate(c.date)}</td><td className="px-4 py-2">{c.staff_name}</td><td className="px-4 py-2">{money(c.z.net)}</td><td className="px-4 py-2">{money(c.expected_cash)}</td><td className="px-4 py-2">{money(c.counted_total)}</td><td className="px-4 py-2">{Math.abs(c.diff) < 0.01 ? <Pill tone="green">OK</Pill> : <Pill tone={c.diff > 0 ? 'blue' : 'red'}>{c.diff > 0 ? '+' : ''}{money(c.diff)}</Pill>}</td><td className="px-4 py-2 text-right"><button className="text-orange-600 font-semibold" onClick={() => setView(c)}>Z-report</button></td></tr>)}
            {!history.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-stone-400">No closings yet.</td></tr>}
          </tbody>
        </table>
      </Card>

      <Modal open={!!view} onClose={() => setView(null)} title="Z-report" footer={<Btn onClick={() => window.print()}><Icon name="print" size={18} />{t('Print')}</Btn>}>
        {view && <ZReport c={view} />}
      </Modal>
    </div>
  );
}

function ZReport({ c }: { c: Closing }) {
  const { shop, money, riel } = useApp();
  const row = (a: string, b: string) => <div className="flex justify-between"><span>{a}</span><span>{b}</span></div>;
  return (
    <div className="print-area border rounded-xl"><div className="receipt mx-auto p-3">
      <div className="text-center font-bold text-base">{shop!.name}</div>
      <div className="text-center">Z-REPORT · {fmtDate(c.date)}</div>
      <div className="text-center">Closed {fmtTime(c.created_at)} by {c.staff_name}</div>
      <div className="border-t border-dashed border-black my-2" />
      {row('Orders', String(c.z.orders))}{row('Gross sales', money(c.z.gross))}{row('Discounts', '-' + money(c.z.discounts))}{row('NET SALES', money(c.z.net))}{row('Voided orders', String(c.z.voids))}
      <div className="border-t border-dashed border-black my-2" />
      {Object.entries(c.z.by_method).map(([m, v]) => <div key={m}>{row(m.toUpperCase(), money(v))}</div>)}
      <div className="border-t border-dashed border-black my-2" />
      {row('Opening float', money(c.opening_float))}{row('Cash expenses', '-' + money(c.z.cash_expenses))}{row('Expected cash', money(c.expected_cash))}
      {row('Counted USD', money(c.counted_usd))}{row('Counted KHR', riel(c.counted_khr))}{row(`Rate`, `1$ = ${riel(c.rate)}`)}{row('Counted total', money(c.counted_total))}
      <div className="font-bold">{row(Math.abs(c.diff) < 0.01 ? 'BALANCED' : c.diff > 0 ? 'OVER' : 'SHORT', money(c.diff))}</div>
      {c.note && <div className="mt-2">Note: {c.note}</div>}
    </div></div>
  );
}
