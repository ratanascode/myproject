'use client';
import React, { useState } from 'react';
import { useApp } from '@/lib/store';
import { uid } from '@/lib/db';
import Icon from './Icon';
import { Btn, Card, Empty, Field, Modal, PageHead, inputCls } from './ui';
import { readPhoto } from '@/lib/utils';
import type { Kind } from '@/lib/types';

export type FieldDef = {
  key: string; label: string; type?: 'text' | 'number' | 'select' | 'photo' | 'bool' | 'time' | 'date' | 'color' | 'custom';
  options?: { value: string; label: string }[]; required?: boolean; hint?: string; half?: boolean;
  render?: (v: any, set: (v: any) => void, row: any) => React.ReactNode;
};
export type Col = { label: string; render: (r: any) => React.ReactNode; className?: string };

export default function Crud({ kind, title, sub, fields, cols, defaults, sort, search, filter, actions, head, canDelete = true }: {
  kind: Kind; title: string; sub?: string; fields: FieldDef[]; cols: Col[]; defaults: () => any;
  sort?: (a: any, b: any) => number; search?: (r: any) => string; filter?: (r: any) => boolean;
  actions?: (r: any) => React.ReactNode; head?: React.ReactNode; canDelete?: boolean;
}) {
  const { data, put, del, t } = useApp();
  const [edit, setEdit] = useState<any | null>(null);
  const [q, setQ] = useState('');
  let rows = (data[kind] || []).slice();
  if (filter) rows = rows.filter(filter);
  if (q && search) rows = rows.filter((r) => search(r).toLowerCase().includes(q.toLowerCase()));
  if (sort) rows.sort(sort);

  const saveRow = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = { ...edit };
    for (const f of fields) if (f.type === 'number' && row[f.key] !== '' && row[f.key] != null) row[f.key] = Number(row[f.key]);
    await put(kind, row);
    setEdit(null);
  };

  return (
    <div>
      <PageHead title={t(title)} sub={sub}>
        {head}
        <Btn onClick={() => setEdit({ id: uid(), ...defaults() })}><Icon name="plus" size={18} />{t('Add')}</Btn>
      </PageHead>
      <Card className="overflow-hidden">
        {search && <div className="p-4 border-b border-stone-100"><div className="relative max-w-sm"><Icon name="search" size={18} className="absolute left-3 top-3 text-stone-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search')} className={inputCls + ' pl-10'} /></div></div>}
        {!rows.length ? <Empty>Nothing here yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-stone-500 bg-stone-50/70">{cols.map((c) => <th key={c.label} className={'px-4 py-3 font-semibold ' + (c.className || '')}>{t(c.label)}</th>)}<th className="w-px" /></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-orange-50/40">
                    {cols.map((c) => <td key={c.label} className={'px-4 py-3 ' + (c.className || '')}>{c.render(r)}</td>)}
                    <td className="px-3 py-2 whitespace-nowrap text-right">
                      {actions?.(r)}
                      <button className="p-2 rounded-lg hover:bg-stone-100 text-stone-500" onClick={() => setEdit({ ...r })} title={t('Edit')}><Icon name="edit" size={18} /></button>
                      {canDelete && <button className="p-2 rounded-lg hover:bg-red-50 text-stone-400 hover:text-red-600" onClick={() => confirm(t('Delete') + '?') && del(kind, r.id)} title={t('Delete')}><Icon name="trash" size={18} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={t(title)} wide={fields.some((f) => f.type === 'custom')}>
        {edit && (
          <form onSubmit={saveRow} className="grid grid-cols-2 gap-4">
            {fields.map((f) => {
              const v = edit[f.key];
              const set = (x: any) => setEdit((e: any) => ({ ...e, [f.key]: x }));
              let input: React.ReactNode;
              switch (f.type) {
                case 'select': input = <select className={inputCls} value={v ?? ''} onChange={(e) => set(e.target.value)} required={f.required}><option value="">—</option>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>; break;
                case 'bool': input = <label className="flex items-center gap-2 py-2"><input type="checkbox" className="w-5 h-5 accent-orange-500" checked={v !== false} onChange={(e) => set(e.target.checked)} /> {t('Active')}</label>; break;
                case 'photo': input = (
                  <div className="flex items-center gap-3">
                    {v ? <img src={v} alt="" className="w-16 h-16 rounded-xl object-cover" /> : <div className="w-16 h-16 rounded-xl bg-stone-100" />}
                    <label className="cursor-pointer text-sm font-semibold text-orange-600">Choose…<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const fl = e.target.files?.[0]; if (fl) set(await readPhoto(fl)); }} /></label>
                    {v && <button type="button" className="text-sm text-stone-400" onClick={() => set('')}>{t('Delete')}</button>}
                  </div>); break;
                case 'custom': input = f.render!(v, set, edit); break;
                case 'color': input = <input type="color" className="h-11 w-full rounded-xl border border-stone-200" value={v || '#f97316'} onChange={(e) => set(e.target.value)} />; break;
                default: input = <input className={inputCls} type={f.type || 'text'} step={f.type === 'number' ? 'any' : undefined} value={v ?? ''} onChange={(e) => set(e.target.value)} required={f.required} />;
              }
              return <div key={f.key} className={f.half ? 'col-span-1' : 'col-span-2'}><Field label={t(f.label)} hint={f.hint}>{input}</Field></div>;
            })}
            <div className="col-span-2 flex justify-end gap-2 pt-2"><Btn type="button" kind="ghost" onClick={() => setEdit(null)}>{t('Cancel')}</Btn><Btn>{t('Save')}</Btn></div>
          </form>
        )}
      </Modal>
    </div>
  );
}
