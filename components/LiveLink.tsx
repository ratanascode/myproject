'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { deleteLink, fsSupported, getLink, linkIdFor, onLinkChange, openWorkbook, permission, runSync, saveLink, type LiveLink } from '@/lib/liveLink';
import { autoMap, findCopies, guessDateOrder, readTable, removeLinkedSales, SALES_COLS, syncSales, toLines, type DateOrder, type SheetTable } from '@/lib/salesSync';
import { restoreBackup } from '@/lib/priceList';
import { db, uid } from '@/lib/db';
import type { Sale } from '@/lib/types';
import { Badge, Btn, Card, Field, Select } from './ui';
import { confirmDialog } from './Confirm';
import { toast } from './Toast';
import { cls, fmtUSD } from '@/lib/utils';

const ago = (iso?: string) => {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - +new Date(iso)) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString();
};
const say = (r: { added: number; removed: number; matched: number; newCustomers?: number; fromQuotes?: number }) => {
  const q = r.fromQuotes || 0, other = r.matched;
  return [r.added && `${r.added} added`, r.removed && `${r.removed} removed`, q && `${q} from converted quotation${q === 1 ? '' : 's'} matched (counted once)`, other > 0 && `${other} already in the CRM linked`, r.newCustomers && `${r.newCustomers} new customer${r.newCustomers === 1 ? '' : 's'}`].filter(Boolean).join(', ') || 'no changes';
};

export function useLiveLink() {
  const [link, setLink] = useState<LiveLink | null | undefined>(undefined);
  useEffect(() => { if (!fsSupported()) { setLink(null); return; } const load = () => getLink().then(setLink); load(); return onLinkChange(load); }, []);
  return link;
}

/** Runs on every page: looks at the linked file every few seconds and syncs after each save. */
export function LiveLinkWatcher() {
  const { can, rates } = useApp();
  const link = useLiveLink();
  const [needOk, setNeedOk] = useState(false);
  const active = !!link && !link.paused && can('import', 'create');
  useEffect(() => {
    if (!active) return;
    let busy = false, stop = false;
    const tick = async () => {
      if (busy || stop) return; busy = true;
      try {
        const l = await getLink();
        if (!l || l.paused) return;
        if ((await permission(l.handle)) !== 'granted') { setNeedOk(true); return; }
        setNeedOk(false);
        const r = await runSync(rates);
        if (r?.changed && r.link.last) toast(`Sales updated from ${r.link.name}: ${say(r.link.last)}`, 'ok', { life: 7000 });
      } catch { /* try again on the next look */ } finally { busy = false; }
    };
    tick();
    const t = setInterval(tick, 4000);
    const vis = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', vis);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [active, rates]);
  if (!link || !can('import', 'create')) return null;
  const bar = (children: React.ReactNode, tone: 'info' | 'warn' = 'info') => (
    <div className={cls('no-print surface !rounded-xl px-4 py-2.5 mb-4 flex flex-wrap items-center gap-2 text-sm', tone === 'warn' && 'ring-1 ring-warn/50')}>{children}</div>
  );
  if (link.paused) return null;
  if (needOk) return bar(<><span className="flex-1">Sales Excel link: allow the CRM to read <b>{link.name}</b> again (the browser asks once per visit).</span>
    <Btn variant="primary" onClick={async () => { if ((await permission(link.handle, true)) === 'granted') { setNeedOk(false); const r = await runSync(rates); if (r?.changed && r.link.last) toast(`Sales updated from ${r.link.name}: ${say(r.link.last)}`); } }}>Allow</Btn></>);
  if (link.pending) return bar(<><span className="flex-1"><b>{link.name}</b> changed a lot: <b>{link.pending.removed}</b> sales would be removed from the CRM ({link.pending.added} added). Nothing has changed yet.</span>
    <Link href="/import?tab=live"><Btn>Review</Btn></Link>
    <Btn variant="primary" onClick={async () => { const r = await runSync(rates, { force: true, always: true }); if (r?.link.last) toast(`Sales updated from ${r.link.name}: ${say(r.link.last)}`); }}>Sync anyway</Btn></>, 'warn');
  if (link.error) return bar(<><span className="flex-1 text-warn">Sales Excel link: {link.error}</span><Link href="/import?tab=live"><Btn>Fix it</Btn></Link></>, 'warn');
  if (link.saveError) return bar(<><span className="flex-1 text-warn">Sales Excel link: {link.saveError}</span><Link href="/import?tab=live"><Btn>See details</Btn></Link></>, 'warn');
  if (link.copies) return bar(<><span className="flex-1"><b>{link.copies.toLocaleString()}</b> sales look like copies of rows in <b>{link.name}</b>, from an upload made before the link. They are counted twice in your totals.</span>
    <Link href="/import?tab=live#copies"><Btn variant="primary">Review and remove</Btn></Link></>, 'warn');
  return null;
}

/** Small status for the Sales records page. */
export function LiveLinkChip() {
  const link = useLiveLink();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  if (link === undefined) return null;
  return (
    <Link href="/import?tab=live" title={link ? `Linked to ${link.name}` : 'Keep sales in step with your Excel file'}>
      <Btn>{link ? <><span className={cls('inline-block h-2 w-2 rounded-full mr-2', link.paused || link.error || link.saveError || link.pending || link.copies ? 'bg-warn' : 'bg-ok')} />{link.paused ? 'Excel link paused' : `Excel synced ${ago(link.lastSync)}`}</> : 'Link my Excel file'}</Btn>
    </Link>
  );
}

/** Data Import → Live Excel link: choose the file, match the columns, see what is synced. */
export function LiveLinkSetup() {
  const { can, rates, audit } = useApp();
  const link = useLiveLink();
  const [draft, setDraft] = useState<null | { handle: any; name: string; wb: any; table: SheetTable; map: Record<string, string>; order: DateOrder; sheet?: string; fillEmpty?: boolean }>(null);
  const [check, setCheck] = useState<null | { lines: number; skipped: { row: number; why: string }[]; added: number; matched: number; newCustomers: number; total: number; sample: any[] }>(null);
  const [busy, setBusy] = useState('');
  const [showSkipped, setShowSkipped] = useState(false);

  async function choose(edit?: LiveLink) {
    try {
      let handle = edit?.handle;
      if (!handle) [handle] = await (window as any).showOpenFilePicker({ types: [{ description: 'Excel or CSV', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx', '.xlsm'], 'application/vnd.ms-excel': ['.xls'], 'text/csv': ['.csv'] } }], excludeAcceptAllOption: false, multiple: false });
      else if ((await permission(handle, true)) !== 'granted') return;
      const file: File = await handle.getFile();
      const wb = await openWorkbook(file);
      const table = readTable(wb, edit?.sheet);
      if (!table) { toast('No sheet with sales columns was found in that file.', 'bad'); return; }
      const map = edit?.map || autoMap(table.headers);
      const dates = table.rows.slice(0, 400).map((r) => (map.date ? r[table.headers.indexOf(map.date)] : ''));
      setDraft({ handle, name: file.name, wb, table, map, order: edit?.order || guessDateOrder(dates) || 'DMY', sheet: table.sheet, fillEmpty: !!edit?.fillEmpty });
    } catch (e: any) { if (e?.name !== 'AbortError') toast('Could not open the file: ' + (e?.message || e), 'bad'); }
  }

  // what the first sync would do
  useEffect(() => {
    if (!draft) { setCheck(null); return; }
    let live = true;
    (async () => {
      const { lines, skipped } = toLines(draft.table, draft.map, draft.order, { fillEmpty: draft.fillEmpty });
      const ok = SALES_COLS.filter((c) => c.req).every((c) => draft.map[c.k]) && (draft.fillEmpty ? !!(draft.map.amount || draft.map.amount_alt || (draft.map.qty && draft.map.unit_price)) : !!draft.map.amount);
      if (!ok) { if (live) setCheck(null); return; }
      const r = await syncSales(lines, linkIdFor(draft.name), { rates, dryRun: true, force: true });
      if (live) setCheck({ lines: lines.length, skipped, added: r.added, matched: r.matched + r.kept, newCustomers: r.newCustomers, total: lines.reduce((a, l) => a + l.amount, 0), sample: lines.slice(-6).reverse() });
    })();
    return () => { live = false; };
  }, [draft, rates]);

  async function confirm() {
    if (!draft) return;
    setBusy('Linking…');
    const l: LiveLink = { id: linkIdFor(draft.name), handle: draft.handle, name: draft.name, sheet: draft.sheet, map: draft.map, order: draft.order, fillEmpty: !!draft.fillEmpty, lastModified: 0 };
    await saveLink(l);
    const r = await runSync(rates, { force: true, always: true });
    await audit('import', 'sales', l.id, `Linked ${draft.name}: ${r?.link.last ? say(r.link.last) : ''}`);
    setDraft(null); setBusy('');
    if (r?.link.last) toast(`Linked to ${draft.name}: ${say(r.link.last)}. From now on, every save in Excel updates the CRM.`, 'ok', { life: 9000 });
  }

  if (!can('import', 'create')) return <Card><p className="text-sm text-muted">Ask the admin for the Data Import permission to link a sales file.</p></Card>;
  if (!fsSupported()) return (
    <Card title="Live Excel link">
      <p className="text-sm">Linking a file works in <b>Google Chrome</b> or <b>Microsoft Edge</b> on a computer. Open the CRM there to link your sales Excel file.</p>
      <p className="text-sm text-muted mt-2">Once linked, everyone sees the synced sales on any device, including phones.</p>
    </Card>
  );
  if (link === undefined) return null;

  // ------------------------------------------------ choose columns
  if (draft) {
    const set = (k: string, v: string) => setDraft({ ...draft, map: { ...draft.map, [k]: v } });
    const missing = SALES_COLS.filter((c) => c.req && !draft.map[c.k]).map((c) => c.label);
    if (draft.fillEmpty ? !draft.map.amount && !draft.map.amount_alt && !(draft.map.qty && draft.map.unit_price) : !draft.map.amount) missing.push(draft.fillEmpty ? 'Total (or Quantity and Price)' : 'Total');
    return (
      <div className="space-y-4">
        <Card title={<span>Link <b>{draft.name}</b></span>} actions={<Btn onClick={() => setDraft(null)}>Cancel</Btn>}>
          <div className="flex flex-wrap gap-4 items-end mb-4">
            {draft.wb.SheetNames.length > 1 && <Field label="Sheet"><Select value={draft.sheet} onChange={(e) => { const t = readTable(draft.wb, e.target.value); if (t) setDraft({ ...draft, sheet: t.sheet, table: t, map: autoMap(t.headers) }); }}>{draft.wb.SheetNames.map((s: string) => <option key={s}>{s}</option>)}</Select></Field>}
            <Field label="Dates in the file are written"><Select value={draft.order} onChange={(e) => setDraft({ ...draft, order: e.target.value as DateOrder })}><option value="MDY">month/day/year (1/19/2026)</option><option value="DMY">day/month/year (19/1/2026)</option></Select></Field>
            <p className="text-xs text-muted pb-2">Headers found on row {draft.table.headerRow + 1} of “{draft.table.sheet}”. Dates typed as text are checked on every save, so this only matters until then.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {SALES_COLS.map((c) => (
              <Field key={c.k} label={<span>{c.label}{c.req && <span className="text-bad"> *</span>}{c.hint && <span className="text-muted font-normal"> · {c.hint}</span>}</span> as any}>
                <Select value={draft.map[c.k] || ''} onChange={(e) => set(c.k, e.target.value)}><option value="">— not in file —</option>{draft.table.headers.map((h, i) => <option key={i} value={h}>{h}</option>)}</Select>
              </Field>
            ))}
          </div>
          <CountChoice value={!!draft.fillEmpty} onChange={(v) => setDraft({ ...draft, fillEmpty: v })} />
          {missing.length > 0 && <p className="text-sm text-bad mt-3">Choose a column for: {missing.join(', ')}.</p>}
        </Card>
        {check && (
          <Card title="What linking will do">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm mb-4">
              <div className="rounded-xl border border-line p-3"><div className="text-xs text-muted">Sales lines in the file</div><div className="text-lg font-semibold">{check.lines.toLocaleString()}</div><div className="text-xs text-muted">{fmtUSD(check.total)}</div></div>
              <div className="rounded-xl border border-line p-3"><div className="text-xs text-muted">Already in the CRM (linked, not added again)</div><div className="text-lg font-semibold">{check.matched.toLocaleString()}</div></div>
              <div className="rounded-xl border border-line p-3"><div className="text-xs text-muted">New sales added</div><div className="text-lg font-semibold">{check.added.toLocaleString()}</div></div>
              <div className="rounded-xl border border-line p-3"><div className="text-xs text-muted">New customers</div><div className="text-lg font-semibold">{check.newCustomers.toLocaleString()}</div></div>
            </div>
            {check.skipped.length > 0 && <SkippedList skipped={check.skipped} open={showSkipped} onToggle={() => setShowSkipped(!showSkipped)} />}
            <div className="overflow-x-auto mt-3"><table className="tbl"><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Brand</th><th>Design</th><th className="num">Qty</th><th className="num">Total</th></tr></thead>
              <tbody>{check.sample.map((l, i) => <tr key={i}><td className="whitespace-nowrap">{l.date}</td><td className="text-muted">{l.invoice_no}</td><td>{l.customer}</td><td>{l.brand}</td><td>{l.product}</td><td className="num">{l.qty}</td><td className="num">{fmtUSD(l.amount)}</td></tr>)}</tbody></table>
              <p className="text-xs text-muted mt-1">The last rows of your file, as they will appear in Sales records.</p></div>
            <div className="flex justify-end mt-4"><Btn variant="primary" disabled={!!busy || missing.length > 0} onClick={confirm}>{busy || 'Link and sync now'}</Btn></div>
          </Card>
        )}
      </div>
    );
  }

  // ------------------------------------------------ not linked
  if (!link) return (
    <Card title="Live Excel link">
      <div className="grid md:grid-cols-[minmax(0,1fr)_auto] gap-6 items-center">
        <div className="text-sm space-y-2">
          <p>Keep entering sales in your own Excel file. Each time you press <b>Save</b>, the CRM picks up the change within a few seconds:</p>
          <ul className="list-disc pl-5 text-muted space-y-1">
            <li>new rows are added, rows you edit are updated, rows you delete are removed;</li>
            <li>sales you already imported from this file are recognised, not added twice;</li>
            <li>sales entered any other way are never touched.</li>
          </ul>
          <p className="text-xs text-muted">Works in Chrome or Edge on this computer while the CRM is open (in a tab or as the installed app). If it’s closed, it catches up the next time you open it. The file can sit in a OneDrive or Dropbox folder.</p>
        </div>
        <Btn variant="primary" className="h-10 px-5" onClick={() => choose()}>Choose my sales Excel file</Btn>
      </div>
    </Card>
  );

  // ------------------------------------------------ linked
  const l = link;
  async function syncNow() {
    setBusy('Syncing…');
    try {
      // never leave the button spinning: after a minute, let the sync finish in the background
      const r = await Promise.race([runSync(rates, { always: true }), new Promise<'slow'>((res) => setTimeout(() => res('slow'), 60_000))]);
      if (r === 'slow') toast('Still syncing a big file; it carries on in the background.', 'info');
      else if (r === null) toast('A sync is already running. It finishes in a moment.', 'info');
      else if (r.link.saveError) toast(r.link.saveError, 'bad', { life: 9000 });
      else if (r.link.error) toast(r.link.error, 'bad');
      else if (r.link.pending) toast('Big change: review it below', 'info');
      else if (r.link.last) toast(`Synced: ${say(r.link.last)}`);
    } catch (e: any) { toast('Sync failed: ' + (e?.message || e), 'bad', { life: 9000 }); }
    finally { setBusy(''); }
  }
  return (
    <div className="space-y-4">
      <Card title={<span className="flex items-center gap-2">Live Excel link {l.paused ? <Badge tone="warn">paused</Badge> : l.error || l.pending || l.saveError ? <Badge tone="warn">needs you</Badge> : <Badge tone="ok">on</Badge>}</span>}
        actions={<>
          <Btn disabled={!!busy} onClick={syncNow}>{busy || 'Sync now'}</Btn>
          <Btn onClick={async () => { await saveLink({ ...l, paused: !l.paused }); toast(l.paused ? 'Excel link resumed' : 'Excel link paused'); }}>{l.paused ? 'Resume' : 'Pause'}</Btn>
        </>}>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div><div className="text-xs text-muted">File</div><div className="font-medium break-all">{l.name}</div><div className="text-xs text-muted">sheet “{l.sheet}”</div></div>
          <div><div className="text-xs text-muted">Last synced</div><div className="font-medium">{ago(l.lastSync)}</div></div>
          <div><div className="text-xs text-muted">Sales lines from the file</div><div className="font-medium">{(l.last?.lines ?? 0).toLocaleString()}</div></div>
          <div><div className="text-xs text-muted">Last change</div><div className="font-medium">{l.last ? say(l.last) : '—'}</div></div>
        </div>
        {l.error && <p className="text-sm text-warn mt-4">{l.error} <button className="underline" onClick={() => choose()}>Choose the file again</button></p>}
        {l.saveError && !l.error && <p className="text-sm text-bad mt-4">{l.saveError} <button className="underline" onClick={syncNow}>Try again now</button></p>}
        {l.pending && (
          <div className="mt-4 rounded-xl border border-warn/50 bg-warn/5 p-3 text-sm">
            <p>The file changed a lot since the last sync: <b>{l.pending.removed}</b> sales would be removed and <b>{l.pending.added}</b> added. This often means rows were deleted by mistake, a filter is on, or a different sheet is first. Nothing has changed yet.</p>
            <div className="flex flex-wrap gap-2 mt-2">
              <Btn variant="primary" onClick={async () => { const r = await runSync(rates, { force: true, always: true }); if (r?.link.last) toast(`Synced: ${say(r.link.last)}`); }}>Yes, sync these changes</Btn>
              <Btn onClick={async () => { await saveLink({ ...l, paused: true }); toast('Paused. Fix the file, then press Resume.'); }}>Pause and check the file</Btn>
            </div>
          </div>
        )}
        <ExcelCheck link={l} />
        <Copies link={l} />
        {(l.skipped?.length || 0) > 0 && <div className="mt-4"><SkippedList skipped={l.skipped!} open={showSkipped} onToggle={() => setShowSkipped(!showSkipped)} /></div>}
        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-line/70">
          <Btn onClick={() => choose(l)}>Change columns</Btn>
          <Btn onClick={() => choose()}>Link a different file</Btn>
          <Btn variant="ghost" className="ml-auto text-muted hover:text-bad" onClick={async () => {
            const n = (l.last?.lines ?? 0);
            if (!(await confirmDialog({ title: `Unlink ${l.name}?`, message: 'The CRM stops following this file. The sales it brought in stay, unless you remove them too.', confirmLabel: 'Unlink' }))) return;
            const also = n > 0 && (await confirmDialog({ title: `Also remove the ${n.toLocaleString()} sales from this file?`, message: 'Choose “Keep them” if you only want to stop syncing.', confirmLabel: 'Remove them', cancelLabel: 'Keep them', danger: true } as any));
            const removed = also ? await removeLinkedSales(l.id) : 0;
            await deleteLink(); await audit('delete', 'sales', l.id, `Unlinked ${l.name}${removed ? `, removed ${removed} sales` : ''}`);
            toast(removed ? `Unlinked and removed ${removed} sales` : 'Unlinked. The sales stay in the CRM.');
          }}>Unlink</Btn>
        </div>
      </Card>
      <p className="text-xs text-muted px-1">This link lives in this browser on this computer. Keep the CRM open (a tab or the installed app) while you work in Excel; it re-reads the file a few seconds after each save.</p>
    </div>
  );
}

function SkippedList({ skipped, open, onToggle }: { skipped: { row: number; why: string }[]; open: boolean; onToggle: () => void }) {
  const groups = useMemo(() => { const m = new Map<string, number[]>(); skipped.forEach((s) => m.set(s.why, [...(m.get(s.why) || []), s.row])); return Array.from(m); }, [skipped]);
  return (
    <div className="rounded-xl bg-soft px-3 py-2 text-sm">
      <button className="underline" onClick={onToggle}>{skipped.length} row{skipped.length === 1 ? '' : 's'} not used</button> <span className="text-muted">: fix them in Excel and save, and they come in by themselves.</span>
      {open && <ul className="mt-2 space-y-1 text-xs">{groups.map(([why, rows]) => <li key={why}><b>{why}</b>: row{rows.length === 1 ? '' : 's'} {rows.slice(0, 20).join(', ')}{rows.length > 20 ? ` and ${rows.length - 20} more` : ''}</li>)}</ul>}
    </div>
  );
}

/** Sales from an upload made before the link that duplicate rows of the file: list them and remove them in one go. */
function Copies({ link }: { link: LiveLink }) {
  const { me, audit, money } = useApp();
  const [list, setList] = useState<Sale[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => findCopies(link.id).then(setList).catch(() => setList([]));
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [link.lastSync, link.copies]);
  if (!list?.length) return null;
  async function remove() {
    if (!list || busy) return;
    setBusy(true);
    const backup = list.map((row) => ({ table: 'sales', row })), id = uid();
    try {
      await db.remove('sales', list.map((x) => x.id));
      await db.insert('imports', { id, filename: `Copies removed (${link.name})`, kind: 'sales', uploaded_by: me!.id, uploaded_by_name: me!.name, row_count: list.length, created_ids: [], backup, created_at: new Date().toISOString() });
      await audit('delete', 'sales', id, `Removed ${list.length} copies of sales from ${link.name}`);
      await saveLink({ ...link, copies: 0 });
      const n = list.length; setList([]);
      toast(`Removed ${n} copies. Your sales from ${link.name} are now counted once.`, 'ok', { life: 12000, action: { label: 'Undo', onClick: async () => { await restoreBackup(backup); await db.update('imports', id, { undone: true }); await saveLink({ ...link, copies: n }); load(); toast('Copies put back'); } } });
    } catch (e: any) { toast('Could not remove them: ' + (e?.message || e), 'bad'); } finally { setBusy(false); }
  }
  const total = list.reduce((a, x) => a + (x.amount || 0), 0);
  return (
    <div id="copies" className="mt-4 rounded-xl border border-warn/50 bg-warn/5 p-3 text-sm scroll-mt-24">
      <p><b>{list.length.toLocaleString()} sales</b> ({money(total)}) look like copies of rows in your file: same invoice, customer, quantity and total (or same date), saved by an upload made before the link. Your totals count them twice.</p>
      <div className="overflow-x-auto mt-2 max-h-64 overflow-y-auto rounded-lg bg-bg"><table className="tbl"><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Product</th><th className="num">Qty</th><th className="num">Total</th></tr></thead>
        <tbody>{list.slice(0, 50).map((x) => <tr key={x.id}><td className="whitespace-nowrap">{x.date}</td><td className="text-muted">{x.invoice_no}</td><td>{x.customer_name}</td><td>{x.product}</td><td className="num">{x.qty}</td><td className="num">{money(x.amount)}</td></tr>)}</tbody></table></div>
      {list.length > 50 && <p className="text-xs text-muted mt-1">…and {(list.length - 50).toLocaleString()} more.</p>}
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <Btn variant="primary" disabled={busy} onClick={remove}>{busy ? 'Removing…' : `Remove the ${list.length.toLocaleString()} copies`}</Btn>
        <span className="text-xs text-muted">The file’s own rows stay. Customers aren’t touched. Undo right after, or in Import history.</span>
      </div>
    </div>
  );
}

/** Only the TOTAL column (like an Excel pivot of TOTAL), or fill empty totals and subtract credit-note rows. */
function CountChoice({ value, onChange }: { value: boolean; onChange: (fillEmpty: boolean) => void }) {
  return (
    <fieldset className="mt-4 text-sm space-y-1.5">
      <legend className="text-xs text-muted mb-1">How to count each row</legend>
      <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={!value} onChange={() => onChange(false)} /><span><b>Only the TOTAL column</b>, like an Excel pivot of TOTAL. An empty TOTAL counts as $0; type credit notes with a minus.</span></label>
      <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={value} onChange={() => onChange(true)} /><span><b>Fill in empty totals</b> from the backup total or quantity × price, and subtract rows marked CN.</span></label>
    </fieldset>
  );
}

/** “Why doesn’t the CRM match my Excel?” The file’s TOTAL column next to what the CRM counts, row by row where they differ. */
function ExcelCheck({ link }: { link: LiveLink }) {
  const { money, rates } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = link.check;
  if (!c) return null;
  const same = Math.abs(c.excel - c.crm) < 0.005 && !c.n;
  const empty = c.empty || [];
  const table = (rows: NonNullable<typeof c.empty>) => (
    <div className="overflow-x-auto mt-2"><table className="tbl"><thead><tr><th>Row</th><th>Customer</th><th>Design</th><th>Invoice</th><th className="num">TOTAL in Excel</th><th className="num">In the CRM</th><th>Why</th></tr></thead>
      <tbody>{rows.map((d) => <tr key={d.row}><td className="text-muted">{d.row}</td><td>{d.customer}</td><td>{d.product}</td><td className="text-muted whitespace-nowrap">{d.invoice_no}</td>
        <td className="num">{d.excel == null ? <span className="text-muted">empty</span> : money(d.excel)}</td><td className="num">{d.crm == null ? <span className="text-muted">—</span> : money(d.crm)}</td><td className="text-xs text-muted">{d.why}</td></tr>)}</tbody></table></div>
  );
  async function setMode(fillEmpty: boolean) {
    if (fillEmpty === !!link.fillEmpty || busy) return;
    setBusy(true);
    await saveLink({ ...link, fillEmpty });
    const r = await runSync(rates, { force: true, always: true });
    setBusy(false);
    if (r?.link.last) toast(`Re-counted: ${say(r.link.last)}`);
  }
  return (
    <div className="mt-4 rounded-xl border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <span className="font-medium">Compared with your Excel</span>
        <span>TOTAL column: <b className="tabular-nums">{money(c.excel)}</b></span>
        <span>In the CRM from this file: <b className="tabular-nums">{money(c.crm)}</b></span>
        {same ? <span className="text-ok">✓ the same</span> : <button className="underline" onClick={() => setOpen(!open)}>{c.n} row{c.n === 1 ? '' : 's'} differ{c.n === 1 ? 's' : ''} ({money(c.crm - c.excel)})</button>}
        {empty.length > 0 && <button className="underline text-warn" onClick={() => setOpen(!open)}>{empty.length} row{empty.length === 1 ? ' has' : 's have'} an empty TOTAL</button>}
      </div>
      {open && <>
        {!same && table(c.diffs)}
        {c.n > c.diffs.length && <p className="text-xs text-muted mt-1">…and {c.n - c.diffs.length} more.</p>}
        {empty.length > 0 && <>{!same && <p className="text-xs text-muted mt-3">Rows with an empty TOTAL:</p>}{table(empty)}
          <p className="text-xs text-muted mt-2">Type the amount into those TOTAL cells in Excel (with a minus for a credit note) and save: the CRM and your pivot both pick it up.</p></>}
        {!same && <p className="text-xs text-muted mt-2">To make your Excel totals match, type the CRM amount into those TOTAL cells (with a minus for credit notes) and save.</p>}
        <p className="text-xs text-muted mt-1">The dashboard’s Total Sales can also differ because it only counts the dates you pick, and adds sales from other places (orders made in the CRM, PDF invoices). <a className="underline" href="/sales?sources=1">See where your sales come from</a>.</p>
      </>}
      <div className={cls(busy && 'opacity-60 pointer-events-none')}><CountChoice value={!!link.fillEmpty} onChange={setMode} /></div>
    </div>
  );
}
