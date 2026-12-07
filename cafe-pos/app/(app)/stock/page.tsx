'use client';
import { useState } from 'react';
import Crud from '@/components/Crud';
import { Btn, Field, Modal, Pill, inputCls } from '@/components/ui';
import { uid } from '@/lib/db';
import { useApp } from '@/lib/store';
import { r2, today } from '@/lib/utils';
import type { Ingredient } from '@/lib/types';

export default function Stock() {
  const { t, put, money } = useApp();
  const [restock, setRestock] = useState<Ingredient | null>(null);
  const [f, setF] = useState({ qty: '', cost: '', expense: true });

  const doRestock = async () => {
    const q = Number(f.qty) || 0;
    if (!restock || q <= 0) return;
    await put('ingredients', { ...restock, qty: r2(restock.qty + q) });
    if (f.expense && Number(f.cost) > 0) await put('expenses', { id: uid(), date: today(), category: 'Ingredients', note: `${restock.name} +${q} ${restock.unit}`, amount: Number(f.cost), method: 'cash' });
    setRestock(null); setF({ qty: '', cost: '', expense: true });
  };

  return (
    <>
      <Crud kind="ingredients" title="Ingredient stock" search={(r) => r.name}
        sort={(a, b) => Number(a.qty > a.min) - Number(b.qty > b.min) || a.name.localeCompare(b.name)}
        defaults={() => ({ name: '', unit: 'g', qty: 0, min: 0, cost: 0 })}
        fields={[
          { key: 'name', label: 'Name', required: true }, { key: 'unit', label: 'Unit', half: true, hint: 'g, ml, pcs…' },
          { key: 'qty', label: 'Quantity', type: 'number', half: true }, { key: 'min', label: 'Alert below', type: 'number', half: true },
          { key: 'cost', label: 'Cost', type: 'number', half: true, hint: 'per unit' },
        ]}
        cols={[
          { label: 'Name', render: (r) => <b>{r.name}</b> },
          { label: 'Quantity', render: (r) => <span className={r.qty <= r.min ? 'text-red-600 font-bold' : ''}>{r.qty.toLocaleString()} {r.unit}</span> },
          { label: 'Alert below', render: (r) => <span className="text-stone-500">{r.min} {r.unit}</span> },
          { label: 'Status', render: (r) => r.qty <= 0 ? <Pill tone="red">Out</Pill> : r.qty <= r.min ? <Pill tone="amber">{t('Low stock')}</Pill> : <Pill tone="green">OK</Pill> },
          { label: 'Value', render: (r) => r.cost ? money(r2(r.qty * r.cost)) : '—' },
        ]}
        actions={(r) => <button className="mr-1 px-3 py-1.5 rounded-lg bg-green-50 text-green-700 font-semibold text-xs" onClick={() => setRestock(r)}>+ {t('Restock')}</button>} />
      <Modal open={!!restock} onClose={() => setRestock(null)} title={`${t('Restock')}: ${restock?.name}`} footer={<><Btn kind="ghost" onClick={() => setRestock(null)}>{t('Cancel')}</Btn><Btn onClick={doRestock}>{t('Save')}</Btn></>}>
        <div className="space-y-4">
          <Field label={`${t('Quantity')} (${restock?.unit})`}><input autoFocus type="number" className={inputCls} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field>
          <Field label={t('Amount') + ' ($)'} hint="What you paid"><input type="number" step="any" className={inputCls} value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></Field>
          <label className="flex items-center gap-2"><input type="checkbox" className="w-5 h-5 accent-orange-500" checked={f.expense} onChange={(e) => setF({ ...f, expense: e.target.checked })} /> Also add it to Expenses</label>
        </div>
      </Modal>
    </>
  );
}
