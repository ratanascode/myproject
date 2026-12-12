'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { cache, db } from '@/lib/db';
import { customerKey, loadResolver } from '@/lib/customers';
import {
  brandPivot, Basis, CLAIM_CATEGORIES, claimTotals, DEFAULT_CLAIM_RATE, ExpenseClaim, FULL_MONTHS, monthName, NO_BRAND,
  parseClaimFile, parseCollectionFile, Payment, shrinkImage, usd0, usd2, type ClaimFile, type ImportedPayment,
} from '@/lib/monthlyReports';
import { ymAdd } from '@/lib/monthly';
import { cls, download, MONTHS, today } from '@/lib/utils';
import { Badge, Btn, Card, Check, Crumbs, Empty, Field, Input, Modal, PageHeader, PageSkeleton, Segmented, Select, Tabs } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { toast } from '@/components/Toast';
import { confirmDialog } from '@/components/Confirm';
import type { Profile } from '@/lib/types';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** the category columns the old claim form showed */
const DEFAULT_COLUMNS = ['Petrol', 'Hotel', 'Travelling Expenses', 'Tuk Tuk Delivery', 'Others'];
type Tab = 'brand' | 'collection' | 'claim';
type ClaimPrefs = { rate?: number; columns?: string[]; signature?: string | null };

const isMissing = (e: any) => /does not exist|schema cache|PGRST205|42P01/i.test(`${e?.message || e} ${e?.code || ''}`);
const num = (s: string) => { const x = parseFloat(String(s).replace(/[$៛,\s]|usd|khr/gi, '')); return isFinite(x) ? x : NaN; };
const monthEnd = (ym: string) => ymAdd(ym, 1) + '-01' > today() && today().startsWith(ym) ? today() : new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
const shortDate = (iso: string) => `${+iso.slice(8, 10)}-${MONTHS[+iso.slice(5, 7) - 1]}-${iso.slice(2, 4)}`;
const longDate = (iso: string) => `${iso.slice(8, 10)}-${MONTHS[+iso.slice(5, 7) - 1]}-${iso.slice(0, 4)}`;

/** A whole table kept fresh from the shared cache (payments, expense_claims). `missing`: database update 17 not run yet. */
function useRows<T>(table: string, enabled: boolean) {
  const [rows, setRows] = useState<T[] | null>(() => (enabled ? (cache.get(table) as T[] | null) : []));
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () => db.all<T>(table, 15000)
      .then((r) => { if (alive) { setRows(r); setMissing(false); } })
      .catch((e) => { if (!alive) return; setRows([]); if (isMissing(e)) setMissing(true); else toast('Could not load: ' + (e?.message || e), 'bad'); });
    load();
    const off = cache.subscribe((t) => { if (t !== table) return; const c = cache.get(table); if (c) setRows(c as T[]); else load(); });
    return () => { alive = false; off(); };
  }, [table, enabled]);
  return { rows: rows || [], loading: rows === null, missing };
}

async function save(fn: () => Promise<any>, ok?: string) {
  try { await fn(); if (ok) toast(ok); return true; } catch (e: any) { toast('Could not save: ' + (e?.message || e), 'bad'); return false; }
}

export default function ManagementReports() {
  const { can, me, savePrefs, audit } = useApp();
  const { sales, customers, profiles, loading } = useData(['sales', 'customers', 'profiles']);
  const canSales = can('dashboard', 'view');
  const canPay = can('orders', 'view'), canPayEdit = can('orders', 'edit');
  const admin = me?.role === 'admin';

  // month: before the 16th, last month (the reports go out at the start of a month); after that, this month
  const td = today();
  const [ym, setYm] = useState(() => (+td.slice(8, 10) <= 15 ? ymAdd(td.slice(0, 7), -1) : td.slice(0, 7)));
  const [tab, setTab] = useState<Tab>('brand');
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const m = q.get('m'); if (m && /^\d{4}-\d{2}$/.test(m)) setYm(m);
    const t = q.get('tab') as Tab | null; if (t && ['brand', 'collection', 'claim'].includes(t)) setTab(t);
  }, []);
  useEffect(() => { const u = new URL(location.href); u.searchParams.set('m', ym); u.searchParams.set('tab', tab); history.replaceState(history.state, '', u); }, [ym, tab]);
  const months = useMemo(() => Array.from({ length: 37 }, (_, i) => ymAdd(td.slice(0, 7), 1 - i)), [td]);

  const pay = useRows<Payment>('payments', canPay);
  const claims = useRows<ExpenseClaim>('expense_claims', true);

  // sales by brand
  const [basis, setBasis] = useState<Basis>('invoice');
  const mine = !admin && !me?.visibility?.show_company_totals;
  const year = +ym.slice(0, 4);
  const base = useMemo(() => (mine ? sales.filter((s) => s.sales_person === me?.id) : sales), [sales, mine, me]);
  const pivot = useMemo(() => brandPivot(base, year, basis), [base, year, basis]);

  // collection of the month
  const monthPay = useMemo(() => pay.rows.filter((p) => (p.date || '').startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || '').localeCompare(b.created_at || '')), [pay.rows, ym]);

  // claim form: me, or anyone for the admin
  const [empId, setEmpId] = useState('');
  const emp: Profile | null = (admin && empId && profiles.find((p) => p.id === empId)) || me;
  const empPrefs: ClaimPrefs = (emp?.id === me?.id ? me?.prefs?.claim_form : emp?.prefs?.claim_form) || {};
  const myPrefs: ClaimPrefs = me?.prefs?.claim_form || {};
  const monthClaims = useMemo(() => claims.rows.filter((c) => c.user_id === emp?.id && (c.date || '').startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || '').localeCompare(b.created_at || '')), [claims.rows, emp?.id, ym]);
  const [signedOn, setSignedOn] = useState(td);
  const columns = (cols: string[] | undefined, rows: ExpenseClaim[]) => {
    const used = new Set(rows.map((r) => ((CLAIM_CATEGORIES as readonly string[]).includes(r.category) ? r.category : 'Others')));
    const want = new Set([...(cols?.length ? cols : DEFAULT_COLUMNS), ...Array.from(used)]);
    return CLAIM_CATEGORIES.filter((c) => want.has(c));
  };

  const [busy, setBusy] = useState('');
  async function exportXlsx(which: 'all' | Tab) {
    setBusy(which);
    try {
      const { reportWorkbook } = await import('@/lib/reportExcel');
      const M = monthName(ym), Y = ym.slice(0, 4);
      const parts: Parameters<typeof reportWorkbook>[0] = {};
      if ((which === 'all' || which === 'brand') && canSales) parts.pivot = pivot;
      if ((which === 'all' || which === 'collection') && canPay && !pay.missing) parts.collection = { ym, rows: monthPay.map((p) => ({ date: p.date, customer: p.customer_name || customers.find((c) => c.id === p.customer_id)?.name || '', amount: +p.amount, note: p.note })) };
      if ((which === 'all' || which === 'claim') && emp && !claims.missing) parts.claim = { ym, employee: emp.name, rows: monthClaims, visible: columns(empPrefs.columns, monthClaims), signature: empPrefs.signature, signedOn: longDate(signedOn) };
      const buf = await reportWorkbook(parts);
      const who = emp && emp.id !== me?.id ? `_${emp.name.replace(/[^\w]+/g, '_')}` : '';
      const name = which === 'brand' ? `Sales_by_brand_${pivot.year}.xlsx` : which === 'collection' ? `${M}_${Y}_Collection.xlsx` : which === 'claim' ? `Claim_${M}_${Y}${who}.xlsx` : `Monthly_reports_${M}_${Y}.xlsx`;
      download(name, buf, XLSX_MIME);
      audit('export', 'report', undefined, name).catch(() => {});
      toast(`Downloaded ${name}`);
    } catch (e: any) { toast('Could not make the Excel file: ' + (e?.message || e), 'bad'); } finally { setBusy(''); }
  }

  if (!me) return <PageSkeleton />;

  const tabs = [
    canSales && { id: 'brand', label: 'Sales by brand' },
    canPay && { id: 'collection', label: 'Collection' },
    { id: 'claim', label: 'Claim form' },
  ].filter(Boolean) as { id: Tab; label: string }[];
  const cur: Tab = tabs.some((x) => x.id === tab) ? tab : tabs[0].id;

  return (
    <div>
      <Crumbs items={[{ label: 'Reports', href: '/reports' }, { label: 'Monthly reports' }]} />
      <PageHeader title="Monthly reports" subtitle="Sales by brand, collection and your claim form, ready to download in the same Excel layout you send to management."
        actions={<>
          <Field label="Month" className="w-44">
            <Select className="w-full" value={ym} onChange={(e) => setYm(e.target.value)} aria-label="Month">
              {months.map((m) => <option key={m} value={m}>{monthName(m)} {m.slice(0, 4)}</option>)}
            </Select>
          </Field>
          <Btn variant="primary" className="self-end" disabled={!!busy} onClick={() => exportXlsx('all')}>{busy === 'all' ? 'Making file…' : 'Download all (Excel)'}</Btn>
        </>} />
      <Tabs tabs={tabs} value={cur} onChange={(id) => setTab(id as Tab)} />
      {cur === 'brand' && <BrandTab pivot={pivot} ym={ym} basis={basis} setBasis={setBasis} loading={loading} mine={mine} busy={busy === 'brand'} onExport={() => exportXlsx('brand')} />}
      {cur === 'collection' && <CollectionTab ym={ym} onMonth={setYm} rows={monthPay} all={pay.rows} missing={pay.missing} loading={pay.loading} canEdit={canPayEdit} customers={customers} busy={busy === 'collection'} onExport={() => exportXlsx('collection')} />}
      {cur === 'claim' && emp && <ClaimTab ym={ym} onMonth={setYm} emp={emp} me={me} admin={admin} profiles={profiles} setEmpId={setEmpId} rows={monthClaims} all={claims.rows} missing={claims.missing} loading={claims.loading}
        prefs={empPrefs} myPrefs={myPrefs} savePrefs={(p) => savePrefs({ claim_form: { ...myPrefs, ...p } })} visible={columns(empPrefs.columns, monthClaims)}
        signedOn={signedOn} setSignedOn={setSignedOn} busy={busy === 'claim'} onExport={() => exportXlsx('claim')} />}
    </div>
  );
}

function SetupNeeded({ what }: { what: string }) {
  return <Empty icon="lock" title="One-time database update needed">{what} need database update 17. In Supabase → SQL Editor, run <code className="text-xs">supabase/migrations/017_monthly_reports.sql</code> from your GitHub repository, then reload this page.</Empty>;
}

/** A card whose buttons wrap under the title on a phone (instead of squeezing it). */
function Panel({ title, actions, children }: { title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="surface">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line/70 px-5 py-3">
        <h3 className="text-sm font-medium min-w-0">{title}</h3>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

function DelBtn({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return <button type="button" onClick={onClick} className={cls('h-9 w-9 shrink-0 place-items-center rounded-lg text-muted hover:text-bad hover:bg-bad/10 justify-self-end', !/\bhidden\b/.test(className || '') && 'grid', className)} aria-label={label} title="Delete"><Icon name="close" size={18} /></button>;
}

function ImportButton({ label, onFile, disabled }: { label: string; onFile: (f: File) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return <>
    <input ref={ref} type="file" accept=".xlsx,.xls,.xlsm" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    <Btn disabled={disabled} onClick={() => ref.current?.click()}><Icon name="upload_file" size={18} />{label}</Btn>
  </>;
}

/* ------------------------------------------------------------------ 1. sales by brand */
function BrandTab({ pivot, ym, basis, setBasis, loading, mine, busy, onExport }: { pivot: ReturnType<typeof brandPivot>; ym: string; basis: Basis; setBasis: (b: Basis) => void; loading: boolean; mine: boolean; busy: boolean; onExport: () => void }) {
  const mi = +ym.slice(5, 7) - 1;
  const th = 'px-2.5 py-1.5 text-right font-normal whitespace-nowrap';
  const cell = (v: number) => (Math.abs(v) > 0.004 ? usd0(v) : '');
  return (
    <Card title={`Sales by brand · ${pivot.year}`} actions={<Btn disabled={busy || loading} onClick={onExport}>{busy ? 'Making file…' : 'Download Excel'}</Btn>}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label="Which month a sale counts in" size="sm" value={basis} onChange={setBasis} options={[['invoice', 'Invoice month'], ['date', 'Sale date']] as const} />
        <p className="text-xs text-muted max-w-xl">
          {basis === 'invoice' ? <>Like your pivot: the month comes from the invoice number (BAI2026/<b>11</b>/0118).</> : <>Each sale counts in the month of its date.</>}
          {pivot.fallback > 0 && basis === 'invoice' && <> {pivot.fallback} line{pivot.fallback === 1 ? '' : 's'} had no month in the invoice number, so the sale date was used.</>}
          {mine && <> Showing your own sales.</>}
        </p>
      </div>
      {loading ? <div className="h-48 rounded-lg bg-panel animate-pulse" /> : !pivot.brands.length ? <Empty title={`No sales in ${pivot.year} yet`}>Sales from your Excel link or Data Import show up here.</Empty> : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="text-[13px] tabular-nums min-w-[1100px] w-full border-collapse">
            <thead>
              <tr className="bg-[#104861] text-white"><th className="px-2.5 pt-1.5 text-left font-semibold sticky left-0 bg-[#104861]">Sum of TOTAL</th><th className="px-2.5 pt-1.5 text-left font-normal" colSpan={13}>Column Labels</th></tr>
              <tr className="bg-[#104861] text-white">
                <th className="px-2.5 pb-1.5 text-left font-normal sticky left-0 bg-[#104861]">Row Labels</th>
                {MONTHS.map((m, i) => <th key={m} className={cls(th, 'pb-1.5 min-w-[76px]', i === mi && 'underline underline-offset-4')} title={FULL_MONTHS[i]}>{i + 1}</th>)}
                <th className={cls(th, 'pb-1.5')}>Grand Total</th>
              </tr>
            </thead>
            <tbody>
              {pivot.brands.map((b) => (
                <tr key={b} className="border-b border-[#C0D9E6] dark:border-line hover:bg-panel/60">
                  <td className={cls('px-2.5 py-1 whitespace-nowrap sticky left-0 bg-bg', b === NO_BRAND && 'text-muted italic')}>{b}</td>
                  {pivot.cells.get(b)!.map((v, i) => <td key={i} className={cls('px-2.5 py-1 text-right whitespace-nowrap', i === mi && 'bg-brand/5')}>{cell(v)}</td>)}
                  <td className="px-2.5 py-1 text-right whitespace-nowrap">{cell(pivot.rowTotal.get(b)!)}</td>
                </tr>
              ))}
              <tr className="font-semibold border-t-[3px] border-double border-[#104861] dark:border-fg/60">
                <td className="px-2.5 py-1.5 sticky left-0 bg-bg">Grand Total</td>
                {pivot.colTotal.map((v, i) => <td key={i} className={cls('px-2.5 py-1.5 text-right whitespace-nowrap', i === mi && 'bg-brand/5')}>{cell(v)}</td>)}
                <td className="px-2.5 py-1.5 text-right whitespace-nowrap">{usd0(pivot.grand)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted">The Excel file has the same layout: brands down the side, months 1–12 across, totals as formulas. {MONTHS[mi]} is underlined.</p>
    </Card>
  );
}

/* ------------------------------------------------------------------ 2. collection */
function CollectionTab({ ym, onMonth, rows, all, missing, loading, canEdit, customers, busy, onExport }: { ym: string; onMonth: (ym: string) => void; rows: Payment[]; all: Payment[]; missing: boolean; loading: boolean; canEdit: boolean; customers: { id: string; name: string }[]; busy: boolean; onExport: () => void }) {
  const { me, audit } = useApp();
  const total = rows.reduce((a, p) => a + (+p.amount || 0), 0);
  const [draft, setDraft] = useState({ date: monthEnd(ym), customer: '', amount: '', note: '' });
  useEffect(() => { setDraft((d) => ({ ...d, date: d.date.startsWith(ym) ? d.date : monthEnd(ym) })); }, [ym]);
  const amountRef = useRef<HTMLInputElement>(null), custRef = useRef<HTMLInputElement>(null);
  const [imp, setImp] = useState<{ file: string; rows: ImportedPayment[]; fresh: ImportedPayment[]; known: number } | null>(null);
  const [importing, setImporting] = useState(false);

  async function add() {
    const a = num(draft.amount);
    if (!draft.customer.trim()) { toast('Type the customer’s name.', 'bad'); custRef.current?.focus(); return; }
    if (!isFinite(a) || !a) { toast('Type the amount received, e.g. 1297.86', 'bad'); amountRef.current?.focus(); return; }
    if (!draft.date) { toast('Pick the date.', 'bad'); return; }
    // the same payment typed twice?
    const twin = all.find((p) => p.date === draft.date && customerKey(p.customer_name) === customerKey(draft.customer) && Math.abs(+p.amount - a) < 0.005);
    if (twin && !(await confirmDialog({ title: 'This payment is already recorded', message: `${shortDate(twin.date)} · ${twin.customer_name} · ${usd2(+twin.amount)} is in ${monthName(twin.date)} ${twin.date.slice(0, 4)}. Add it a second time?`, confirmLabel: 'Add again', cancelLabel: 'Don’t add' } as any))) {
      if (!twin.date.startsWith(ym)) onMonth(twin.date.slice(0, 7));
      return;
    }
    const R = await loadResolver(customers as any);
    const c = R.find(draft.customer);
    const ok = await save(() => db.insert('payments', { date: draft.date, customer_name: draft.customer.trim(), customer_id: c?.id || null, amount: +a.toFixed(2), note: draft.note.trim() || null, recorded_by: me?.id }));
    if (ok) {
      setDraft((d) => ({ ...d, customer: '', amount: '', note: '' })); custRef.current?.focus();
      // dated in another month: show that month, so the new line is in view
      if (!draft.date.startsWith(ym)) { onMonth(draft.date.slice(0, 7)); toast(`Saved under ${monthName(draft.date)} ${draft.date.slice(0, 4)} (its date). Showing ${monthName(draft.date)} now.`, 'info', { life: 6000 }); }
      else toast('Payment saved');
    }
  }
  async function patch(p: Payment, ch: Partial<Payment>) {
    if (ch.customer_name !== undefined) { const R = await loadResolver(customers as any); ch.customer_id = R.find(ch.customer_name || '')?.id || null; }
    const ok = await save(() => db.update('payments', p.id, ch));
    if (ok && ch.date && !ch.date.startsWith(ym)) { const m = ch.date.slice(0, 7); toast(`Moved to ${monthName(ch.date)} ${m.slice(0, 4)}.`, 'info', { action: { label: `Show ${monthName(ch.date)}`, onClick: () => onMonth(m) } }); }
  }
  async function remove(p: Payment) {
    if (!(await confirmDialog({ title: 'Delete this payment?', message: `${shortDate(p.date)} · ${p.customer_name || ''} · ${usd2(+p.amount)}`, confirmLabel: 'Delete', danger: true }))) return;
    await save(() => db.remove('payments', p.id), 'Deleted');
  }
  async function pick(f: File) {
    try {
      const list = await parseCollectionFile(await f.arrayBuffer());
      if (!list.length) { toast('No rows with a date, a customer and an amount were found in that file.', 'bad'); return; }
      const have = new Set(all.map((p) => `${p.date}|${customerKey(p.customer_name)}|${(+p.amount).toFixed(2)}`));
      const fresh = list.filter((r) => !have.has(`${r.date}|${customerKey(r.customer)}|${r.amount.toFixed(2)}`));
      setImp({ file: f.name, rows: list, fresh, known: list.length - fresh.length });
    } catch (e: any) { toast('Could not read that file: ' + (e?.message || e), 'bad'); }
  }
  async function runImport() {
    if (!imp) return;
    setImporting(true);
    try {
      const R = await loadResolver(customers as any);
      await db.insert('payments', imp.fresh.map((r) => ({ date: r.date, customer_name: r.customer, customer_id: R.find(r.customer)?.id || null, amount: +r.amount.toFixed(2), note: r.note || null, recorded_by: me?.id })));
      await audit('import', 'payments', undefined, `${imp.fresh.length} from ${imp.file}`);
      toast(`Added ${imp.fresh.length} payment${imp.fresh.length === 1 ? '' : 's'}`);
      const months = Array.from(new Set(imp.fresh.map((r) => r.date.slice(0, 7))));
      if (months.length === 1 && months[0] !== ym) toast(`They are in ${monthName(months[0])} ${months[0].slice(0, 4)}: pick that month to see them.`, 'info');
      setImp(null);
    } catch (e: any) { toast('Could not import: ' + (e?.message || e), 'bad'); } finally { setImporting(false); }
  }

  if (missing) return <SetupNeeded what="Collections" />;
  const title = `${monthName(ym)} Collection`;
  const grid = 'grid grid-cols-[1fr_1fr] md:grid-cols-[150px_minmax(0,1fr)_150px_minmax(0,1fr)_36px] gap-2 items-center';
  const impMonths = imp ? Array.from(new Set(imp.rows.map((r) => r.date.slice(0, 7)))).sort() : [];
  return (
    <Panel title={<span className="flex items-center gap-2">{title}<Badge tone="brand">{usd2(total)}</Badge></span>}
      actions={<>{canEdit && <ImportButton label="Import Excel" onFile={pick} />}<Btn disabled={busy} onClick={onExport}>{busy ? 'Making file…' : 'Download Excel'}</Btn></>}>
      <datalist id="crm-customers">{customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      {loading ? <div className="h-40 rounded-lg bg-panel animate-pulse" /> : <>
        <div className={cls(grid, 'hidden md:grid px-1 pb-1 text-xs text-muted')}><span>Date</span><span>Customer</span><span className="text-right pr-3">Amount (USD)</span><span>Note</span><span /></div>
        {!rows.length && <p className="py-6 text-center text-sm text-muted">No money received in {monthName(ym)} yet. Add it below, or import last month’s Excel file.</p>}
        <div className="divide-y divide-line/70">
          {rows.map((p) => (
            <div key={p.id} className={cls(grid, 'py-1.5 px-1')}>
              <Input type="date" aria-label="Date" disabled={!canEdit} defaultValue={p.date} key={'d' + p.date} onBlur={(e) => e.target.value && e.target.value !== p.date && patch(p, { date: e.target.value })} />
              <div className="flex items-center gap-1.5 min-w-0">
                <Input aria-label="Customer" list="crm-customers" disabled={!canEdit} defaultValue={p.customer_name || ''} key={'c' + p.customer_name} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.customer_name && patch(p, { customer_name: e.target.value.trim() })} />
                {p.order_id && <Badge tone="info" title="Recorded with “Record payment” on an order">Order</Badge>}
              </div>
              <Input aria-label="Amount" inputMode="decimal" className="text-right tabular-nums" disabled={!canEdit} defaultValue={(+p.amount).toFixed(2)} key={'a' + p.amount}
                onBlur={(e) => { const a = num(e.target.value); if (isFinite(a) && a && Math.abs(a - p.amount) > 0.0001) patch(p, { amount: +a.toFixed(2) }); else e.target.value = (+p.amount).toFixed(2); }} />
              <div className="flex items-center gap-1.5 min-w-0">
                <Input aria-label="Note" disabled={!canEdit} placeholder="—" defaultValue={p.note || ''} key={'n' + p.note} onBlur={(e) => e.target.value.trim() !== (p.note || '') && patch(p, { note: e.target.value.trim() || null })} />
                {canEdit && <DelBtn className="md:hidden" label={`Delete ${p.customer_name}`} onClick={() => remove(p)} />}
              </div>
              {canEdit ? <DelBtn className="hidden md:grid" label={`Delete ${p.customer_name}`} onClick={() => remove(p)} /> : <span className="hidden md:block" />}
            </div>
          ))}
        </div>
        {canEdit && (
          <form className={cls(grid, 'mt-2 rounded-xl bg-panel/70 p-2')} onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Input type="date" aria-label="New payment date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            <Input ref={custRef} aria-label="New payment customer" list="crm-customers" placeholder="Customer" value={draft.customer} onChange={(e) => setDraft({ ...draft, customer: e.target.value })} />
            <Input ref={amountRef} aria-label="New payment amount" inputMode="decimal" className="text-right tabular-nums" placeholder="0.00" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} />
            <div className="flex items-center gap-1.5 min-w-0 md:contents">
              <Input aria-label="New payment note" placeholder="Note (optional)" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
              <Btn type="submit" variant="primary" className="!px-0 w-9 shrink-0 justify-self-end" aria-label="Add payment" title="Add">+</Btn>
            </div>
          </form>
        )}
        {canEdit && draft.date && !draft.date.startsWith(ym) && <p className="mt-1 px-1 text-xs text-warn">Dated {shortDate(draft.date)}: it will be saved under {monthName(draft.date)} {draft.date.slice(0, 4)}, not {monthName(ym)}.</p>}
        <div className="mt-3 flex justify-end gap-6 px-1 text-sm"><span className="text-muted">Total:</span><span className="font-semibold tabular-nums">{usd2(total)}</span></div>
        <p className="mt-2 text-xs text-muted">“Record payment” on an order adds a line here too (marked Order). The Excel file has your layout: title, date, customer, amount and the Total row.</p>
      </>}
      {imp && (
        <Modal open onClose={() => setImp(null)} title={`Import ${imp.file}`}
          footer={<><Btn onClick={() => setImp(null)}>Cancel</Btn><Btn variant="primary" disabled={importing || !imp.fresh.length} onClick={runImport}>{importing ? 'Adding…' : `Add ${imp.fresh.length} payment${imp.fresh.length === 1 ? '' : 's'}`}</Btn></>}>
          <p className="text-sm">Found <b>{imp.rows.length}</b> payments for {impMonths.map((m) => `${monthName(m)} ${m.slice(0, 4)}`).join(', ')}, totalling <b>{usd2(imp.rows.reduce((a, r) => a + r.amount, 0))}</b>.</p>
          {imp.known > 0 && <p className="mt-2 text-sm text-muted">{imp.known} {imp.known === 1 ? 'is' : 'are'} already in the CRM and will be skipped.</p>}
          <ul className="mt-3 max-h-64 overflow-y-auto divide-y divide-line text-sm">
            {imp.fresh.map((r, i) => <li key={i} className="flex gap-3 py-1.5"><span className="w-20 text-muted">{shortDate(r.date)}</span><span className="flex-1 truncate">{r.customer}</span><span className="tabular-nums">{usd2(r.amount)}</span></li>)}
          </ul>
        </Modal>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ 3. claim form */
function ClaimTab(p: {
  ym: string; onMonth: (ym: string) => void; emp: Profile; me: Profile; admin: boolean; profiles: Profile[]; setEmpId: (id: string) => void;
  rows: ExpenseClaim[]; all: ExpenseClaim[]; missing: boolean; loading: boolean;
  prefs: ClaimPrefs; myPrefs: ClaimPrefs; savePrefs: (p: ClaimPrefs) => void; visible: string[];
  signedOn: string; setSignedOn: (d: string) => void; busy: boolean; onExport: () => void;
}) {
  const { ym, emp, me, rows, prefs } = p;
  const { audit } = useApp();
  const mineToEdit = emp.id === me.id || p.admin;
  const rate = prefs.rate || DEFAULT_CLAIM_RATE;
  const myRate = p.myPrefs.rate || DEFAULT_CLAIM_RATE;
  const { by, total } = useMemo(() => claimTotals(rows), [rows]);
  const [draft, setDraft] = useState<{ date: string; category: string; amount: string; cur: 'usd' | 'khr'; remarks: string }>({ date: monthEnd(ym), category: 'Travelling Expenses', amount: '', cur: 'usd', remarks: '' });
  useEffect(() => { setDraft((d) => ({ ...d, date: d.date.startsWith(ym) ? d.date : monthEnd(ym) })); }, [ym]);
  const amountRef = useRef<HTMLInputElement>(null);
  const [imp, setImp] = useState<{ file: string; data: ClaimFile; fresh: ClaimFile['rows']; known: number } | null>(null);
  const [importing, setImporting] = useState(false);
  const [showSetup, setShowSetup] = useState(false);

  async function add() {
    const a = num(draft.amount);
    if (!isFinite(a) || !a) { toast(draft.cur === 'khr' ? 'Type the amount in riel, e.g. 12174' : 'Type the amount in dollars, e.g. 3.50', 'bad'); amountRef.current?.focus(); return; }
    if (!draft.date) { toast('Pick the date.', 'bad'); return; }
    const row = draft.cur === 'khr' ? { amount: a / rate, amount_khr: Math.round(a), rate } : { amount: +a.toFixed(2), amount_khr: null, rate: null };
    const twin = p.all.find((c) => c.user_id === emp.id && c.date === draft.date && c.category === draft.category && Math.abs(+c.amount - row.amount) < 0.005 && (c.remarks || '').trim().toLowerCase() === draft.remarks.trim().toLowerCase());
    if (twin && !(await confirmDialog({ title: 'This expense is already on the form', message: `${shortDate(twin.date)} · ${twin.category} · ${usd2(+twin.amount)}${twin.remarks ? ` · ${twin.remarks}` : ''}. Add it a second time?`, confirmLabel: 'Add again', cancelLabel: 'Don’t add' } as any))) {
      if (!twin.date.startsWith(ym)) p.onMonth(twin.date.slice(0, 7));
      return;
    }
    const ok = await save(() => db.insert('expense_claims', { user_id: emp.id, date: draft.date, category: draft.category, remarks: draft.remarks.trim() || null, ...row }));
    if (ok) {
      setDraft((d) => ({ ...d, amount: '', remarks: '' })); amountRef.current?.focus();
      if (!draft.date.startsWith(ym)) { p.onMonth(draft.date.slice(0, 7)); toast(`Saved under ${monthName(draft.date)} ${draft.date.slice(0, 4)} (its date). Showing ${monthName(draft.date)} now.`, 'info', { life: 6000 }); }
    }
  }
  const patch = async (r: ExpenseClaim, ch: Partial<ExpenseClaim>) => {
    const ok = await save(() => db.update('expense_claims', r.id, ch));
    if (ok && ch.date && !ch.date.startsWith(ym)) { const m = ch.date.slice(0, 7); toast(`Moved to ${monthName(ch.date)} ${m.slice(0, 4)}.`, 'info', { action: { label: `Show ${monthName(ch.date)}`, onClick: () => p.onMonth(m) } }); }
    return ok;
  };
  async function remove(r: ExpenseClaim) {
    if (!(await confirmDialog({ title: 'Delete this line?', message: `${shortDate(r.date)} · ${r.category} · ${usd2(+r.amount)}`, confirmLabel: 'Delete', danger: true }))) return;
    await save(() => db.remove('expense_claims', r.id), 'Deleted');
  }
  function setAmount(r: ExpenseClaim, raw: string, cur: 'usd' | 'khr') {
    const a = num(raw);
    if (!isFinite(a) || !a) return false;
    if (cur === 'khr') { const rr = r.rate || rate; if (Math.round(a) !== r.amount_khr) patch(r, { amount_khr: Math.round(a), rate: rr, amount: a / rr }); }
    else if (Math.abs(a - r.amount) > 0.00001 || r.amount_khr) patch(r, { amount: +a.toFixed(2), amount_khr: null, rate: null });
    return true;
  }
  async function pick(f: File) {
    try {
      const data = await parseClaimFile(await f.arrayBuffer());
      if (!data.rows.length) { toast('No claim lines (date, category and amount) were found in that file.', 'bad'); return; }
      const key = (d: string, c: string, a: number, r?: string | null) => `${d}|${c}|${a.toFixed(4)}|${(r || '').trim().toLowerCase()}`;
      const have = new Set(p.all.filter((c) => c.user_id === emp.id).map((c) => key(c.date, c.category, +c.amount, c.remarks)));
      const fresh = data.rows.filter((r) => !have.has(key(r.date, r.category, r.amount, r.remarks)));
      setImp({ file: f.name, data, fresh, known: data.rows.length - fresh.length });
    } catch (e: any) { toast('Could not read that file: ' + (e?.message || e), 'bad'); }
  }
  async function runImport() {
    if (!imp) return;
    setImporting(true);
    try {
      await db.insert('expense_claims', imp.fresh.map((r) => ({ user_id: emp.id, date: r.date, category: r.category, amount: r.amount, amount_khr: r.amount_khr, rate: r.rate, remarks: r.remarks || null })));
      await audit('import', 'expense_claims', emp.id, `${imp.fresh.length} from ${imp.file}`);
      toast(`Added ${imp.fresh.length} line${imp.fresh.length === 1 ? '' : 's'}`);
      const months = Array.from(new Set(imp.fresh.map((r) => r.date.slice(0, 7))));
      if (months.length === 1 && months[0] !== ym) toast(`They are in ${monthName(months[0])} ${months[0].slice(0, 4)}: pick that month to see them.`, 'info');
      setImp(null);
    } catch (e: any) { toast('Could not import: ' + (e?.message || e), 'bad'); } finally { setImporting(false); }
  }
  async function pickSignature(f: File) {
    try { const s = await shrinkImage(f); p.savePrefs({ signature: s }); toast('Signature saved'); } catch (e: any) { toast(e?.message || String(e), 'bad'); }
  }
  const sigRef = useRef<HTMLInputElement>(null);

  if (p.missing) return <SetupNeeded what="Claim forms" />;
  const grid = 'grid grid-cols-2 md:grid-cols-[150px_190px_250px_minmax(0,1fr)_36px] gap-2 items-center';
  const usdHint = (khr: boolean, v: number) => <span className={cls('w-[72px] shrink-0 text-right text-xs tabular-nums', khr ? 'text-muted' : 'invisible')} aria-hidden={!khr}>{khr ? usd2(v).replace('USD ', '= $') : ''}</span>;
  const used = CLAIM_CATEGORIES.filter((c) => (by.get(c) || 0) !== 0);
  const impMonths = imp ? Array.from(new Set(imp.data.rows.map((r) => r.date.slice(0, 7)))).sort() : [];
  const others = p.profiles.filter((x) => x.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-4">
      <Panel title="Employee Claim Form"
        actions={<>{mineToEdit && <ImportButton label="Import Excel" onFile={pick} />}<Btn disabled={p.busy} onClick={p.onExport}>{p.busy ? 'Making file…' : 'Download Excel'}</Btn></>}>
        <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-2 text-sm">
          {p.admin ? (
            <Field label="Employee name" className="w-56"><Select className="w-full" value={emp.id} onChange={(e) => p.setEmpId(e.target.value)}>{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          ) : <div><div className="text-xs text-muted">Employee name</div><div className="font-semibold">{emp.name}</div></div>}
          <div><div className="text-xs text-muted">Month</div><div className="font-semibold">{monthName(ym)} - {ym.slice(0, 4)}</div></div>
          <div className="ml-auto text-right"><div className="text-xs text-muted">Total</div><div className="text-lg font-semibold tabular-nums">{usd2(total)}</div></div>
        </div>
        {used.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5">{used.map((c) => <Badge key={c}>{c} · {usd2(by.get(c) || 0)}</Badge>)}</div>}
        {p.loading ? <div className="h-40 rounded-lg bg-panel animate-pulse" /> : <>
          <div className={cls(grid, 'hidden md:grid px-1 pb-1 text-xs text-muted')}><span>Date</span><span>Category</span><span className="text-right pr-[124px]">Amount</span><span>Remarks</span><span /></div>
          {!rows.length && <p className="py-6 text-center text-sm text-muted">No expenses for {monthName(ym)} yet. Add them below as you go, or import your Excel claim form.</p>}
          <div className="divide-y divide-line/70">
            {rows.map((r) => {
              const khr = !!r.amount_khr;
              return (
                <div key={r.id} className={cls(grid, 'py-1.5 px-1')}>
                  <Input type="date" aria-label="Date" disabled={!mineToEdit} defaultValue={r.date} key={'d' + r.date} onBlur={(e) => e.target.value && e.target.value !== r.date && patch(r, { date: e.target.value })} />
                  <Select aria-label="Category" className="w-full" disabled={!mineToEdit} value={(CLAIM_CATEGORIES as readonly string[]).includes(r.category) ? r.category : 'Others'} onChange={(e) => patch(r, { category: e.target.value })}>
                    {CLAIM_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </Select>
                  <div className="col-span-2 md:col-span-1 flex items-center gap-1.5">
                    <Input aria-label={khr ? 'Amount in riel' : 'Amount in dollars'} inputMode="decimal" className="text-right tabular-nums" disabled={!mineToEdit}
                      defaultValue={khr ? String(r.amount_khr) : (+r.amount).toFixed(2)} key={'a' + r.amount + r.amount_khr}
                      onBlur={(e) => { if (!setAmount(r, e.target.value, khr ? 'khr' : 'usd')) e.target.value = khr ? String(r.amount_khr) : (+r.amount).toFixed(2); }} />
                    <button type="button" disabled={!mineToEdit} title={khr ? `Paid in riel (÷ ${r.rate}) = ${usd2(r.amount)}. Click to switch to dollars.` : 'Paid in dollars. Click to switch to riel.'}
                      onClick={() => (khr ? patch(r, { amount: +(+r.amount).toFixed(2), amount_khr: null, rate: null }) : patch(r, { amount_khr: Math.round(r.amount * rate), rate, amount: Math.round(r.amount * rate) / rate }))}
                      className={cls('h-9 w-10 shrink-0 rounded-lg border border-line text-base font-medium', khr ? 'bg-warn/15 text-fg' : 'bg-bg text-muted hover:text-fg')}>{khr ? '៛' : '$'}</button>
                    {usdHint(khr, +r.amount)}
                  </div>
                  <div className="col-span-2 md:col-span-1 flex items-center gap-1.5 min-w-0">
                    <Input aria-label="Remarks" disabled={!mineToEdit} placeholder="—" defaultValue={r.remarks || ''} key={'r' + r.remarks} onBlur={(e) => e.target.value.trim() !== (r.remarks || '') && patch(r, { remarks: e.target.value.trim() || null })} />
                    {mineToEdit && <DelBtn className="md:hidden" label="Delete line" onClick={() => remove(r)} />}
                  </div>
                  {mineToEdit ? <DelBtn className="hidden md:grid" label="Delete line" onClick={() => remove(r)} /> : <span className="hidden md:block" />}
                </div>
              );
            })}
          </div>
          {mineToEdit && (
            <form className={cls(grid, 'mt-2 rounded-xl bg-panel/70 p-2')} onSubmit={(e) => { e.preventDefault(); add(); }}>
              <Input type="date" aria-label="New line date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
              <Select aria-label="New line category" className="w-full" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>{CLAIM_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
              <div className="col-span-2 md:col-span-1 flex items-center gap-1.5">
                <Input ref={amountRef} aria-label={draft.cur === 'khr' ? 'New line amount in riel' : 'New line amount in dollars'} inputMode="decimal" className="text-right tabular-nums" placeholder={draft.cur === 'khr' ? '12174' : '0.00'} value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} />
                <button type="button" onClick={() => setDraft({ ...draft, cur: draft.cur === 'usd' ? 'khr' : 'usd' })} title={draft.cur === 'khr' ? `Riel, divided by ${rate}. Click for dollars.` : 'Dollars. Click for riel.'}
                  className={cls('h-9 w-10 shrink-0 rounded-lg border border-line text-base font-medium', draft.cur === 'khr' ? 'bg-warn/15' : 'bg-bg')}>{draft.cur === 'khr' ? '៛' : '$'}</button>
                {usdHint(draft.cur === 'khr' && num(draft.amount) > 0, num(draft.amount) / rate)}
              </div>
              <div className="col-span-2 md:col-span-1 flex items-center gap-1.5 min-w-0 md:contents">
                <Input aria-label="New line remarks" placeholder="Remarks, e.g. Grab to Beyond *A-A3…*" value={draft.remarks} onChange={(e) => setDraft({ ...draft, remarks: e.target.value })} />
                <Btn type="submit" variant="primary" className="!px-0 w-9 shrink-0 justify-self-end" aria-label="Add line" title="Add">+</Btn>
              </div>
            </form>
          )}
          {mineToEdit && draft.date && !draft.date.startsWith(ym) && <p className="mt-1 px-1 text-xs text-warn">Dated {shortDate(draft.date)}: it will be saved under {monthName(draft.date)} {draft.date.slice(0, 4)}, not {monthName(ym)}.</p>}
        </>}
      </Panel>

      <Card title={<button type="button" onClick={() => setShowSetup(!showSetup)} className="flex items-center gap-1.5" aria-expanded={showSetup}>Form settings: signature, columns, riel rate<Icon name="keyboard_arrow_down" size={18} className={cls('transition-transform', showSetup && 'rotate-180')} /></button>} bodyClass={showSetup ? 'p-5' : 'hidden'}>
        {showSetup && <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <Field label="Signature (a photo or scan; white paper becomes see-through)" group>
              <div className="flex items-center gap-3">
                <div className="h-16 w-44 rounded-lg border border-dashed border-line grid place-items-center bg-white">{p.myPrefs.signature ? <img src={p.myPrefs.signature} alt="Your signature" className="max-h-14 max-w-40" /> : <span className="text-xs text-muted">No signature yet</span>}</div>
                <input ref={sigRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pickSignature(f); }} />
                <div className="flex flex-col gap-1.5"><Btn onClick={() => sigRef.current?.click()}>{p.myPrefs.signature ? 'Change' : 'Add signature'}</Btn>{p.myPrefs.signature && <Btn variant="ghost" onClick={() => p.savePrefs({ signature: null })}>Remove</Btn>}</div>
              </div>
            </Field>
            {emp.id !== me.id && <p className="text-xs text-muted">The Excel file uses {emp.name}’s own signature{prefs.signature ? '' : ' (they haven’t added one yet)'}.</p>}
            <div className="flex flex-wrap gap-4">
              <Field label="Date under your signature" className="w-44"><Input type="date" value={p.signedOn} onChange={(e) => p.setSignedOn(e.target.value || today())} /></Field>
              <Field label="Riel per dollar (for ៛ lines)" className="w-44"><Input inputMode="numeric" defaultValue={String(myRate)} key={myRate} onBlur={(e) => { const v = Math.round(num(e.target.value)); if (v >= 1000 && v <= 10000 && v !== myRate) { p.savePrefs({ rate: v }); toast(`New riel lines use ${v}`); } else e.target.value = String(myRate); }} /></Field>
            </div>
          </div>
          <Field label="Category columns shown in the Excel file (the others are hidden, like before; a column with expenses is always shown)" group>
            <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 pt-1">
              {CLAIM_CATEGORIES.map((c) => {
                const cols = p.myPrefs.columns?.length ? p.myPrefs.columns : DEFAULT_COLUMNS;
                return <Check key={c} checked={cols.includes(c)} onChange={(v) => p.savePrefs({ columns: v ? [...cols, c] : cols.filter((x) => x !== c) })}>{c}</Check>;
              })}
            </div>
          </Field>
        </div>}
      </Card>

      {imp && (
        <Modal open onClose={() => setImp(null)} title={`Import ${imp.file}`}
          footer={<><Btn onClick={() => setImp(null)}>Cancel</Btn><Btn variant="primary" disabled={importing || !imp.fresh.length} onClick={runImport}>{importing ? 'Adding…' : `Add ${imp.fresh.length} line${imp.fresh.length === 1 ? '' : 's'} for ${emp.name}`}</Btn></>}>
          <p className="text-sm">Found <b>{imp.data.rows.length}</b> lines for {impMonths.map((m) => `${monthName(m)} ${m.slice(0, 4)}`).join(', ')}, totalling <b>{usd2(imp.data.rows.reduce((a, r) => a + r.amount, 0))}</b>.</p>
          {imp.data.employee && imp.data.employee.toLowerCase() !== emp.name.toLowerCase() && <p className="mt-2 text-sm text-warn">The file says “{imp.data.employee}”; the lines will be added for {emp.name}.</p>}
          {imp.known > 0 && <p className="mt-2 text-sm text-muted">{imp.known} {imp.known === 1 ? 'is' : 'are'} already in the CRM and will be skipped.</p>}
          {imp.data.unknownCategories.length > 0 && <p className="mt-2 text-sm text-muted">Unknown categories ({imp.data.unknownCategories.join(', ')}) go under Others, with the name kept in Remarks.</p>}
          <div className="mt-3 flex flex-wrap gap-1.5">{Array.from(claimTotals(imp.data.rows.map((r, i) => ({ ...r, id: String(i), user_id: '' }))).by).filter(([, v]) => v).map(([c, v]) => <Badge key={c}>{c} · {usd2(v)}</Badge>)}</div>
          <p className="mt-3 text-xs text-muted">Lines typed in riel (like =12174/4000) stay in riel at the same rate.</p>
        </Modal>
      )}
    </div>
  );
}
