import { Cell, CellStyle, Grid, Merge, key, ref } from './grid';

/**
 * Ready-made quotation designs. "Acacia quote": the Branch of Acacia Fabrics quote — serif type, blue QUOTE title,
 * navy bars, a date / quote # / customer ID / valid box, a CUSTOMER box, Description · Quant. · Price (retail) ·
 * Price (discount) · Amount with striped rows, Subtotal · Discnt. · TOTAL (no VAT), the exchange rate and the total
 * in riels, a terms box with space to sign, and a thank-you footer.
 *
 * Built with real values for one quotation, or with {{tokens}} to save as a layout (fromLayout fills them).
 */
export type AcaciaInfo = {
  company: { name: string; address?: string; phone?: string; email?: string; website?: string };
  number: string; date: string; validDays: string | number; customerId?: string; preparedBy?: string;
  customer?: { name?: string; company?: string; contact_person?: string; phone?: string; address?: string } | null;
  itemRows?: number;
  terms?: string[];
};

export const ACACIA = { navy: '#3d4e8a', title: '#7f8fcb', total: '#d6dcf0', stripe: '#f1f1f1', ink: '#3a3a3a', font: 'Times New Roman' };
export const ACACIA_TERMS = [
  '1. Customer will be billed after indicating acceptance of this quote',
  '2. Payment will be due prior to delivery of service and goods',
  '3. Please fax or mail the signed price quote to the address above',
];

/** A long address on two lines, broken at the comma nearest the middle (as on the sheet). Kept as typed if it has a line break. */
export function twoLines(a: string): string {
  if (a.includes('\n') || a.length < 60) return a;
  const mid = (a.length + 'Address: '.length) / 2 - 'Address: '.length;
  let best = -1;
  for (let i = a.indexOf(','); i >= 0; i = a.indexOf(',', i + 1)) if (best < 0 || Math.abs(i - mid) < Math.abs(best - mid)) best = i;
  return best < 0 ? a : `${a.slice(0, best + 1)}\n${a.slice(best + 1).trim()}`;
}

/** "Name: …", "Company Name: …", "Address: …", "Tel: …" for the CUSTOMER box. */
export function customerLines(c?: AcaciaInfo['customer']): string[] {
  return [
    `Name: ${c?.contact_person || c?.name || ''}`,
    `Company Name: ${c?.company || c?.name || ''}`,
    `Address: ${c?.address || ''}`,
    `Tel: ${c?.phone || ''}`,
  ];
}

export function buildAcaciaQuote(t: AcaciaInfo): Grid {
  const cols = [31, 67.6, 22.9, 23.9, 21.1, 33.5];  // 200 mm on a 5 mm margin, like the Excel sheet: description = first two columns
  const rows: number[] = [];
  const cells: Record<string, Cell> = {};
  const merges: Merge[] = [];
  const F = ACACIA.font;
  let r = 0;
  const set = (c: number, v: string, s: CellStyle = {}) => (cells[key(r, c)] = { v, s: { font: F, size: 10, ...s } });
  const merge = (c: number, cs: number, rs = 1) => { if (cs > 1 || rs > 1) merges.push({ r, c, rs, cs }); };
  const row = (h: number) => { rows.push(h); r++; };
  const info = (label: string, value: string, fmt?: CellStyle['fmt']) => {
    set(3, label, { ha: 'right', size: 10.5 }); merge(3, 2);
    set(5, value, { ha: 'center', size: 10, bt: 1, bb: 1, bl: 1, br: 1, ...(fmt ? { fmt } : {}) });
  };

  // ---- company and quote details
  set(0, t.company.name, { size: 20, color: ACACIA.ink, va: 'bottom' }); merge(0, 4);
  set(4, 'QUOTE', { size: 28, b: true, color: ACACIA.title, ha: 'right', va: 'bottom' }); merge(4, 2); row(11);
  row(2);
  set(0, `Address: ${twoLines(t.company.address || '')}`, { wrap: true, va: 'top' }); merges.push({ r, c: 0, rs: 2, cs: 4 }); row(4.6);
  set(4, 'DATE', { ha: 'right', size: 10.5 }); set(5, t.date, { ha: 'center', size: 10, bt: 1, bb: 1, bl: 1, br: 1, fmt: 'dmy' }); row(4.6);
  set(0, `Website: ${t.company.website || ''}`); merge(0, 3); info('QUOTE #', t.number); row(4.8);
  set(0, `Phone: ${t.company.phone || ''}`); merge(0, 3); info('CUSTOMER ID', t.customerId || 'NA'); row(4.8);
  set(0, `Email: ${t.company.email || ''}`); merge(0, 3); info('VALID', `${t.validDays} days`); row(4.8);
  set(0, `Prepared by: ${t.preparedBy || ''}`); merge(0, 3); row(4.8);
  row(5);

  // ---- customer
  set(0, 'CUSTOMER', { b: true, size: 10.5, shade: ACACIA.navy, color: '#ffffff' }); row(5.2);
  customerLines(t.customer).forEach((line) => { set(0, line); merge(0, 3); row(5); });
  row(5.5);

  // ---- items
  const head = (c: number, v: string, s: CellStyle = {}) => set(c, v, { b: true, size: 11, shade: ACACIA.navy, color: '#ffffff', ha: 'center', va: 'middle', wrap: true, ...s });
  // two header rows so "(RETAIL)" and "(DISCOUNT.)" sit small under PRICE, as on the sheet
  head(0, 'DESCRIPTION', { ha: 'left', br: 1 }); merge(0, 2, 2);
  head(2, 'QUANT.'); merge(2, 1, 2);
  head(3, 'PRICE', { va: 'bottom' }); head(4, 'PRICE', { va: 'bottom' });
  head(5, 'AMOUNT'); merge(5, 1, 2);
  row(6.6);
  head(3, '(RETAIL)', { size: 7.5, va: 'top' }); head(4, '(DISCOUNT.)', { size: 7.5, va: 'top' });
  row(5.8);
  const itemStart = r, n = t.itemRows ?? 10;
  for (let i = 0; i < n; i++) {
    const shade = i % 2 === 1 ? ACACIA.stripe : undefined;
    const last = i === n - 1 ? { bb: 1 as const } : {};
    const b: CellStyle = { shade, br: 1, ...last };
    set(0, '', { ...b, bl: 1, wrap: false }); merge(0, 2);
    set(2, '', { ...b, ha: 'center', fmt: 'n2' });
    set(3, '', { ...b, ha: 'center', fmt: 'n2' });
    set(4, `=${ref(r, 3)}*(1-DISC)`, { ...b, ha: 'right', fmt: 'acct', hz: true });
    set(5, `=${ref(r, 2)}*${ref(r, 4)}`, { ...b, ha: 'right', fmt: 'acct', hz: true });
    row(5.2);
  }
  const itemEnd = r - 1;

  // ---- totals (no VAT)
  set(4, 'Subtotal', { size: 10.5 }); set(5, `=SUM(${ref(itemStart, 5)}:${ref(itemEnd, 5)})`, { ha: 'right', fmt: 'acct' }); const sub = r; row(4.9);
  set(4, 'Discnt.', { size: 10.5, u: true, bb: 1 }); set(5, '0', { ha: 'right', fmt: 'acct' }); const disc = r; row(4.9);
  set(4, 'TOTAL', { size: 12, b: true }); set(5, `=${ref(sub, 5)}-${ref(disc, 5)}`, { ha: 'right', fmt: 'acct', b: true, shade: ACACIA.total }); const tot = r; row(5.3);
  set(2, 'Exchange Rate 1 USD =', { ha: 'right', size: 10.5 }); merge(2, 3); set(5, '=RATE', { ha: 'right', fmt: 'acct', sym: 'KHR', dp: 0, size: 10.5 }); row(4.9);
  set(3, 'Total in Riels', { ha: 'right', size: 10 }); merge(3, 2); set(5, `=${ref(tot, 5)}*RATE`, { ha: 'right', fmt: 'acct', sym: 'KHR', dp: 2, size: 10 }); row(4.9);

  // ---- terms and signature
  set(0, 'TERMS AND CONDITIONS', { b: true, size: 10.5, shade: ACACIA.navy, color: '#ffffff', bt: 1, bl: 1, br: 1, bb: 1 }); merge(0, 2); row(5.2);
  [...(t.terms?.length ? t.terms : ACACIA_TERMS), 'Customer Acceptance (sign below):'].forEach((line) => { set(0, line, { bl: 1, br: 1 }); merge(0, 2); row(4.6); });
  set(0, '', { bl: 1, br: 1, bb: 1 }); merge(0, 2); row(9);
  set(0, 'Name:', { va: 'top', bl: 1, br: 1, bb: 1 }); merge(0, 2); row(21);

  // ---- footer
  row(30);
  set(0, 'If you have any questions about this price quote, please contact above address', { ha: 'center', size: 10 }); merge(0, 6); row(5.5);
  set(0, 'Thank You For Your Business!', { ha: 'center', size: 12.5, b: true, i: true }); merge(0, 6); row(6.5);

  return {
    cols, rows, cells, merges, margin: 5,
    meta: { itemStart, itemEnd, col: { no: -1, sku: -1, name: 0, unit: -1, qty: 2, price: 4, amount: 5, retail: 3 }, totalCell: key(tot, 5), discountCell: key(disc, 5) },
  };
}

/** The same design as a layout to save: details are {{tokens}} that each new quotation fills in. */
export function acaciaLayout(o: { company: AcaciaInfo['company']; terms?: string[] }): Grid {
  return buildAcaciaQuote({ company: o.company, number: '{{number}}', date: '{{date}}', validDays: '{{valid_days}}', preparedBy: '{{sales_person}}', customer: null, terms: o.terms });
}
