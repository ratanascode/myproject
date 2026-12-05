'use client';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import type { Customer, Profile } from '@/lib/types';
import { cls } from '@/lib/utils';
import { toast } from './Toast';

/** People who can be given customers: active team members, by name. */
export const salesPeople = (profiles: Profile[]) => profiles.filter((p) => p.active !== false).sort((a, b) => a.name.localeCompare(b.name));

/**
 * Give customers to one sales person (or to nobody) in one go, with an Undo button on the message.
 * Customers who already belong to that person are left alone.
 */
export async function assignCustomers(list: Customer[], to: string | null, o: { audit: (a: string, e: string, id?: string, d?: string) => any; nameOf: (id: string | null) => string; onDone?: () => void }) {
  const change = list.filter((c) => (c.assigned_to || null) !== to);
  if (!change.length) { toast(`Already ${to ? `with ${o.nameOf(to)}` : 'without a sales person'}`, 'info' as any); return; }
  const before = new Map<string | null, string[]>();
  change.forEach((c) => { const k = c.assigned_to || null; before.set(k, [...(before.get(k) || []), c.id]); });
  try {
    await db.updateIds('customers', change.map((c) => c.id), { assigned_to: to });
  } catch (e: any) { toast('Could not assign: ' + (e?.message || e), 'bad'); return; }
  const what = `${change.length} customer${change.length === 1 ? '' : 's'}`;
  await o.audit('edit', 'customer', change.length === 1 ? change[0].id : undefined, `${what} ${to ? `given to ${o.nameOf(to)}` : 'set to no sales person'}${change.length === 1 ? ` (${change[0].name})` : ''}`);
  o.onDone?.();
  toast(to ? `${what} given to ${o.nameOf(to)}` : `${what} now have no sales person`, 'ok', {
    life: 8000,
    action: {
      label: 'Undo', onClick: async () => {
        for (const [prev, ids] of Array.from(before)) await db.updateIds('customers', ids, { assigned_to: prev });
        await o.audit('edit', 'customer', undefined, `Undid: ${what} back to their previous sales person`);
        o.onDone?.(); toast('Undone');
      },
    },
  });
}

/** One-click sales person for a single customer (admins). Shows the name for everyone else. */
export function SalesPersonSelect({ c, profiles, className, onDone }: { c: Customer; profiles: Profile[]; className?: string; onDone?: () => void }) {
  const { me, audit } = useApp();
  const people = salesPeople(profiles);
  const nameOf = (id: string | null) => profiles.find((p) => p.id === id)?.name || 'no one';
  if (me?.role !== 'admin') return <span className={className}>{profiles.find((p) => p.id === c.assigned_to)?.name || '—'}</span>;
  return (
    <select aria-label={`Sales person for ${c.name}`} value={c.assigned_to || ''} onClick={(e) => e.stopPropagation()}
      onChange={(e) => assignCustomers([c], e.target.value || null, { audit, nameOf, onDone })}
      className={cls('h-7 rounded-lg border border-line bg-bg px-1.5 text-xs outline-none focus:border-fg max-w-[11rem]', !c.assigned_to && 'text-warn', className)}>
      <option value="">No sales person</option>
      {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      {c.assigned_to && !people.some((p) => p.id === c.assigned_to) && <option value={c.assigned_to}>{nameOf(c.assigned_to)} (inactive)</option>}
    </select>
  );
}
