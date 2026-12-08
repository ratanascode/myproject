'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { Icon } from './Icon';
import { brandVisible, cls, visibleCustomers } from '@/lib/utils';
import type { Customer, Order, Product, Quotation } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';

export interface PaletteItem { kind: string; label: string; hint?: string; href: string; keywords?: string; run?: () => void }

/** Ctrl+K / Cmd+K quick search across pages, customers, quotations, orders and products. */
export function CommandPalette({ open, onClose, pages }: { open: boolean; onClose: () => void; pages: PaletteItem[] }) {
  const { me, can } = useApp();
  const router = useRouter();
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const [sel, setSel] = useState(0);
  const [data, setData] = useState<PaletteItem[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open || !me) return;
    setQ(''); setSel(0);
    (async () => {
      const [cs, qs, os, ps]: [Customer[], Quotation[], Order[], Product[]] = await Promise.all([
        can('customers') ? db.list<Customer>('customers') : [],
        can('quotations') ? db.list<Quotation>('quotations') : [],
        can('orders') ? db.list<Order>('orders') : [],
        can('products') ? db.list<Product>('products') : [],
      ]);
      const vc = visibleCustomers(cs, me); const ok = new Set(vc.map((c) => c.id));
      const cname = new Map<string, string>(cs.map((c) => [c.id, c.name] as [string, string]));
      const items: PaletteItem[] = [];
      if (can('quotations', 'create')) vc.slice(0, 500).forEach((c) => items.push({ kind: 'Action', label: `New quotation for ${c.name}`, href: `/quotations/new?customer=${c.id}`, keywords: 'create quote' }));
      vc.forEach((c) => items.push({ kind: 'Customer', label: c.name, hint: [c.phone, c.group_name].filter(Boolean).join(' · '), href: `/customers/${c.id}`, keywords: `${c.company || ''} ${c.contact_person || ''} ${c.telegram || ''} ${(c.tags || []).join(' ')}` }));
      qs.filter((x) => !x.customer_id || ok.has(x.customer_id)).forEach((x) => items.push({ kind: 'Quotation', label: `${x.number} · ${cname.get(x.customer_id || '') || '—'}`, hint: x.status, href: `/quotations/${x.id}` }));
      os.filter((o) => ok.has(o.customer_id)).forEach((o) => items.push({ kind: 'Order', label: `${o.number} · ${cname.get(o.customer_id) || ''}`, hint: o.delivery_status.replace('_', ' '), href: `/orders?highlight=${o.id}` }));
      ps.filter((p) => brandVisible(p.brand, me) && p.active !== false).forEach((p) => items.push({ kind: 'Product', label: `${p.sku} · ${p.name}`, hint: p.brand, href: `/products?q=${encodeURIComponent(p.sku)}` }));
      setData(items);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, me?.id]);

  const results = useMemo(() => {
    const all = [...pages, ...data];
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [...pages.filter((p) => !p.run), ...(can('quotations', 'create') ? [{ kind: 'Action', label: 'New quotation', href: '/quotations/new' }] : [])];
    const hit = all.filter((i) => { const h = `${i.label} ${i.hint || ''} ${i.keywords || ''} ${i.kind}`.toLowerCase(); return terms.every((t) => h.includes(t)); });
    // "New quotation for X" only when the user typed something that looks like a customer search
    const rank = (i: PaletteItem) => (i.label.toLowerCase().startsWith(terms[0]) ? 0 : 1) + (i.kind === 'Action' ? 0.5 : 0);
    return hit.sort((a, b) => rank(a) - rank(b)).slice(0, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data, pages]);

  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  if (!open) return null;
  const go = (i?: PaletteItem) => { if (!i) return; onClose(); if (i.run) i.run(); else router.push(i.href); };

  return (
    <div className="backdrop-in no-print fixed inset-0 z-[70] bg-black/50 flex items-start justify-center p-3 pt-[12vh]" onMouseDown={onClose}>
      <div className="modal-in w-full max-w-xl rounded-xl border border-line bg-bg shadow-2xl overflow-hidden" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Quick search">
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Icon name="search" size={20} className="text-muted" />
          <input ref={input} autoFocus value={qLive} onChange={(e) => setQ(e.target.value)} placeholder="Search customers, quotations, orders, products, pages…"
            className="flex-1 h-12 bg-transparent outline-none text-sm" aria-label="Search"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); go(results[sel]); }
              else if (e.key === 'Escape') onClose();
            }} />
          <kbd className="text-[10px] text-muted border border-line rounded px-1.5 py-0.5">Esc</kbd>
        </div>
        <ul ref={listRef} className="max-h-[50vh] overflow-y-auto p-1.5">
          {results.map((r, i) => (
            <li key={r.kind + r.href + r.label} data-i={i}>
              <button onMouseMove={() => setSel(i)} onClick={() => go(r)}
                className={cls('w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm', i === sel && 'bg-panel')}>
                <span className="min-w-0 truncate">{r.label}{r.hint && <span className="text-muted"> · {r.hint}</span>}</span>
                <span className="text-[11px] text-muted shrink-0">{r.kind}</span>
              </button>
            </li>
          ))}
          {!results.length && <li className="px-3 py-8 text-center text-sm text-muted">Nothing found for “{q}”.</li>}
        </ul>
        <div className="border-t border-line px-4 py-2 text-[11px] text-muted flex gap-4"><span>↑↓ move</span><span>Enter open</span><span>Esc close</span></div>
      </div>
    </div>
  );
}
