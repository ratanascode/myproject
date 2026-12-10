/**
 * Excel files for the monthly management reports, laid out and styled like the sheets used before:
 * the "Sum of TOTAL" brand pivot, "<Month> Collection" and the "Employee Claim Form".
 * ExcelJS is loaded only when someone downloads, so pages stay light.
 */
import type { Pivot, ExpenseClaim } from './monthlyReports';
import { CLAIM_CATEGORIES, monthName } from './monthlyReports';

type ExcelNS = typeof import('exceljs');
type WS = import('exceljs').Worksheet;
type WB = import('exceljs').Workbook;

async function excel(): Promise<ExcelNS> {
  const m: any = await import('exceljs');
  return (m.default || m) as ExcelNS;
}

const day = (iso: string) => new Date(iso + 'T00:00:00Z'); // ExcelJS turns UTC dates into the same day in Excel
const argb = (hex: string) => 'FF' + hex.replace('#', '').toUpperCase();
const solid = (hex: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: argb(hex) } });
const thin = (hex = '#000000') => ({ style: 'thin' as const, color: { argb: argb(hex) } });
const box = (hex?: string) => ({ top: thin(hex), left: thin(hex), bottom: thin(hex), right: thin(hex) });
const colL = (n: number) => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; }; // 0 → A

/** A safe sheet name (Excel allows 31 characters and no : \ / ? * [ ]). */
const sheetName = (wb: WB, s: string) => {
  let n = s.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31).trim() || 'Sheet';
  for (let i = 2; wb.getWorksheet(n); i++) n = `${s.slice(0, 27)} (${i})`;
  return n;
};

// ---------- 1. sales by brand (pivot look) ----------
const NAVY = '#104861', LINE = '#C0D9E6';
const PIVOT_FMT = '"USD "#,##0;-"USD "#,##0;'; // nothing shown for 0, like an empty pivot cell

function pivotSheet(wb: WB, p: Pivot) {
  const ws = wb.addWorksheet(sheetName(wb, `Sales by brand ${p.year}`), { views: [{ showGridLines: false, state: 'frozen', xSplit: 1, ySplit: 4 }] });
  const font = { name: 'Aptos Narrow', size: 11 };
  ws.columns = [{ width: 26 }, ...Array.from({ length: 12 }, () => ({ width: 12.5 })), { width: 14.5 }];
  ws.getCell('A1').value = 'YEAR'; ws.getCell('B1').value = p.year;
  ['A1', 'B1', 'C1'].forEach((a) => { const c = ws.getCell(a); c.font = font; c.border = { bottom: thin(LINE) }; c.alignment = { horizontal: 'left' }; });
  const head = { ...font, bold: true, color: { argb: 'FFFFFFFF' } };
  const r3 = ws.getRow(3), r4 = ws.getRow(4);
  r3.getCell(1).value = 'Sum of TOTAL'; r3.getCell(2).value = 'Column Labels';
  r4.getCell(1).value = 'Row Labels';
  for (let m = 1; m <= 12; m++) r4.getCell(m + 1).value = m;
  r4.getCell(14).value = 'Grand Total';
  for (let c = 1; c <= 14; c++) for (const r of [r3, r4]) {
    const cell = r.getCell(c);
    cell.fill = solid(NAVY); cell.font = { ...head, bold: c === 1 && r === r3 }; cell.alignment = { horizontal: c === 1 || (r === r3 && c === 2) ? 'left' : 'right' };
  }
  r3.getCell(1).font = head;
  const first = 5;
  p.brands.forEach((b, i) => {
    const r = ws.getRow(first + i);
    r.getCell(1).value = b;
    const vals = p.cells.get(b)!;
    vals.forEach((v, m) => { if (Math.abs(v) > 0.000001) r.getCell(m + 2).value = +v.toFixed(2); });
    r.getCell(14).value = { formula: `SUM(B${first + i}:M${first + i})`, result: +p.rowTotal.get(b)!.toFixed(2) } as any;
    for (let c = 1; c <= 14; c++) { const cell = r.getCell(c); cell.font = font; cell.border = { bottom: thin(LINE) }; if (c > 1) cell.numFmt = PIVOT_FMT; }
  });
  const last = first + p.brands.length - 1, gt = ws.getRow(last + 1);
  gt.getCell(1).value = 'Grand Total';
  for (let m = 0; m < 12; m++) gt.getCell(m + 2).value = p.brands.length ? { formula: `SUM(${colL(m + 1)}${first}:${colL(m + 1)}${last})`, result: +p.colTotal[m].toFixed(2) } as any : 0;
  gt.getCell(14).value = p.brands.length ? { formula: `SUM(N${first}:N${last})`, result: +p.grand.toFixed(2) } as any : 0;
  for (let c = 1; c <= 14; c++) { const cell = gt.getCell(c); cell.font = { ...font, bold: true }; cell.border = { top: { style: 'double', color: { argb: argb(NAVY) } } }; if (c > 1) cell.numFmt = PIVOT_FMT; }
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.25, right: 0.25, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } };
}

// ---------- 2. collection ----------
export interface CollectionRow { date: string; customer: string; amount: number; note?: string | null }
const USD_ACC = '_([$USD]\\ * #,##0.00_);_([$USD]\\ * \\(#,##0.00\\);_([$USD]\\ * "-"??_);_(@_)';

function collectionSheet(wb: WB, ym: string, rows: CollectionRow[]) {
  const title = `${monthName(ym)} Collection`;
  const ws = wb.addWorksheet(sheetName(wb, title), { views: [{ showGridLines: false, zoomScale: 130 }] });
  const font = { name: 'Aptos Narrow', size: 11 };
  ws.columns = [{ width: 8.43 }, { width: 8.43 }, { width: 8.43 }, { width: 11.5 }, { width: 25.6 }, { width: 17 }, { width: 19.2 }];
  ws.mergeCells('D4:G5');
  const t = ws.getCell('D4');
  t.value = title; t.font = { ...font, size: 22, bold: true }; t.alignment = { horizontal: 'center', vertical: 'middle' };
  for (const a of ['D4', 'E4', 'F4', 'G4', 'D5', 'E5', 'F5', 'G5']) ws.getCell(a).border = box();
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const first = 6;
  // the rows, then one empty row (as in the old sheet), then the total
  const n = sorted.length + 1;
  for (let i = 0; i < n; i++) {
    const r = ws.getRow(first + i), x = sorted[i];
    if (x) { r.getCell(4).value = day(x.date); r.getCell(5).value = x.customer; r.getCell(6).value = +(+x.amount).toFixed(2); if (x.note) r.getCell(7).value = x.note; }
    for (let c = 4; c <= 7; c++) { const cell = r.getCell(c); cell.font = font; cell.border = box(); }
    r.getCell(4).numFmt = '[$-409]d\\-mmm\\-yy;@'; r.getCell(6).numFmt = USD_ACC;
  }
  const tr = first + n, total = sorted.reduce((a, x) => a + (+x.amount || 0), 0);
  ws.mergeCells(`D${tr}:E${tr}`);
  const lab = ws.getCell(`D${tr}`); lab.value = 'Total:'; lab.font = font; lab.alignment = { horizontal: 'right' };
  ws.getCell(`D${tr}`).border = box(); ws.getCell(`E${tr}`).border = box();
  const sum = ws.getCell(`F${tr}`);
  sum.value = { formula: `SUM(F${first}:F${tr - 1})`, result: +total.toFixed(2) } as any;
  sum.font = { ...font, size: 12, bold: true }; sum.fill = solid('#B8DCAB'); sum.numFmt = USD_ACC; sum.border = box();
  const g = ws.getCell(`G${tr}`); g.border = box(); g.font = font;
  ws.getRow(tr).height = 15.6;
  ws.pageSetup = { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } };
}

// ---------- 3. employee claim form ----------
export interface ClaimInput {
  ym: string;
  employee: string;
  rows: ExpenseClaim[];
  /** category columns to show; the others are hidden (as in the old sheet) */
  visible: string[];
  /** small PNG data URL */
  signature?: string | null;
  /** "02-Dec-2026" under the signature */
  signedOn?: string;
}
const LAV = '#CCCCFF', CYAN = '#CCFFFF';
const USD_Q = '_("USD"* #,##0.00_);_("USD"* \\(#,##0.00\\);_("USD"* "-"??_);_(@_)';
const CLAIM_WIDTHS = [10, 24.78, 19.55, 14.78, 13.44, 20.44, 20.44, 19.22, 14.55, 14.55, 17.11, 16.78, 26.78, 23.78, 23.78, 13.78, 56.78];

function claimSheet(wb: WB, x: ClaimInput) {
  const ws = wb.addWorksheet(sheetName(wb, 'Claim'), { views: [{ showGridLines: false, state: 'frozen', xSplit: 4, ySplit: 6 }] });
  const A = (size = 11, bold = false) => ({ name: 'Arial', size, bold });
  ws.columns = CLAIM_WIDTHS.map((width) => ({ width }));
  // category columns E..P; hide the ones not wanted
  CLAIM_CATEGORIES.forEach((c, i) => { ws.getColumn(5 + i).hidden = !x.visible.includes(c); });

  ws.mergeCells('B1:Q1');
  const t = ws.getCell('B1'); t.value = 'Employee Claim Form'; t.font = { ...A(16, true), underline: true }; t.alignment = { horizontal: 'center' };
  ws.getRow(1).height = 21; [2, 3, 4].forEach((r) => (ws.getRow(r).height = 17.4));
  const [yy] = x.ym.split('-');
  ws.getCell('A3').value = `Employee Name :  ${x.employee}`; ws.getCell('A3').font = A(14, true);
  ws.getCell('A4').value = `Month : ${monthName(x.ym)} - ${yy}`; ws.getCell('A4').font = A(14, true);

  const rows = [...x.rows].sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || '').localeCompare(b.created_at || ''));
  const H = 6, first = H + 1, n = rows.length, totalRow = first + n;
  const catOf = (r: ExpenseClaim) => ((CLAIM_CATEGORIES as readonly string[]).includes(r.category) ? r.category : 'Others');
  const tableRows = rows.map((r, i) => {
    const rr = first + i;
    const amount = r.amount_khr && r.rate ? { formula: `${r.amount_khr}/${r.rate}`, result: r.amount } : +r.amount;
    const cat = catOf(r);
    return [day(r.date), cat, amount, ...CLAIM_CATEGORIES.map((c, j) => ({ formula: `IF($C${rr}=${colL(4 + j)}$${H},$D${rr},0)`, result: c === cat ? r.amount : 0 })), r.remarks || ''];
  });
  const sumOf = (c: string) => rows.reduce((a, r) => a + (catOf(r) === c ? +r.amount || 0 : 0), 0);
  const total = rows.reduce((a, r) => a + (+r.amount || 0), 0);
  ws.addTable({
    name: 'ClaimTable', ref: `B${H}`, headerRow: true, totalsRow: true,
    style: { theme: 'TableStyleLight2', showRowStripes: true },
    columns: [
      { name: 'Date', filterButton: true, totalsRowLabel: '' } as any,
      { name: 'Category', filterButton: true, totalsRowLabel: 'Total:' } as any,
      { name: 'Amount', filterButton: true, totalsRowFunction: 'sum', totalsRowResult: +total.toFixed(2) } as any,
      ...CLAIM_CATEGORIES.map((c) => ({ name: c, filterButton: true, totalsRowFunction: 'sum', totalsRowResult: +sumOf(c).toFixed(2) } as any)),
      { name: 'Remarks', filterButton: true },
    ],
    rows: tableRows.length ? tableRows : [[null, null, null, ...CLAIM_CATEGORIES.map(() => null), null]],
  });
  const lastData = Math.max(first, totalRow - 1), tRow = tableRows.length ? totalRow : totalRow + 1;
  ws.getCell(`C${tRow}`).value = 'Total:';

  // styles, as in the old sheet: № and Date lavender, category columns and Remarks light cyan, thin black borders
  const style = (r: number, c: number, s: { fill?: string; fmt?: string; bold?: boolean; h?: 'left' | 'center' | 'right'; wrap?: boolean; borders?: boolean }) => {
    const cell = ws.getRow(r).getCell(c);
    cell.font = A(11, !!s.bold);
    if (s.fill) cell.fill = solid(s.fill);
    if (s.fmt) cell.numFmt = s.fmt;
    cell.alignment = { horizontal: s.h, vertical: 'middle', wrapText: s.wrap };
    if (s.borders !== false) cell.border = box();
  };
  style(H, 1, { fill: LAV, bold: true, h: 'center' }); ws.getCell(`A${H}`).value = '№';
  style(H, 2, { fill: LAV, bold: true, h: 'center', wrap: true });
  style(H, 3, { bold: true, h: 'center', wrap: true }); style(H, 4, { bold: true, h: 'center', wrap: true });
  for (let c = 5; c <= 17; c++) style(H, c, { fill: CYAN, bold: true, h: 'center', wrap: true });
  for (let r = first; r <= lastData; r++) {
    if (tableRows.length) { ws.getCell(`A${r}`).value = r - H; style(r, 1, { fill: LAV, h: 'center' }); }
    style(r, 2, { fill: LAV, fmt: '[$-C09]dd\\-mmm\\-yy;@', h: 'center' });
    style(r, 3, { h: 'left', wrap: true });
    style(r, 4, { fmt: '0.00_);\\(0.00\\)', h: 'right' });
    for (let c = 5; c <= 16; c++) style(r, c, { fill: CYAN, fmt: USD_Q });
    style(r, 17, { fill: CYAN, wrap: true });
  }
  style(tRow, 3, {}); style(tRow, 4, { fmt: '_(* #,##0.00_);_(* \\(#,##0.00\\);_(* "-"??_);_(@_)', h: 'right' });
  for (let c = 5; c <= 16; c++) style(tRow, c, { fill: CYAN, fmt: USD_Q });
  style(tRow, 17, { fill: CYAN });
  (ws as any).dataValidations.add(`C${first}:C${lastData}`, { type: 'list', allowBlank: true, showErrorMessage: true, formulae: [`$E$${H}:$P$${H}`] });

  // signatures
  const s = tRow + 2;
  for (let r = s; r <= s + 10; r++) ws.getRow(r).height = 15.6;
  ws.getCell(`A${s}`).value = 'Signed by Employee:'; ws.getCell(`G${s}`).value = 'Checked by:'; ws.getCell(`L${s}`).value = 'Approved by:';
  [`A${s}`, `G${s}`, `L${s}`].forEach((a) => (ws.getCell(a).font = A(12, true)));
  ws.getCell(`A${s + 7}`).value = `Date: ${x.signedOn || ''}`.trim(); ws.getCell(`G${s + 7}`).value = 'Date:'; ws.getCell(`L${s + 7}`).value = 'Date:';
  [`A${s + 7}`, `G${s + 7}`, `L${s + 7}`].forEach((a) => (ws.getCell(a).font = A(12)));
  if (x.signature && /^data:image\/(png|jpe?g);base64,/.test(x.signature)) {
    const ext = /^data:image\/png/.test(x.signature) ? 'png' : 'jpeg';
    const id = wb.addImage({ base64: x.signature, extension: ext });
    const size = imageSize(x.signature);
    const h = 60, w = Math.min(170, Math.round(size ? (size.w / size.h) * h : 150));
    ws.addImage(id, { tl: { col: 0.25, row: s + 0.2 } as any, ext: { width: w, height: h }, editAs: 'oneCell' } as any);
  }
  // one page when it fits (as the old form printed); longer months continue on more pages
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: n > 45 ? 0 : 1, margins: { left: 0.25, right: 0.25, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } };
}

/** Width and height of a PNG/JPEG data URL, read from its header (no browser needed). */
function imageSize(dataUrl: string): { w: number; h: number } | null {
  try {
    const b64 = dataUrl.split(',')[1];
    const bin = typeof atob === 'function' ? atob(b64.slice(0, 60000)) : Buffer.from(b64, 'base64').toString('binary');
    const u = (i: number) => bin.charCodeAt(i);
    if (bin.slice(1, 4) === 'PNG') return { w: (u(16) << 24) | (u(17) << 16) | (u(18) << 8) | u(19), h: (u(20) << 24) | (u(21) << 16) | (u(22) << 8) | u(23) };
    for (let i = 2; i < bin.length - 9;) {
      if (u(i) !== 0xff) return null;
      const m = u(i + 1), len = (u(i + 2) << 8) | u(i + 3);
      if (m >= 0xc0 && m <= 0xc3) return { h: (u(i + 5) << 8) | u(i + 6), w: (u(i + 7) << 8) | u(i + 8) };
      i += 2 + len;
    }
  } catch {}
  return null;
}

export interface ReportParts {
  pivot?: Pivot;
  collection?: { ym: string; rows: CollectionRow[] };
  claim?: ClaimInput;
}

/** One workbook with the chosen reports, each on its own sheet. */
export async function reportWorkbook(parts: ReportParts): Promise<ArrayBuffer> {
  const E = await excel();
  const wb = new E.Workbook();
  wb.creator = 'Sales CRM';
  wb.created = new Date();
  if (parts.pivot) pivotSheet(wb, parts.pivot);
  if (parts.collection) collectionSheet(wb, parts.collection.ym, parts.collection.rows);
  if (parts.claim) claimSheet(wb, parts.claim);
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
