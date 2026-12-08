import { Grid, key, mergeAt } from './grid';
import type { Customer } from './types';

/** Lines for a "Bill to" box: name · company/contact · Tel · address (empty lines left out). */
export function billToLines(c: Partial<Customer> | null | undefined): string[] {
  if (!c) return [];
  const second = [c.company && c.company.trim().toLowerCase() !== (c.name || '').trim().toLowerCase() ? c.company : '', c.contact_person ? `Attn: ${c.contact_person}` : ''].filter(Boolean).join(' · ');
  return [c.name || '', second, c.phone ? `Tel: ${c.phone}` : '', c.address || ''].filter(Boolean);
}

export const missingDetails = (c: Partial<Customer>) =>
  [!c.contact_person && 'contact person', !c.phone && 'phone', !c.address && 'address'].filter(Boolean) as string[];

/**
 * Put the customer's details into the "Bill to" box of a quotation/invoice page.
 * Works with the built-in design and with saved layouts (merged boxes, extra or fewer rows).
 */
export function fillBillTo(g: Grid, c: Partial<Customer>): Grid | null {
  const hit = Object.entries(g.cells).find(([, cell]) => /BILL TO|ជូនចំពោះ|CUSTOMER\s*:?$/i.test(cell.v || ''));
  if (!hit) return null;
  const [hr, col] = hit[0].split(',').map(Number);
  const headM = mergeAt(g, hr, col);
  let r = hr + (headM ? headM.rs : 1);
  // collect the cells below the heading that belong to the same box
  const slots: { k: string; cap: number }[] = [];
  for (let n = 0; n < 8 && r < g.rows.length; n++) {
    const m = mergeAt(g, r, col);
    if (m && (m.r !== r || m.c !== col)) break; // part of something else
    const cell = g.cells[key(r, col)];
    const s = cell?.s || {};
    const text = (cell?.v || '').trim();
    if (/^(No\.?|Code|Description|ITEM|TERMS)/i.test(text)) break; // reached the item table
    const boxed = s.bl || s.br || s.bt || s.bb;
    if (!boxed && !text && n > 0 && g.rows[r] < 5) break; // empty spacer row = end of box
    slots.push({ k: key(r, col), cap: m ? Math.max(1, Math.floor(g.rows.slice(r, r + m.rs).reduce((a, b) => a + b, 0) / 4.5)) : 1 });
    const rows = m ? m.rs : 1;
    r += rows;
    if (s.bb) break; // bottom line of the box
  }
  if (!slots.length) return null;
  const cells = { ...g.cells };
  // boxes whose lines carry their own labels: fill each label
  const LABEL = /^\s*(Name|Company(?: Name)?|Attn|Contact(?: person)?|Address|Tel|Phone|Mobile)\s*:/i;
  const labelled = slots.filter((sl) => LABEL.test(cells[sl.k]?.v || ''));
  if (labelled.length >= 2) {
    labelled.forEach((sl) => {
      const label = LABEL.exec(cells[sl.k].v)![1].toLowerCase();
      const v = label === 'name' || label.startsWith('contact') || label === 'attn' ? c.contact_person || c.name : label.startsWith('company') ? c.company || c.name
        : label === 'address' ? c.address : c.phone;
      cells[sl.k] = { ...cells[sl.k], v: `${LABEL.exec(cells[sl.k].v)![0].trim()} ${v || ''}` };
    });
    return { ...g, cells };
  }
  const lines = billToLines(c);
  let i = 0;
  slots.forEach((slot, si) => {
    const last = si === slots.length - 1;
    const take = last ? lines.slice(i) : lines.slice(i, i + slot.cap);
    i += take.length;
    const old = cells[slot.k];
    const multi = take.length > 1;
    cells[slot.k] = { v: take.join('\n'), s: { ...(old?.s || {}), ...(multi ? { wrap: true, va: 'top' } : {}) } };
  });
  return { ...g, cells };
}
