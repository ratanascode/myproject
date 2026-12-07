'use client';
import Crud from '@/components/Crud';
import { Pill, Thumb, inputCls } from '@/components/ui';
import Icon from '@/components/Icon';
import { useApp } from '@/lib/store';
import type { RecipeLine } from '@/lib/types';

export default function Items() {
  const { data, money, t, put } = useApp();
  const cats = new Map(data.categories.map((c: any) => [c.id, c]));
  const ingr = data.ingredients;
  return (
    <Crud kind="items" title="Menu items" search={(r) => r.name + ' ' + (r.name_km || '')}
      sort={(a, b) => (cats.get(a.category_id)?.sort || 0) - (cats.get(b.category_id)?.sort || 0) || a.name.localeCompare(b.name)}
      defaults={() => ({ name: '', category_id: data.categories[0]?.id || '', price: 0, cost: 0, available: true, recipe: [] })}
      fields={[
        { key: 'photo', label: 'Photo', type: 'photo' },
        { key: 'name', label: 'Name', required: true, half: true }, { key: 'name_km', label: 'Name (Khmer)', half: true },
        { key: 'category_id', label: 'Category', type: 'select', required: true, options: data.categories.map((c: any) => ({ value: c.id, label: c.name })) },
        { key: 'price', label: 'Price', type: 'number', required: true, half: true }, { key: 'cost', label: 'Cost', type: 'number', half: true, hint: 'For profit by item' },
        { key: 'available', label: 'Available', type: 'bool' },
        { key: 'recipe', label: 'Recipe (taken from stock on each sale)', type: 'custom', render: (v: RecipeLine[] = [], set) => (
          <div className="space-y-2">
            {v.map((r, k) => (
              <div key={k} className="flex gap-2">
                <select className={inputCls} value={r.ingredient_id} onChange={(e) => set(v.map((x, j) => (j === k ? { ...x, ingredient_id: e.target.value } : x)))}>
                  {ingr.map((g: any) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}
                </select>
                <input type="number" step="any" className={inputCls + ' w-28'} value={r.qty} onChange={(e) => set(v.map((x, j) => (j === k ? { ...x, qty: Number(e.target.value) } : x)))} />
                <button type="button" className="p-2 text-stone-400" onClick={() => set(v.filter((_, j) => j !== k))}><Icon name="trash" size={18} /></button>
              </div>
            ))}
            {ingr.length ? <button type="button" className="text-sm font-semibold text-orange-600" onClick={() => set([...v, { ingredient_id: ingr[0].id, qty: 1 }])}>+ Add ingredient</button> : <p className="text-sm text-stone-400">Add ingredients in Ingredient stock first.</p>}
          </div>
        ) },
      ]}
      cols={[
        { label: 'Name', render: (r) => { const c: any = cats.get(r.category_id); return <div className="flex items-center gap-3"><Thumb photo={r.photo} emoji={c?.emoji} color={c?.color} className="w-11 h-11" /><div><div className="font-semibold">{r.name}</div><div className="text-stone-500">{r.name_km}</div></div></div>; } },
        { label: 'Category', render: (r) => (cats.get(r.category_id) as any)?.name || '—' },
        { label: 'Price', render: (r) => <b>{money(r.price)}</b> },
        { label: 'Cost', render: (r) => <span className="text-stone-500">{r.cost ? money(r.cost) : '—'}</span> },
        { label: 'Available', render: (r) => <button onClick={() => put('items', { ...r, available: r.available === false })}>{r.available !== false ? <Pill tone="green">✓ {t('Available')}</Pill> : <Pill tone="red">Sold out</Pill>}</button> },
      ]} />
  );
}
