'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { Btn, Crumbs, Denied, Empty, Input, MultiSelect, PageHeader, TableSkeleton } from '@/components/ui';
import { Avatar } from '@/components/Avatar';
import { assignCustomers, SalesPersonSelect, salesPeople } from '@/components/AssignSales';
import { statsFor } from '@/components/Peek';
import { cls } from '@/lib/utils';
import type { Customer } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';

const NONE = '__none';
const PAGE = 100;

/** Give customers to sales people in bulk: tick (or tick all that match), then click a person, or drag onto a person. */
export default function AssignSalesPeople() {
  const { me, money, settings, audit } = useApp();
  const { customers, sales, profiles, reload, loading } = useData(['customers', 'sales', 'profiles']);
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const [groups, setGroups] = useState<string[]>([]);
  const [who, setWho] = useState<string>('');           // '' = everyone, NONE = no sales person, else a profile id
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(false);

  const people = useMemo(() => salesPeople(profiles), [profiles]);
  const nameOf = (id: string | null) => (id ? profiles.find((p) => p.id === id)?.name || 'someone' : 'no one');
  const stats = useMemo(() => statsFor(sales, settings.inactive_days || 60), [sales, settings.inactive_days]);
  const allGroups = useMemo(() => Array.from(new Set(customers.map((c) => c.group_name).filter(Boolean))).sort() as string[], [customers]);
  const unassigned = customers.filter((c) => !c.assigned_to).length;
  // first visit: show the customers who still need someone
  useEffect(() => { if (!started && customers.length) { setStarted(true); if (unassigned) setWho(NONE); } }, [customers.length, unassigned, started]);

  const perPerson = useMemo(() => {
    const m = new Map<string, { n: number; ytd: number }>();
    customers.forEach((c) => { const k = c.assigned_to || NONE; const x = m.get(k) || { n: 0, ytd: 0 }; x.n++; x.ytd += stats.get(c.id)?.ytd || 0; m.set(k, x); });
    return m;
  }, [customers, stats]);

  const rows = useMemo(() => customers
    .filter((c) => (!who || (who === NONE ? !c.assigned_to : c.assigned_to === who))
      && (!groups.length || groups.includes(c.group_name || ''))
      && (!q || [c.name, c.company, c.phone, c.address, c.group_name, ...(c.tags || [])].join(' ').toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (stats.get(b.id)?.ytd || 0) - (stats.get(a.id)?.ytd || 0) || a.name.localeCompare(b.name)), [customers, who, groups, q, stats]);
  useEffect(() => { setLimit(PAGE); }, [who, groups, q]);

  if (me?.role !== 'admin') return <Denied />;

  const selected = customers.filter((c) => sel.has(c.id));
  const allOn = rows.length > 0 && rows.every((c) => sel.has(c.id));
  const toggle = (id: string, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  async function give(to: string | null, list: Customer[] = selected) {
    if (!list.length || busy) return;
    setBusy(true);
    await assignCustomers(list, to, { audit, nameOf, onDone: reload });
    setBusy(false); setSel(new Set());
  }
  const dropOn = (to: string | null) => (e: React.DragEvent) => {
    e.preventDefault(); setOver(null);
    const ids: string[] = JSON.parse(e.dataTransfer.getData('text/crm-customers') || '[]');
    give(to, customers.filter((c) => ids.includes(c.id)));
  };
  const target = (id: string) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('text/crm-customers')) { e.preventDefault(); setOver(id); } },
    onDragLeave: () => setOver(null),
    onDrop: dropOn(id === NONE ? null : id),
  });

  const card = (id: string, label: React.ReactNode, sub: React.ReactNode, avatar: React.ReactNode, warn = false) => {
    const active = who === id;
    return (
      <button key={id} type="button" {...target(id)}
        onClick={() => (selected.length ? give(id === NONE ? null : id) : setWho(active ? '' : id))}
        title={selected.length ? `Give the ${selected.length} ticked customer${selected.length === 1 ? '' : 's'} to ${id === NONE ? 'no one' : nameOf(id)}` : active ? 'Show everyone' : 'Show only these customers'}
        className={cls('btn-fx surface !rounded-xl p-3 flex items-center gap-3 text-left min-w-0 transition-shadow',
          over === id && 'ring-2 ring-brand scale-[1.02]', active && !selected.length && 'ring-2 ring-fg/70',
          selected.length > 0 && 'hover:ring-2 hover:ring-brand', warn && 'bg-warn/5')}>
        {avatar}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium truncate">{label}</span>
          <span className={cls('block text-xs truncate', warn ? 'text-warn' : 'text-muted')}>{sub}</span>
        </span>
        {selected.length > 0 && <span className="shrink-0 text-[11px] rounded-full bg-brand text-brandfg px-2 py-0.5">Give {selected.length}</span>}
      </button>
    );
  };
  const none = perPerson.get(NONE);

  return (
    <div className="pb-24">
      <Crumbs items={[{ label: 'Customers', href: '/customers' }, { label: 'Assign sales people' }]} />
      <PageHeader title="Assign sales people"
        subtitle={selected.length ? `${selected.length} ticked: click a person below to give them these customers` : 'Tick customers, then click a person. Or drag a customer onto a person.'}
        actions={<Link href="/customers"><Btn>Back to customers</Btn></Link>} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 mb-5">
        {card(NONE, 'No sales person', none?.n ? `${none.n} customer${none.n === 1 ? '' : 's'} need someone` : 'Everyone has a sales person 👍',
          <span className="h-9 w-9 rounded-full border-2 border-dashed border-line grid place-items-center text-muted shrink-0">?</span>, !!none?.n)}
        {people.map((p) => { const x = perPerson.get(p.id); return card(p.id, p.name, `${x?.n || 0} customers · ${money(x?.ytd || 0)} this year`, <Avatar p={p} size={36} />); })}
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Input placeholder="Search name, phone, address…" value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <MultiSelect label="Group" options={allGroups.map((g) => ({ value: g, label: g }))} value={groups} onChange={setGroups} />
        <select aria-label="Showing" value={who} onChange={(e) => setWho(e.target.value)} className="h-8 rounded-lg border border-line bg-bg px-2 text-sm">
          <option value="">Everyone’s customers</option>
          <option value={NONE}>No sales person</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}’s customers</option>)}
        </select>
        <span className="text-sm text-muted md:ml-auto">{rows.length.toLocaleString()} shown</span>
      </div>

      <div className="surface overflow-hidden">
        {rows.length ? <>
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr>
              <th className="w-8"><input type="checkbox" aria-label={`Tick all ${rows.length} shown`} checked={allOn}
                onChange={(e) => setSel((s) => { const n = new Set(s); rows.forEach((c) => (e.target.checked ? n.add(c.id) : n.delete(c.id))); return n; })} /></th>
              <th>Customer</th><th>Group</th><th>Sales person</th><th className="num">This year</th><th>Last order</th>
            </tr></thead>
            <tbody>{rows.slice(0, limit).map((c) => {
              const st = stats.get(c.id); const on = sel.has(c.id);
              return (
                <tr key={c.id} draggable className={cls('cursor-grab active:cursor-grabbing', on && 'bg-soft/60')}
                  onDragStart={(e) => { const ids = on ? Array.from(sel) : [c.id]; e.dataTransfer.setData('text/crm-customers', JSON.stringify(ids)); e.dataTransfer.effectAllowed = 'move'; }}
                  onClick={(e) => { if ((e.target as HTMLElement).closest('a,select,input,button')) return; toggle(c.id, !on); }}>
                  <td><input type="checkbox" aria-label={`Tick ${c.name}`} checked={on} onChange={(e) => toggle(c.id, e.target.checked)} /></td>
                  <td><Link href={`/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>{c.phone && <span className="text-xs text-muted ml-2">{c.phone}</span>}</td>
                  <td className="text-muted">{c.group_name || '—'}</td>
                  <td><SalesPersonSelect c={c} profiles={profiles} onDone={reload} /></td>
                  <td className="num">{money(st?.ytd || 0)}</td>
                  <td className="text-muted whitespace-nowrap">{st?.last || '—'}</td>
                </tr>);
            })}</tbody>
          </table></div>
          {rows.length > limit && <div className="text-center p-3 border-t border-line/70"><Btn onClick={() => setLimit(limit + PAGE)}>Show more ({(rows.length - limit).toLocaleString()} more)</Btn></div>}
        </> : loading ? <TableSkeleton rows={8} cols={4} /> : <Empty icon={customers.length ? 'search' : 'list'} action={customers.length && (q || groups.length) ? <Btn variant="primary" onClick={() => { setQ(''); setGroups([]); }}>Clear search</Btn> : !customers.length ? <Link href="/customers"><Btn variant="primary">Go to customers</Btn></Link> : null}>{customers.length ? (who === NONE && !q && !groups.length ? 'Every customer has a sales person. 👍' : 'No customers match. Try another name, or clear the search.') : 'No customers yet. Add or import customers first.'}</Empty>}
      </div>

      {selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(var(--bottom-nav,64px)+0.75rem)] md:bottom-5 z-30 flex justify-center px-4 md:pl-60 pointer-events-none">
        <div className="pointer-events-auto w-full max-w-4xl surface !rounded-xl shadow-lg px-4 py-3 flex flex-wrap items-center gap-2 toast-in" role="region" aria-label="Give ticked customers">
          <span className="text-sm font-medium mr-1">{selected.length} ticked → give to</span>
          <div className="flex gap-1.5 overflow-x-auto max-w-full">
            {people.map((p) => (
              <button key={p.id} type="button" disabled={busy} onClick={() => give(p.id)}
                className="btn-fx shrink-0 h-8 pl-1 pr-3 rounded-full border border-line bg-bg flex items-center gap-1.5 text-sm hover:border-fg disabled:opacity-50"><Avatar p={p} size={24} />{p.name}</button>
            ))}
            <button type="button" disabled={busy} onClick={() => give(null)} className="btn-fx shrink-0 h-8 px-3 rounded-full border border-dashed border-line text-sm text-muted hover:text-fg">No one</button>
          </div>
          <button type="button" onClick={() => setSel(new Set())} className="ml-auto text-xs text-muted hover:text-fg underline">Clear</button>
        </div>
        </div>
      )}
    </div>
  );
}
