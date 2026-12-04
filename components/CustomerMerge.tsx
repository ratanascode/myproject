'use client';
import { useEffect, useMemo, useState } from 'react';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { today } from '@/lib/utils';
import type { Customer, Profile } from '@/lib/types';
import { Badge, Btn, Modal, Select } from './ui';
import { toast } from './Toast';

// ---------- finding likely duplicates ----------
const SUFFIX = /(companylimited|coltd|co|ltd|limited|plc|enterprise)$/;
export const nameKey = (s?: string) => {
  let k = String(s || '').toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
  for (let i = 0; i < 2; i++) k = k.replace(SUFFIX, '');
  return k;
};
const phoneKey = (s?: string) => { const d = String(s || '').replace(/\D/g, '').replace(/^855/, '0'); return d.length >= 8 ? d.slice(-8) : ''; };

/** Groups of customers that share a name (ignoring case, spaces, punctuation, "Co., Ltd.") or a phone number. */
export function findDuplicateGroups(list: Customer[]): Customer[][] {
  const parent = new Map<string, string>(list.map((c) => [c.id, c.id]));
  const find = (x: string): string => { while (parent.get(x) !== x) x = parent.get(x)!; return x; };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };
  const seen = new Map<string, string>();
  for (const c of list) for (const k of [nameKey(c.name) && 'n:' + nameKey(c.name), phoneKey(c.phone) && 'p:' + phoneKey(c.phone)]) {
    if (!k) continue;
    if (seen.has(k)) union(seen.get(k)!, c.id); else seen.set(k, c.id);
  }
  const groups = new Map<string, Customer[]>();
  list.forEach((c) => { const r = find(c.id); groups.set(r, [...(groups.get(r) || []), c]); });
  return Array.from(groups.values()).filter((g) => g.length > 1);
}

// ---------- merge window ----------
const FIELDS: { k: keyof Customer; label: string }[] = [
  { k: 'name', label: 'Name' }, { k: 'company', label: 'Company' }, { k: 'contact_person', label: 'Contact person' }, { k: 'phone', label: 'Phone' }, { k: 'telegram', label: 'Telegram' },
  { k: 'email', label: 'Email' }, { k: 'address', label: 'Address' }, { k: 'group_name', label: 'Group / type' },
  { k: 'assigned_to', label: 'Sales person' }, { k: 'payment_terms', label: 'Payment terms' }, { k: 'credit_limit', label: 'Credit limit' },
];
const LINKED = ['sales', 'quotations', 'orders', 'documents', 'activities', 'tasks'] as const;

export function MergeCustomersModal({ list, profiles, onClose, onDone }: { list: Customer[]; profiles: Profile[]; onClose: () => void; onDone: (keptId: string) => void }) {
  const { audit, me, money } = useApp();
  const [counts, setCounts] = useState<Record<string, Record<string, number>> | null>(null);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [keep, setKeep] = useState(list[0].id);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const pname = new Map(profiles.map((p) => [p.id, p.name]));

  useEffect(() => {
    (async () => {
      const ids = new Set(list.map((c) => c.id));
      const out: Record<string, Record<string, number>> = {}; const tot: Record<string, number> = {};
      list.forEach((c) => { out[c.id] = {}; tot[c.id] = 0; });
      for (const t of LINKED) {
        const rows = await db.list<any>(t).catch(() => []);
        rows.forEach((r) => { if (ids.has(r.customer_id)) { out[r.customer_id][t] = (out[r.customer_id][t] || 0) + 1; if (t === 'sales') tot[r.customer_id] += +r.amount || 0; } });
      }
      setCounts(out); setTotals(tot);
      // keep the one with the most sales by default
      const best = [...list].sort((a, b) => (tot[b.id] || 0) - (tot[a.id] || 0))[0];
      setKeep(best.id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const kept = list.find((c) => c.id === keep)!;
  const others = list.filter((c) => c.id !== keep);
  // for each field: the kept customer's value, or the first non-empty value from the others
  const choice = useMemo(() => {
    const out: Record<string, string> = {};
    FIELDS.forEach(({ k }) => {
      const own = kept[k]; const fromOther = others.map((o) => o[k]).find((v) => v !== undefined && v !== null && String(v) !== '' && v !== 0);
      out[k as string] = pick[k as string] ?? String(own !== undefined && own !== null && String(own) !== '' && own !== 0 ? own : fromOther ?? '');
    });
    return out;
  }, [keep, pick, list]); // eslint-disable-line

  const options = (k: keyof Customer) => Array.from(new Set(list.map((c) => String(c[k] ?? '')).filter(Boolean)));
  const show = (k: keyof Customer, v: string) => (k === 'assigned_to' ? pname.get(v) || v : k === 'credit_limit' && v ? money(+v) : v);

  async function merge() {
    setBusy('Merging…');
    try {
      const tags = Array.from(new Set(list.flatMap((c) => c.tags || [])));
      const notes = list.map((c) => c.notes).filter(Boolean).join('\n');
      const patch: any = { tags, notes };
      FIELDS.forEach(({ k }) => { const v = choice[k as string]; patch[k] = k === 'credit_limit' ? (v ? +v : 0) : v || null; });
      patch.name = patch.name || kept.name;
      if (!kept.lat && others.some((o) => o.lat)) { const o = others.find((x) => x.lat)!; patch.lat = o.lat; patch.lng = o.lng; }
      await db.update('customers', keep, patch);
      for (const o of others) {
        setBusy(`Moving records from ${o.name}…`);
        await db.updateWhere('sales', { customer_id: o.id }, { customer_id: keep, customer_name: patch.name });
        for (const t of ['quotations', 'orders', 'documents', 'activities', 'tasks']) await db.updateWhere(t, { customer_id: o.id }, { customer_id: keep }).catch((e) => { if (t !== 'documents') throw e; });
      }
      for (const p of await db.list<Profile>('profiles')) {
        const hc = p.visibility?.hidden_customers || [];
        if (others.some((o) => hc.includes(o.id))) await db.update('profiles', p.id, { visibility: { ...p.visibility, hidden_customers: Array.from(new Set(hc.map((x) => (others.some((o) => o.id === x) ? keep : x)))) } });
      }
      await db.remove('customers', others.map((o) => o.id));
      await db.insert('activities', { customer_id: keep, type: 'note', text: `Merged ${others.map((o) => `“${o.name}”`).join(', ')} into this customer.`, date: today(), by: me?.id, by_name: me?.name });
      await audit('merge', 'customer', keep, `${others.map((o) => o.name).join(', ')} → ${patch.name}`);
      toast(`Merged ${list.length} customers into “${patch.name}”`);
      onDone(keep);
    } catch (e: any) {
      setBusy('');
      toast('Merge stopped: ' + (e.message || e) + '. Nothing was deleted; run it again to finish.', 'bad');
    }
  }

  return (
    <Modal open wide onClose={() => !busy && onClose()} title={`Merge ${list.length} customers`}
      footer={<><Btn onClick={onClose} disabled={!!busy}>Cancel</Btn><Btn variant="primary" disabled={!counts || !!busy} onClick={merge}>{busy || `Merge into “${choice.name || kept.name}”`}</Btn></>}>
      <div className="space-y-5 text-sm">
        <section>
          <h4 className="font-medium mb-2">1 · Which customer do you keep?</h4>
          <div className="grid sm:grid-cols-2 gap-2">
            {list.map((c) => (
              <label key={c.id} className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer ${c.id === keep ? 'border-fg ring-1 ring-fg' : 'border-line'}`}>
                <input type="radio" name="keep" className="mt-1" checked={c.id === keep} onChange={() => { setKeep(c.id); setPick({}); }} />
                <span className="min-w-0">
                  <span className="font-medium block truncate">{c.name}</span>
                  <span className="text-xs text-muted block">{[c.phone, c.group_name, pname.get(c.assigned_to || '')].filter(Boolean).join(' · ') || '—'}</span>
                  {counts ? <span className="text-xs text-muted block mt-1">
                    {money(totals[c.id] || 0)} sales · {counts[c.id].sales || 0} sales lines · {counts[c.id].quotations || 0} quotations · {counts[c.id].orders || 0} orders{counts[c.id].documents ? ` · ${counts[c.id].documents} documents` : ''}
                  </span> : <span className="text-xs text-muted block mt-1">Counting records…</span>}
                </span>
              </label>
            ))}
          </div>
        </section>
        <section>
          <h4 className="font-medium mb-2">2 · Check the details to keep</h4>
          <div className="grid sm:grid-cols-2 gap-x-4 gap-y-2">
            {FIELDS.map(({ k, label }) => {
              const opts = options(k);
              return (
                <label key={k as string} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 text-xs text-muted">{label}</span>
                  {opts.length > 1 ? (
                    <Select className="flex-1 w-full" value={choice[k as string]} onChange={(e) => setPick({ ...pick, [k as string]: e.target.value })}>
                      {opts.map((v) => <option key={v} value={v}>{show(k, v)}</option>)}
                    </Select>
                  ) : <span className="flex-1 truncate">{opts[0] ? show(k, opts[0]) : <span className="text-muted">—</span>}</span>}
                  {opts.length > 1 && <Badge tone="warn">differs</Badge>}
                </label>
              );
            })}
          </div>
          <p className="text-xs text-muted mt-2">Tags from all of them are combined, and their notes are joined.</p>
        </section>
        <section className="rounded-xl bg-panel p-3 text-xs space-y-1">
          <p><b>What happens:</b> all sales, quotations, orders, invoices, receipts, notes and tasks of {others.map((o) => `“${o.name}”`).join(', ')} move to “{choice.name || kept.name}”. Then {others.length === 1 ? 'that customer is' : 'those customers are'} deleted.</p>
          <p>Reports and year-over-year comparisons will count them as one customer. This can’t be undone automatically, so download a backup first (Settings → Backup) if you’re unsure.</p>
        </section>
      </div>
    </Modal>
  );
}
