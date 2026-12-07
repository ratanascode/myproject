'use client';
import Crud from '@/components/Crud';
import { Thumb } from '@/components/ui';
import { useApp } from '@/lib/store';

export default function Categories() {
  const { data } = useApp();
  return (
    <Crud kind="categories" title="Menu categories" sort={(a, b) => (a.sort || 0) - (b.sort || 0)}
      defaults={() => ({ name: '', emoji: '☕', color: '#f97316', sort: data.categories.length + 1 })}
      fields={[
        { key: 'name', label: 'Name', required: true, half: true }, { key: 'name_km', label: 'Name (Khmer)', half: true },
        { key: 'emoji', label: 'Emoji', half: true, hint: 'Shown when an item has no photo' }, { key: 'color', label: 'Colour', type: 'color', half: true },
        { key: 'sort', label: 'Order', type: 'number', half: true },
      ]}
      cols={[
        { label: 'Name', render: (r) => <div className="flex items-center gap-3"><Thumb emoji={r.emoji} color={r.color} className="w-10 h-10" /><div><div className="font-semibold">{r.name}</div><div className="text-stone-500">{r.name_km}</div></div></div> },
        { label: 'Menu items', render: (r) => data.items.filter((i: any) => i.category_id === r.id).length },
      ]} />
  );
}
