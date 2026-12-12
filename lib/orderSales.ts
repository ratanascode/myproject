'use client';
import { db } from './db';
import { sameOrderLine } from './salesSync';
import { today } from './utils';
import type { Order, Sale } from './types';

/**
 * Count an order in sales: one sales line per order line (the order's total shared out, so discounts and tax
 * are included). A line already in the sales from your Excel file (same customer, design, quantity and total,
 * dated close by) is not added again; the Excel sync later recognises the lines added here the same way.
 */
export async function recordOrderSales(o: Pick<Order, 'id' | 'number' | 'customer_id' | 'items' | 'total' | 'rate' | 'sales_person'>, opts: { date?: string; by?: string | null } = {}) {
  const date = opts.date || today();
  const sub = o.items.reduce((a, b) => a + (+b.amount || 0), 0) || 1;
  const lines = o.items.map((it) => ({
    invoice_no: o.number, date, customer_id: o.customer_id, brand: it.brand || 'Other', product: it.name, sku: it.sku, qty: it.qty, unit_price: it.price,
    amount: +(((+it.amount || 0) / sub) * o.total).toFixed(2), cost: null, sales_person: o.sales_person || opts.by || null, rate: o.rate, order_id: o.id, import_id: null,
  }));
  const all = await db.all<Sale>('sales', 15_000).catch(() => [] as Sale[]);
  if (all.some((s) => s.order_id === o.id)) return { recorded: 0, skipped: 0, total: 0, already: true };
  const excel = all.filter((x) => !!x.import_id && x.import_id.startsWith('live:') && x.customer_id === o.customer_id);
  const used = new Set<string>();
  const fresh = lines.filter((l) => {
    const hit = excel.find((x) => !used.has(x.id) && sameOrderLine(l, { customerId: x.customer_id, product: x.product, qty: x.qty, amount: x.amount, date: x.date }, 90, 120));
    if (hit) { used.add(hit.id); return false; }
    return true;
  });
  if (fresh.length) await db.insert('sales', fresh);
  return { recorded: fresh.length, skipped: lines.length - fresh.length, total: fresh.reduce((a, l) => a + l.amount, 0), already: false };
}
