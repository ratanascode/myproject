'use client';
import { cache, db, supabase } from './db';
import { today } from './utils';
import type { Customer, Profile } from './types';

/* =====================================================================================
 * Customer identity: one way to compare names, a resolver that also knows merged-away
 * names, and the merge itself. Every importer (Data Import, live Excel link, samples
 * import) and the "new customer" form go through here, so a name that was merged into
 * another customer is never created again.
 * ===================================================================================== */

const SUFFIX = /(companylimited|coltd|co|ltd|limited|plc|enterprise)$/;

/**
 * The comparable form of a customer name: accents removed, lower case, no spaces or punctuation,
 * and no trailing "Co., Ltd." / "Limited" / "PLC". "SBH FURNITURE", "SBH Furniture Co., Ltd." and
 * " sbh  furniture " all give "sbhfurniture"; "CG Concept DÉCOR" and "CG CONCEPT DECOR" match too.
 */
export const customerKey = (s?: string | null) => {
  let k = String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
  for (let i = 0; i < 2; i++) k = k.replace(SUFFIX, '');
  return k;
};
/** Light form: trimmed, spaces collapsed, lower case (exact spelling apart from case and spaces). */
export const nameNorm = (s?: string | null) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export type CustomerMerge = { id?: string; old_id: string; old_name: string; name_key: string; into_id: string; merged_at?: string };

/** The merge log (database update 16), plus the copy kept in settings when that update hasn't been run yet. */
export async function loadMerges(): Promise<CustomerMerge[]> {
  const [table, settings] = await Promise.all([
    db.list<CustomerMerge>('customer_merges').catch(() => [] as CustomerMerge[]),
    db.get<any>('settings', 'app').catch(() => null),
  ]);
  return [...table, ...((settings?.value?.customer_merges as CustomerMerge[]) || [])];
}

export type Resolver = {
  /** the existing customer this name belongs to (same spelling, same key, or a merged-away name), or null */
  find: (name: string) => Customer | null;
  /** an id that may have been merged away → the customer it lives on in now */
  byId: (id: string) => Customer | null;
  /** remember a customer created during this run */
  add: (c: Customer) => void;
  /** how a name was recognised, for messages */
  how: (name: string) => 'same' | 'similar' | 'merged' | null;
};

export function customerResolver(customers: Customer[], merges: CustomerMerge[] = []): Resolver {
  const alive = new Map(customers.map((c) => [c.id, c]));
  const byNorm = new Map<string, Customer>(), byKey = new Map<string, Customer>();
  const add = (c: Customer) => {
    alive.set(c.id, c);
    const n = nameNorm(c.name), k = customerKey(c.name);
    if (n && !byNorm.has(n)) byNorm.set(n, c);
    if (k && !byKey.has(k)) byKey.set(k, c);
  };
  customers.forEach(add);
  // merged-away id → the id it went into (follow chains: A → B, later B → C)
  const into = new Map(merges.map((m) => [m.old_id, m.into_id]));
  const byId = (id: string): Customer | null => {
    let x: string | undefined = id;
    for (let i = 0; x && !alive.has(x) && i < 20; i++) x = into.get(x);
    return (x && alive.get(x)) || null;
  };
  const alias = new Map<string, Customer>();
  merges.forEach((m) => { const c = byId(m.into_id); const k = m.name_key || customerKey(m.old_name); if (c && k && !alias.has(k)) alias.set(k, c); });
  const how = (name: string) => byNorm.has(nameNorm(name)) ? 'same' : byKey.has(customerKey(name)) ? 'similar' : alias.has(customerKey(name)) ? 'merged' : null;
  const find = (name: string) => {
    if (!String(name ?? '').trim()) return null;
    return byNorm.get(nameNorm(name)) || byKey.get(customerKey(name)) || alias.get(customerKey(name)) || null;
  };
  return { find, byId, add, how };
}

/** Customers plus the merge log, ready to resolve names (for importers that aren't React components). */
export async function loadResolver(customers?: Customer[]) {
  const [list, merges] = await Promise.all([customers ? Promise.resolve(customers) : db.list<Customer>('customers'), loadMerges()]);
  return customerResolver(list, merges);
}

/* ---------------------------------- the merge ---------------------------------- */

/** Every table with records that belong to a customer. */
export const CUSTOMER_TABLES = ['sales', 'quotations', 'orders', 'documents', 'activities', 'tasks', 'samples', 'payments'] as const;

export type MergeInput = {
  keep: Customer; others: Customer[];
  /** the kept customer's details after the merge (chosen in the merge window) */
  patch: Partial<Customer>;
  me?: Profile | null;
  audit?: (action: string, entity: string, id?: string, details?: string) => Promise<void>;
  step?: (msg: string) => void;
};

/**
 * Merge `others` into `keep`:
 *  1. the kept customer gets the chosen details;
 *  2. every sale, quotation, order, document, note, follow-up, sample and comment of the others moves to it
 *     (sales keep the customer name as written on the invoice, so the live Excel link still recognises them);
 *  3. each merged-away customer is logged (id, name, normalised name → kept id) so imports and the Excel link
 *     send that name to the kept customer instead of creating it again;
 *  4. the duplicates are deleted, and we check they are really gone.
 * With database update 16, steps 2–4 run in one transaction (all or nothing). Without it (or in demo mode)
 * they run one by one in a safe order, so running the merge again finishes an interrupted one.
 */
export async function mergeCustomers({ keep, others, patch, me, audit, step = () => {} }: MergeInput) {
  const ids = others.map((o) => o.id);
  const aliases = others.map((o) => ({ old_id: o.id, old_name: o.name, name_key: customerKey(o.name) }));
  step('Saving the kept customer…');
  await db.update('customers', keep.id, patch);

  let viaServer = false;
  if (supabase) {
    step('Moving records and removing duplicates…');
    const { error } = await supabase.rpc('crm_merge_customers', { p_keep: keep.id, p_others: ids, p_aliases: aliases });
    if (!error) viaServer = true;
    else if (!/crm_merge_customers|function .* does not exist|PGRST202|schema cache/i.test(error.message + ' ' + (error as any).code)) throw new Error(error.message);
  }

  if (!viaServer) {
    for (const o of others) {
      step(`Moving records from “${o.name}”…`);
      for (const t of CUSTOMER_TABLES) {
        await db.updateWhere(t, { customer_id: o.id }, { customer_id: keep.id }).catch((e) => {
          // a table that doesn't exist yet (an update not run) has nothing to move
          if (!/does not exist|relation|schema cache|PGRST/i.test(String(e?.message || e))) throw e;
        });
      }
      await db.updateWhere('comments', { entity: 'customer', entity_id: o.id }, { entity_id: keep.id }).catch(() => {});
    }
    step('Recording the merge…');
    await recordMerges(keep.id, ids, aliases);
    step('Removing the duplicates…');
    await db.remove('customers', ids);
  }

  // people who were not allowed to see a merged-away customer still can't see the kept one
  for (const p of await db.list<Profile>('profiles').catch(() => [] as Profile[])) {
    const hc = p.visibility?.hidden_customers || [];
    if (ids.some((id) => hc.includes(id))) await db.update('profiles', p.id, { visibility: { ...p.visibility, hidden_customers: Array.from(new Set(hc.map((x) => (ids.includes(x) ? keep.id : x)))) } });
  }

  // make sure they are really gone (a database rule can silently refuse a delete)
  if (supabase) {
    const { data } = await supabase.from('customers').select('id').in('id', ids);
    if (data?.length) throw new Error(`${data.length} duplicate${data.length === 1 ? ' was' : 's were'} moved but could not be deleted. Check that your role may delete customers.`);
  }

  await db.insert('activities', { customer_id: keep.id, type: 'note', text: `Merged ${others.map((o) => `“${o.name}”`).join(', ')} into this customer.`, date: today(), by: me?.id, by_name: me?.name }).catch(() => {});
  await audit?.('merge', 'customer', keep.id, `${others.map((o) => o.name).join(', ')} → ${patch.name || keep.name}`);
  // every open page reloads customers and the records that moved (lists, duplicate banner, dashboards)
  cache.invalidate('customers', 'customer_merges', ...CUSTOMER_TABLES, 'comments', 'profiles');
}

/** Log merged-away customers: in the customer_merges table, or (before update 16) in the settings. */
async function recordMerges(intoId: string, oldIds: string[], aliases: { old_id: string; old_name: string; name_key: string }[]) {
  const rows = aliases.map((a) => ({ ...a, into_id: intoId, merged_at: new Date().toISOString() }));
  try {
    await db.updateWhere('customer_merges', { into_id: oldIds[0] }, { into_id: intoId }).catch(() => {});
    for (const id of oldIds.slice(1)) await db.updateWhere('customer_merges', { into_id: id }, { into_id: intoId }).catch(() => {});
    await db.insert('customer_merges', rows);
  } catch {
    // update 16 not run yet: keep the log in the settings so imports still know these names
    const s = await db.get<any>('settings', 'app');
    if (!s) return;
    const prev: CustomerMerge[] = (s.value?.customer_merges || []).map((m: CustomerMerge) => (oldIds.includes(m.into_id) ? { ...m, into_id: intoId } : m));
    await db.update('settings', 'app', { value: { ...s.value, customer_merges: [...prev, ...rows] } });
  }
}
