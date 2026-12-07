'use client';
import { useState } from 'react';
import Crud from '@/components/Crud';
import { Card, inputCls } from '@/components/ui';
import { useApp } from '@/lib/store';
import { fmtDate, r2, sum, today } from '@/lib/utils';
import { EXPENSE_CATS } from '@/lib/report';



export default function Expenses() {
  const { data, money } = useApp();
  const [month, setMonth] = useState(today().slice(0, 7));
  const rows = data.expenses.filter((e: any) => e.date.startsWith(month));
  const byCat = EXPENSE_CATS.map((c) => [c, r2(sum(rows.filter((e: any) => e.category === c), (e: any) => e.amount))] as const).filter(([, v]) => v > 0);
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-4">
          <input type="month" className={inputCls + ' w-auto'} value={month} onChange={(e) => setMonth(e.target.value)} />
          <div className="text-2xl font-extrabold">{money(r2(sum(rows, (e: any) => e.amount)))}</div>
          <div className="flex flex-wrap gap-2">{byCat.map(([c, v]) => <span key={c} className="rounded-full bg-stone-100 px-3 py-1 text-sm">{c}: <b>{money(v)}</b></span>)}</div>
        </div>
      </Card>
      <Crud kind="expenses" title="Expenses" search={(r) => r.category + ' ' + (r.note || '')} filter={(r) => r.date.startsWith(month)}
        sort={(a, b) => b.date.localeCompare(a.date)}
        defaults={() => ({ date: today(), category: 'Ingredients', amount: 0, method: 'cash', note: '' })}
        fields={[
          { key: 'date', label: 'Date', type: 'date', required: true, half: true },
          { key: 'category', label: 'Category', type: 'select', required: true, half: true, options: EXPENSE_CATS.map((c) => ({ value: c, label: c })) },
          { key: 'amount', label: 'Amount', type: 'number', required: true, half: true, hint: 'USD' },
          { key: 'method', label: 'Method', type: 'select', half: true, options: [{ value: 'cash', label: 'Cash (from drawer)' }, { value: 'aba', label: 'ABA / bank' }, { value: 'other', label: 'Other' }] },
          { key: 'note', label: 'Note' },
        ]}
        cols={[
          { label: 'Date', render: (r) => fmtDate(r.date) }, { label: 'Category', render: (r) => <b>{r.category}</b> },
          { label: 'Note', render: (r) => <span className="text-stone-500">{r.note}</span> }, { label: 'Method', render: (r) => r.method },
          { label: 'Amount', className: 'text-right', render: (r) => <b>{money(r.amount)}</b> },
        ]} />
    </div>
  );
}
