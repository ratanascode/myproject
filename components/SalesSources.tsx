'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { db } from '@/lib/db';
import { deleteWithUndo } from '@/lib/undo';
import { cls } from '@/lib/utils';
import { Badge, Btn } from './ui';
import { confirmDialog } from './Confirm';
import type { ImportRecord, Order, Sale } from '@/lib/types';

/** Where a sales line came from. */
export type SaleSource = 'excel' | 'order' | 'upload' | 'hand';
export const isExcelSale = (s: Pick<Sale, 'import_id'>) => !!s.import_id && s.import_id.startsWith('live:');
export const SOURCE_LABEL: Record<SaleSource, string> = {
  excel: 'Your Excel file', order: 'Orders made in the CRM', upload: 'Invoices from PDF and other uploads', hand: 'Typed in by hand or older data',
};

/** Uploads (Data Import, invoices from PDF) and which sales lines each one made. */
export function useUploads() {
  const [imports, setImports] = useState<ImportRecord[]>([]);
  useEffect(() => { db.list<ImportRecord>('imports').then(setImports).catch(() => {}); }, []);
  return useMemo(() => {
    const byId = new Map(imports.map((i) => [i.id, i]));
    const bySale = new Map<string, ImportRecord>();
    imports.forEach((i) => (i.created_ids || []).forEach((x) => bySale.set(String(x).replace(/^sales:/, ''), i)));
    return { byId, bySale };
  }, [imports]);
}

const norm = (v?: string | null) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Ways to recognise the same sale saved twice: same day + customer + quantity + total, or same invoice + customer + quantity + total/design. */
function sameSaleKeys(s: Sale): string[] {
  const q = (+(s.qty ?? 1)).toFixed(3), a = (+s.amount).toFixed(2), inv = norm(s.invoice_no), design = norm(String(s.product || '').split(/\s[–-]\s/)[0]);
  const out = [`d|${s.date}|${s.customer_id}|${q}|${a}`];
  if (inv) out.push(`i|${inv}|${s.customer_id}|${q}|${a}`, `p|${inv}|${s.customer_id}|${design}|${q}`);
  return out;
}

export function sourceOf(s: Sale, up: ReturnType<typeof useUploads>): { kind: SaleSource; upload?: ImportRecord } {
  if (isExcelSale(s)) return { kind: 'excel' };
  if (s.order_id) return { kind: 'order' };
  const u = (s.import_id && up.byId.get(s.import_id)) || up.bySale.get(s.id);
  return u ? { kind: 'upload', upload: u } : { kind: 'hand' };
}

/**
 * "Where these sales come from": splits a list of sales lines (e.g. the Sales page with its filters) into
 * your Excel file, orders made in the CRM, uploads (PDF invoices, Data Import) and lines typed by hand,
 * so a total that differs from the Excel pivot can be explained line by line.
 */
export function SalesSources({ rows, all, orders, cname, show, onShow, defaultOpen }: { rows: Sale[]; all: Sale[]; orders: Order[]; cname: Map<string, string>; show: SaleSource | ''; onShow: (k: SaleSource | '') => void; defaultOpen?: boolean }) {
  const { money, can, audit, me } = useApp();
  const up = useUploads();
  const [open, setOpen] = useState(!!defaultOpen);
  // every sale the Excel link holds, by the ways the same sale could be recognised
  const excelKeys = useMemo(() => new Set(all.filter(isExcelSale).flatMap(sameSaleKeys)), [all]);
  const inExcel = (s: Sale) => sameSaleKeys(s).some((k) => excelKeys.has(k));
  const g = useMemo(() => {
    const sum: Record<SaleSource, { total: number; n: number }> = { excel: { total: 0, n: 0 }, order: { total: 0, n: 0 }, upload: { total: 0, n: 0 }, hand: { total: 0, n: 0 } };
    const files = new Map<string, number>();
    const byOrder = new Map<string, Sale[]>();
    const byUpload = new Map<string, { u: ImportRecord; rows: Sale[] }>();
    rows.forEach((s) => {
      const { kind, upload } = sourceOf(s, up);
      sum[kind].total += s.amount; sum[kind].n++;
      if (kind === 'excel') files.set(s.import_id!.slice(5), (files.get(s.import_id!.slice(5)) || 0) + s.amount);
      if (kind === 'order') byOrder.set(s.order_id!, [...(byOrder.get(s.order_id!) || []), s]);
      if (kind === 'upload' && upload) { const x = byUpload.get(upload.id) || { u: upload, rows: [] }; x.rows.push(s); byUpload.set(upload.id, x); }
    });
    return { sum, files, byOrder, byUpload, total: rows.reduce((a, s) => a + s.amount, 0) };
  }, [rows, up]);
  const extra = g.total - g.sum.excel.total;
  if (!g.sum.excel.n || Math.abs(extra) < 0.005) return null;   // only needed when the total mixes Excel with other sources
  const orderById = new Map(orders.map((o) => [o.id, o]));
  const canDel = can('import', 'delete') || me?.role === 'admin';
  const removeLines = async (list: Sale[], what: string) => {
    if (!(await confirmDialog({ title: `Remove ${what} from sales?`, message: 'Only these sales lines go; your Excel file and the upload history are not touched. You can undo.', confirmLabel: 'Remove from sales', danger: true }))) return;
    await deleteWithUndo({ table: 'sales', rows: list, label: `${list.length} sales line${list.length === 1 ? '' : 's'}`, audit });
  };
  const removeOrders = async (list: Sale[], what: string) => {
    if (!(await confirmDialog({ title: `Remove ${what} from sales?`, message: 'The order itself stays (delivery, payment, documents). Only these sales lines go, so they stop counting in the dashboard and reports. You can undo.', confirmLabel: 'Remove from sales', danger: true }))) return;
    await deleteWithUndo({ table: 'sales', rows: list, label: `${list.length} sales line${list.length === 1 ? '' : 's'} from ${what}`, audit });
  };
  const row = (k: SaleSource, note?: React.ReactNode) => g.sum[k].n > 0 && (
    <li className={cls('flex flex-wrap items-center gap-x-3 gap-y-1 py-2', show === k && 'font-medium')}>
      <span className={cls('h-2 w-2 rounded-full shrink-0', k === 'excel' ? 'bg-ok' : 'bg-warn')} aria-hidden="true" />
      <span className="flex-1 min-w-0">{SOURCE_LABEL[k]}{note}</span>
      <span className="text-xs text-muted tabular-nums">{g.sum[k].n.toLocaleString()} line{g.sum[k].n === 1 ? '' : 's'}</span>
      <span className="tabular-nums w-32 text-right">{money(g.sum[k].total, undefined, 'USD')}</span>
      <button type="button" className="text-xs underline text-muted hover:text-fg w-16 text-right" onClick={() => onShow(show === k ? '' : k)}>{show === k ? 'Show all' : 'Show'}</button>
    </li>
  );
  return (
    <section className="surface mb-4" aria-label="Where these sales come from">
      <header className="flex flex-wrap items-center gap-2 px-5 py-3">
        <Badge tone="warn" dot>Not all from Excel</Badge>
        <p className="text-sm flex-1 min-w-0">This total includes <b className="tabular-nums">{money(extra, undefined, 'USD')}</b> that isn’t from your Excel file. That’s why it differs from your Excel total.</p>
        <Btn onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide details' : 'Show where it comes from'}</Btn>
      </header>
      {open && <div className="px-5 pb-4 border-t border-line/70">
        <ul className="divide-y divide-line/70 text-sm">
          {row('excel', g.files.size ? <span className="text-xs text-muted"> · {Array.from(g.files.keys()).join(', ')}</span> : null)}
          {row('order')}
          {row('upload')}
          {row('hand')}
          <li className="flex items-center gap-3 py-2 font-semibold"><span className="w-2" /><span className="flex-1">Total shown</span><span className="tabular-nums w-32 text-right">{money(g.total, undefined, 'USD')}</span><span className="w-16" /></li>
        </ul>

        {g.byOrder.size > 0 && <div className="mt-4">
          <h3 className="text-sm font-medium">Orders made in the CRM</h3>
          <p className="text-xs text-muted mt-0.5">When a quotation becomes an order, the CRM can record it as a sale. Your sales come from Excel, so if this invoice is (or will be) in your Excel file too, it counts twice. Remove it from sales; the order itself stays.</p>
          <div className="overflow-x-auto mt-2"><table className="tbl">
            <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th className="num">Lines</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{Array.from(g.byOrder).map(([id, list]) => {
              const o = orderById.get(id);
              return <tr key={id}><td className="font-medium">{o?.number || list[0].invoice_no}</td><td className="text-muted whitespace-nowrap">{list[0].date}</td><td><Link className="hover:underline" href={`/customers/${list[0].customer_id}`}>{cname.get(list[0].customer_id) || list[0].customer_name || 'Customer'}</Link></td>
                <td className="num">{list.length}</td><td className="num">{money(list.reduce((a, s) => a + s.amount, 0), undefined, 'USD')}</td>
                <td className="text-right">{canDel && <Btn variant="ghost" className="text-xs" onClick={() => removeOrders(list, o?.number || 'this order')}>Remove from sales</Btn>}</td></tr>;
            })}</tbody>
          </table></div>
          {canDel && g.byOrder.size > 1 && <Btn className="mt-2" variant="danger" onClick={() => removeOrders(Array.from(g.byOrder.values()).flat(), `${g.byOrder.size} orders`)}>Remove all {g.byOrder.size} from sales</Btn>}
        </div>}

        {g.byUpload.size > 0 && (() => {
          const lines = Array.from(g.byUpload.values()).flatMap(({ u, rows }) => rows.map((x) => ({ u, s: x, twice: inExcel(x) })));
          const twice = lines.filter((x) => x.twice).map((x) => x.s);
          return <div className="mt-4">
            <h3 className="text-sm font-medium">Invoices from PDF and other uploads</h3>
            <p className="text-xs text-muted mt-0.5">Lines added by uploading a file, not by your Excel link. <b className="text-fg">Counted twice</b> means your Excel file has the same sale (same day, customer, quantity and amount, or same invoice), so this copy should go. <b className="text-fg">Only here</b> means your Excel doesn’t have it: add it to Excel, or remove it if it’s wrong.</p>
            <div className="overflow-x-auto mt-2"><table className="tbl">
              <thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Design</th><th className="num">Qty</th><th className="num">Amount</th><th>Uploaded file</th><th /><th /></tr></thead>
              <tbody>{lines.slice(0, 200).map(({ u, s: x, twice: tw }) => <tr key={x.id}>
                <td className="whitespace-nowrap text-muted">{x.date}</td><td className="whitespace-nowrap">{x.invoice_no || <span className="text-muted">—</span>}</td>
                <td><Link className="hover:underline" href={`/customers/${x.customer_id}`}>{cname.get(x.customer_id) || x.customer_name || 'Customer'}</Link></td>
                <td className="max-w-[220px] truncate" title={x.product}>{x.product}</td><td className="num">{x.qty}</td><td className="num">{money(x.amount, undefined, 'USD')}</td>
                <td className="text-xs text-muted max-w-[180px] truncate" title={u.filename}>{u.filename} · {(u as any).created_at?.slice(0, 10) || ''}</td>
                <td>{tw ? <Badge tone="warn" dot>Counted twice</Badge> : <Badge>Only here</Badge>}</td>
                <td className="text-right">{canDel && <Btn variant="ghost" className="text-xs" onClick={() => removeLines([x], `this ${money(x.amount, undefined, 'USD')} line`)}>Remove</Btn>}</td>
              </tr>)}</tbody>
            </table></div>
            {canDel && twice.length > 0 && <Btn className="mt-2" variant="danger" onClick={() => removeLines(twice, `${twice.length} line${twice.length === 1 ? '' : 's'} counted twice`)}>Remove the {twice.length} counted twice ({money(twice.reduce((a, x) => a + x.amount, 0), undefined, 'USD')})</Btn>}
          </div>;
        })()}

        {g.sum.hand.n > 0 && <p className="text-xs text-muted mt-4">“Typed in by hand or older data”: lines added on this page or by an upload whose history was cleared. Press “Show” beside it to list them.</p>}
      </div>}
    </section>
  );
}
