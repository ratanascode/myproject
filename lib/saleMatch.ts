/** Recognising the same sale recorded twice (converted quotation vs Excel invoice). No Excel reader needed. */
import { daysBetween } from './utils';

/** A line's design and colour as letters and digits only: "Cozy – 07-Pomegranate" (Excel) and "Cozy 07-Pomegranate" (quotation) both give "cozy07pomegranate". */
export const itemKey = (p?: string | null) => String(p ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
const designPart = (p?: string | null) => itemKey(String(p ?? '').split(/\s[–—-]\s/)[0]);
/**
 * The same sale recorded from a converted quotation and found in the Excel file: same customer, same design
 * (and colour, when both give it), same quantity and the same total (within 5 cents), dated close together
 * (the invoice usually comes a little after the quotation was converted).
 */
export function sameOrderLine(crm: { customer_id: string; product?: string | null; qty?: number | null; amount: number; date: string }, file: { customerId: string; product?: string | null; qty?: number | null; amount: number; date: string }, daysBefore = 14, daysAfter = 120) {
  if (crm.customer_id !== file.customerId) return false;
  if (Math.abs(+(crm.qty ?? 1) - +(file.qty ?? 1)) > 0.0005 || Math.abs(+crm.amount - +file.amount) > 0.05) return false;
  const d = daysBetween(crm.date, file.date);
  if (d < -daysBefore || d > daysAfter) return false;
  const a = itemKey(crm.product), b = itemKey(file.product);
  if (!a || !b) return false;
  if (a === b) return true;
  // one side without the colour, or the colour written differently: the design must still match
  const da = designPart(crm.product), dbp = designPart(file.product);
  return Math.min(da.length, dbp.length) >= 3 && (a.startsWith(dbp) || b.startsWith(da));
}
