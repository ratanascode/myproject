import { bestSellers, expensesIn, paidOn } from './report';
import { r2, sum, usd } from './utils';
import type { Expense, Ingredient, Order } from './types';

/** The evening report text, used by the "Send now" button and the daily cloud job. */
export function dailyReportText(shopName: string, day: string, orders: Order[], expenses: Expense[], ingredients: Ingredient[]) {
  const paid = paidOn(orders, day, day);
  const income = r2(sum(paid, (o) => o.total));
  const exp = r2(sum(expensesIn(expenses, day, day), (e) => e.amount));
  const by: Record<string, number> = {};
  for (const o of paid) { const m = o.payment?.method || 'cash'; by[m] = r2((by[m] || 0) + o.total); }
  const low = ingredients.filter((g) => g.qty <= g.min);
  const best = bestSellers(paid, 3);
  return [
    `☕ ${shopName} — ${day}`,
    ``,
    `💰 Income: ${usd(income)} (${paid.length} orders)`,
    ...Object.entries(by).map(([m, v]) => `   • ${m.toUpperCase()}: ${usd(v)}`),
    `🧾 Expenses: ${usd(exp)}`,
    `📈 Profit: ${usd(r2(income - exp))}`,
    best.length ? `\n🏆 Best sellers: ${best.map((b) => `${b.name} ×${b.qty}`).join(', ')}` : '',
    low.length ? `\n⚠️ Low stock: ${low.map((g) => `${g.name} (${g.qty} ${g.unit})`).join(', ')}` : `\n✅ Stock OK`,
  ].filter((x) => x !== '').join('\n');
}
