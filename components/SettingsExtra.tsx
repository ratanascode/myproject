'use client';
import { deleteWithUndo } from '@/lib/undo';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { DEMO, db } from '@/lib/db';
import { BACKGROUNDS, Appearance, Strength, bgUrl } from '@/lib/backgrounds';
import { useInstall } from '@/lib/pwa';
import { DOC_INFO } from '@/lib/documents';
import { buildReceipt, buildTemplate, toLayout } from '@/lib/grid';
import { cls, download, today } from '@/lib/utils';
import type { DocKind, Layout } from '@/lib/types';
import { Badge, Btn, Card, Empty, Field, Input, LinesSkeleton, Modal, Select } from './ui';
import { toast } from './Toast';
import { BRAND_PRESETS } from '@/lib/brand';
import { LogoUpload } from './LogoUpload';
import { ReadyMadeQuote } from './ReadyMadeQuote';

// ---------------------------------------------------------------- Appearance
export function AppearanceSettings() {
  const { appearance, setAppearance, me, settings, saveSettings, audit, skin } = useApp();
  const set = (patch: Partial<Appearance>) => setAppearance({ ...appearance, ...patch });
  const options = [{ id: 'auto', name: 'A different photo each day' }, ...BACKGROUNDS.map((b) => ({ id: b.id, name: b.name })), { id: 'none', name: 'No photo' }];
  return (
    <Card title="Background photo">
        {skin === 'lavender' && <p className="text-sm text-muted mb-3 rounded-lg bg-soft px-3 py-2">The Lavender theme uses a plain soft background. These photos show with the Monochrome theme.</p>}
        <div className={cls('grid grid-cols-2 sm:grid-cols-4 gap-3', skin === 'lavender' && 'opacity-60')}>
          {options.map((o) => {
            const on = appearance.photo === o.id;
            return (
              <button key={o.id} onClick={() => set({ photo: o.id })} aria-pressed={on}
                className={cls('btn-fx text-left rounded-xl overflow-hidden border bg-bg', on ? 'border-fg ring-2 ring-fg' : 'border-line')}>
                <div className="aspect-[4/3] bg-panel bg-cover bg-center grid place-items-center text-xs text-muted"
                  style={o.id !== 'auto' && o.id !== 'none' ? { backgroundImage: `url(${bgUrl(o.id, 'thumb')})` } : o.id === 'auto' ? { backgroundImage: BACKGROUNDS.slice(0, 2).map((b) => `url(${bgUrl(b.id, 'thumb')})`).join(','), backgroundSize: '50% 100%, 50% 100%', backgroundPosition: 'left, right', backgroundRepeat: 'no-repeat' } : undefined}>
                  {o.id === 'none' && 'Plain'}
                </div>
                <div className="px-2.5 py-2 text-xs">{o.name}</div>
              </button>
            );
          })}
        </div>
        <div className="mt-5 flex flex-wrap gap-6 items-center">
          <div>
            <div className="text-xs text-muted mb-1.5">How much the photo shows</div>
            <div className="inline-flex rounded-lg border border-line overflow-hidden bg-bg">
              {(['subtle', 'medium', 'strong'] as Strength[]).map((s) => (
                <button key={s} onClick={() => set({ strength: s })} aria-pressed={appearance.strength === s}
                  className={cls('px-3 h-8 text-sm capitalize', appearance.strength === s ? 'bg-brand text-brandfg' : 'hover:bg-panel')}>{s}</button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={appearance.texture} onChange={(e) => set({ texture: e.target.checked })} />Fabric weave texture</label>
        </div>
        <p className="text-xs text-muted mt-4">Your choice is saved to your account. Printed quotations, invoices and postcards always stay plain white.</p>
        {me?.role === 'admin' && (
          <div className="mt-4 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-muted">Make this the starting look for everyone. Staff can still pick their own.</span>
            <Btn onClick={async () => { await saveSettings({ ...settings, appearance }); await audit('edit', 'settings', 'app', 'Default appearance'); toast('Saved as the default for everyone'); }}>Use for everyone</Btn>
          </div>
        )}
      </Card>
  );
}

export function BrandCard() {
  const { settings, saveSettings, audit, appName } = useApp();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const labelName = (settings.labels as any)?.app_name?.en || '';
  const cur = settings.brand_color || '';
  const logo = (settings.company as any).logo as string | undefined;
  const timer = useRef<any>(null);
  const save = async (patch: any, what: string) => { await saveSettings({ ...settings, ...patch }); await audit('edit', 'settings', 'app', what); toast('Saved for everyone'); };
  return (
    <Card title="Your brand">
      <div className="space-y-4 text-sm">
        <div>
          <div className="text-xs text-muted mb-2">Logo (menu, login screen, browser tab, postcards and the app icon)</div>
          <LogoUpload size="sm" value={logo} onChange={(v) => save({ company: { ...settings.company, logo: v } }, v ? 'Company logo' : 'Company logo removed')} />
        </div>
        <div>
          <div className="text-xs text-muted mb-2">App name (menu, browser tab, login page, installed app and stock pictures). Quotations and documents keep the company name.</div>
          <div className="flex flex-wrap gap-2">
            <Input className="max-w-xs" value={nameDraft ?? labelName} placeholder={settings.company?.name || 'App name'} aria-label="App name" onChange={(e) => setNameDraft(e.target.value)} />
            <Btn disabled={nameDraft === null || nameDraft.trim() === labelName} onClick={async () => {
              const v = (nameDraft || '').trim();
              const app_name = { ...((settings.labels as any)?.app_name || {}), en: v || undefined };
              await save({ labels: { ...(settings.labels || {}), app_name } }, v ? `App name: ${v}` : 'App name: the company name');
              setNameDraft(null);
            }}>Save name</Btn>
          </div>
        </div>
        <AppIconPreview logo={logo} name={appName} />
        <div>
          <div className="text-xs text-muted mb-2">Brand colour (buttons, selected menu item) · used with the Monochrome theme</div>
          <div className="flex flex-wrap gap-2">
            {BRAND_PRESETS.map((p) => (
              <button key={p.name} title={p.name} aria-label={p.name} aria-pressed={cur === p.hex} onClick={() => save({ brand_color: p.hex }, `Brand colour ${p.name}`)}
                className={cls('btn-fx h-8 w-8 rounded-full border-2', cur === p.hex ? 'border-fg ring-2 ring-offset-2 ring-offset-bg ring-fg' : 'border-line')}
                style={{ background: p.hex || 'rgb(var(--fg))' }} />
            ))}
            <label className="h-8 px-2 rounded-full border border-line flex items-center gap-1.5 text-xs cursor-pointer" title="Pick any colour">
              <input type="color" className="w-5 h-5 border-0 bg-transparent p-0" value={cur || '#111111'} onChange={(e) => { const v = e.target.value; clearTimeout(timer.current); timer.current = setTimeout(() => save({ brand_color: v }, 'Brand colour'), 600); }} />Custom
            </label>
          </div>
          <div className="mt-3 flex items-center gap-2"><Btn variant="primary" type="button">Example button</Btn><span className="text-xs text-muted">Status colours (green, amber, red) don't change.</span></div>
        </div>
      </div>
    </Card>
  );
}

export function InstallCard() {
  const inst = useInstall();
  return (
    <Card title="Install on your phone or computer">
      <div className="space-y-3 text-sm">
        <div className="flex items-center gap-3">
          <img src="/icons/icon-192.png" alt="" className="w-12 h-12 rounded-xl" />
          <p className="text-muted">Open Sales CRM from your home screen like a normal app, full screen, without the browser bar.</p>
        </div>
        {inst.installed ? <Badge tone="ok">Installed on this device</Badge>
          : inst.canPrompt ? <Btn variant="primary" onClick={async () => { if (await inst.install()) toast('Installed. Look for Sales CRM on your home screen.'); }}>Install app</Btn>
          : inst.ios ? (
            <ol className="list-decimal pl-5 space-y-1 text-muted">
              <li>Open this site in <b className="text-fg">Safari</b>.</li>
              <li>Tap the <b className="text-fg">Share</b> button (square with an arrow).</li>
              <li>Choose <b className="text-fg">Add to Home Screen</b>, then <b className="text-fg">Add</b>.</li>
            </ol>
          ) : (
            <ol className="list-decimal pl-5 space-y-1 text-muted">
              <li><b className="text-fg">Android (Chrome):</b> tap the ⋮ menu, then <b className="text-fg">Install app</b> or <b className="text-fg">Add to Home screen</b>.</li>
              <li><b className="text-fg">Computer (Chrome or Edge):</b> click the install icon at the right end of the address bar.</li>
            </ol>
          )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Brands
export function BrandSettings() {
  const { audit } = useApp();
  const [rows, setRows] = useState<{ brand: string; sales: number; products: number }[] | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [s, p] = await Promise.all([db.list<any>('sales'), db.list<any>('products')]);
    const m = new Map<string, { brand: string; sales: number; products: number }>();
    s.forEach((x) => { const r = m.get(x.brand) || { brand: x.brand, sales: 0, products: 0 }; r.sales++; m.set(x.brand, r); });
    p.forEach((x) => { const r = m.get(x.brand) || { brand: x.brand, sales: 0, products: 0 }; r.products++; m.set(x.brand, r); });
    setRows(Array.from(m.values()).sort((a, b) => a.brand.localeCompare(b.brand)));
  };
  useEffect(() => { load(); }, []);
  const k = (b: string) => b.toLowerCase().replace(/[^a-z0-9ក-៿]+/g, '');
  const dupes = useMemo(() => {
    const g = new Map<string, string[]>();
    (rows || []).forEach((r) => g.set(k(r.brand), [...(g.get(k(r.brand)) || []), r.brand]));
    return Array.from(g.values()).filter((x) => x.length > 1);
  }, [rows]);

  async function rename(from: string, target: string) {
    const t = target.trim();
    if (!t || t === from) return;
    setBusy(true);
    try {
      await db.updateWhere('sales', { brand: from }, { brand: t });
      await db.updateWhere('products', { brand: from }, { brand: t });
      for (const p of await db.list<any>('profiles')) {
        const hb: string[] = p.visibility?.hidden_brands || [];
        if (hb.includes(from)) await db.update('profiles', p.id, { visibility: { ...p.visibility, hidden_brands: Array.from(new Set(hb.map((b) => (b === from ? t : b)))) } });
      }
      await audit('edit', 'brand', undefined, `Renamed “${from}” → “${t}”`);
      toast(`“${from}” is now “${t}” everywhere`);
      setEdit(null); await load();
    } catch (e: any) { toast('Could not rename: ' + (e.message || e), 'bad'); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      {dupes.length > 0 && (
        <Card title={<span className="flex items-center gap-2">Possible duplicates <Badge tone="warn">{dupes.length}</Badge></span>}>
          <p className="text-sm text-muted mb-3">These look like the same brand written differently. Merging puts all their sales and products under one name, so reports add up correctly.</p>
          <ul className="space-y-2">
            {dupes.map((d) => {
              const keep = [...d].sort((a, b) => ((rows!.find((r) => r.brand === b)?.sales || 0) - (rows!.find((r) => r.brand === a)?.sales || 0)))[0];
              return (
                <li key={d.join()} className="flex flex-wrap items-center gap-2 text-sm">
                  {d.map((b) => <Badge key={b}>{b}</Badge>)}
                  <span className="text-muted">→</span>
                  <Btn disabled={busy} onClick={async () => { for (const b of d) if (b !== keep) await rename(b, keep); }}>Merge into “{keep}”</Btn>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Card title="All brands" bodyClass="p-0">
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Brand</th><th className="num">Sales lines</th><th className="num">Products</th><th /></tr></thead>
          <tbody>{(rows || []).map((r) => (
            <tr key={r.brand}>
              <td>{edit === r.brand ? (
                <div className="flex gap-2"><Input autoFocus value={to} onChange={(e) => setTo(e.target.value)} list="brandlist" onKeyDown={(e) => e.key === 'Enter' && rename(r.brand, to)} />
                  <Btn variant="primary" disabled={busy} onClick={() => rename(r.brand, to)}>Save</Btn><Btn onClick={() => setEdit(null)}>Cancel</Btn></div>
              ) : r.brand}</td>
              <td className="num">{r.sales.toLocaleString()}</td><td className="num">{r.products}</td>
              <td className="text-right">{edit !== r.brand && <Btn className="text-xs" onClick={() => { setEdit(r.brand); setTo(r.brand); }}>Rename / merge</Btn>}</td>
            </tr>))}</tbody>
        </table></div>
        <datalist id="brandlist">{(rows || []).map((r) => <option key={r.brand} value={r.brand} />)}</datalist>
        <p className="px-5 py-3 text-xs text-muted">Tip: to merge, rename a brand to the exact name of another brand (pick it from the list).</p>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- Layouts
export function LayoutSettings() {
  const { settings, me, audit } = useApp();
  const [list, setList] = useState<Layout[] | null>(null);
  const [newKind, setNewKind] = useState<DocKind | null>(null);
  const [name, setName] = useState('');
  const load = () => db.list<Layout>('layouts').then(setList).catch((e) => { setList([]); toast('Could not load layouts: ' + (e.message || e), 'bad'); });
  useEffect(() => { load(); }, []);
  const kinds: DocKind[] = ['quotation', 'invoice', 'delivery_note'];

  async function setDefault(l: Layout, on: boolean) {
    for (const x of list!) if (x.kind === l.kind && x.is_default && x.id !== l.id) await db.update('layouts', x.id, { is_default: false });
    await db.update('layouts', l.id, { is_default: on }); load();
  }
  async function create() {
    if (!newKind || !name.trim()) { toast('Give the layout a name.', 'bad'); return; }
    const S = settings; const kind = newKind;
    const base = kind === 'receipt'
      ? buildReceipt({ company: S.company, number: '{{number}}', date: '{{date}}', customer: { name: '{{customer.name}}', company: '{{customer.company}}' }, amount: 0, method: '', forDoc: 'Order {{ref1}}', invoiceTotal: 0, paidBefore: 0, footer: S.quote.footer })
      : toLayout(buildTemplate({
        company: S.company, number: '{{number}}', date: '{{date}}', validUntil: '{{ref1}}',
        customer: { name: '{{customer.name}}', company: '{{customer.company}}', phone: '{{customer.phone}}', address: '{{customer.address}}' },
        salesPerson: '{{sales_person}}', terms: kind === 'invoice' ? (S.quote as any).invoice_terms || S.quote.terms : kind === 'quotation' ? S.quote.terms : [], footer: S.quote.footer, vatPct: S.quote.vat_pct, itemRows: S.quote.item_rows,
        title: DOC_INFO[kind].title, kmTitle: DOC_INFO[kind].km,
        refs: kind === 'quotation' ? [['Valid until', '{{ref1}}']] : kind === 'invoice' ? [['Due date', '{{ref1}}'], ['Order No.', '{{ref2}}']] : [['Order No.', '{{ref1}}'], ['Delivery date', '{{ref2}}']],
        prices: kind !== 'delivery_note', paid: kind === 'invoice' ? 0 : undefined,
      }), {});
    const [l] = await db.insert<Layout>('layouts', { name: name.trim(), kind, grid: base, is_default: !list!.some((x) => x.kind === kind && x.is_default), created_by: me?.id });
    await audit('create', 'layout', l.id, l.name);
    location.href = `/layouts/${l.id}`;
  }

  return (
    <div className="space-y-4">
      {list !== null && <ReadyMadeQuote layouts={list} onDone={load} />}
      <p className="text-sm text-muted max-w-2xl">A layout is a saved page design. The easiest way to make one is to design a quotation, invoice or delivery note the way you like and click <b className="text-fg">Save as layout</b>. The layout marked <b className="text-fg">default</b> is used for every new document of that type.</p>
      {list === null ? <LinesSkeleton lines={5} /> : kinds.map((kind) => {
        const ls = list.filter((l) => l.kind === kind);
        return (
          <Card key={kind} title={DOC_INFO[kind].label + ' layouts'} actions={<Btn className="text-xs" onClick={() => { setNewKind(kind); setName(''); }}>+ New</Btn>} bodyClass="p-0">
            {ls.length ? <ul className="divide-y divide-line">{ls.map((l) => (
              <li key={l.id} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2">{l.name}{l.is_default && <Badge tone="brand">Default</Badge>}</span>
                <span className="flex gap-2">
                  <Link href={`/layouts/${l.id}`}><Btn className="text-xs">Edit</Btn></Link>
                  <Btn className="text-xs" onClick={() => setDefault(l, !l.is_default)}>{l.is_default ? 'Stop using as default' : 'Make default'}</Btn>
                  <Btn variant="danger" className="text-xs" onClick={async () => { await deleteWithUndo({ table: 'layouts', rows: [l], label: `Layout “${l.name}”`, audit, onUndone: load }); load(); }}>Delete</Btn>
                </span>
              </li>))}</ul>
              : <p className="px-5 py-4 text-sm text-muted">Using the built-in {DOC_INFO[kind].label.toLowerCase()} design.</p>}
          </Card>
        );
      })}
      {newKind && (
        <Modal open onClose={() => setNewKind(null)} title={`New ${DOC_INFO[newKind].label.toLowerCase()} layout`} footer={<><Btn onClick={() => setNewKind(null)}>Cancel</Btn><Btn variant="primary" onClick={create}>Create and edit</Btn></>}>
          <Field label="Layout name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Curtain project quote" /></Field>
          <p className="text-xs text-muted mt-3">Starts from the built-in design. You can then change anything on the page.</p>
        </Modal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Backup
const TABLES = ['settings', 'exchange_rates', 'profiles', 'customers', 'products', 'price_history', 'group_prices', 'sales', 'quotations', 'orders', 'documents', 'layouts', 'activities', 'tasks', 'targets', 'imports', 'import_templates', 'share_links', 'audit_log'];

export function BackupSettings() {
  const { settings, saveSettings, audit, me } = useApp();
  const [busy, setBusy] = useState('');
  const [restore, setRestore] = useState<{ name: string; data: Record<string, any[]> } | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function collect() {
    const out: Record<string, any[]> = {};
    for (const t of TABLES) {
      setBusy(`Reading ${t.replace('_', ' ')}…`);
      out[t] = await db.list(t).catch(() => []);
    }
    // never put passwords or 2-factor secrets in a backup file
    out.profiles = out.profiles.map(({ password, mfa_secret, ...p }) => p);
    return out;
  }
  async function done(kind: string) {
    const s = { ...settings, last_backup: new Date().toISOString() };
    await saveSettings(s); await audit('export', 'backup', undefined, kind); setBusy(''); toast('Backup downloaded. Keep the file somewhere safe, like Google Drive.');
  }
  async function excel() {
    try {
      const data = await collect(); setBusy('Building Excel file…');
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      for (const [t, rows] of Object.entries(data)) {
        const flat = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v !== null && typeof v === 'object' ? JSON.stringify(v).slice(0, 32000) : v])));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flat.length ? flat : [{}]), t.slice(0, 31));
      }
      XLSX.writeFile(wb, `sales-crm-backup-${today()}.xlsx`);
      await done('excel');
    } catch (e: any) { setBusy(''); toast('Backup failed: ' + (e.message || e), 'bad'); }
  }
  async function json() {
    try {
      const data = await collect();
      download(`sales-crm-backup-${today()}.json`, JSON.stringify({ app: 'sales-crm', version: 1, created_at: new Date().toISOString(), tables: data }), 'application/json');
      await done('json');
    } catch (e: any) { setBusy(''); toast('Backup failed: ' + (e.message || e), 'bad'); }
  }
  async function pick(f: File) {
    try {
      const j = JSON.parse(await f.text());
      if (j?.app !== 'sales-crm' || !j.tables) throw new Error('This is not a Sales CRM backup file.');
      setRestore({ name: f.name, data: j.tables }); setConfirmText('');
    } catch (e: any) { toast(e.message || 'Could not read that file.', 'bad'); }
  }
  async function doRestore() {
    if (!restore) return;
    try {
      // parents before children so links stay valid
      for (const t of TABLES) {
        const rows = restore.data[t]; if (!rows?.length) continue;
        setBusy(`Restoring ${t.replace('_', ' ')} (${rows.length})…`);
        const clean = t === 'profiles' ? rows.filter((r) => r.id !== me?.id) : rows;
        for (let i = 0; i < clean.length; i += 300) await db.upsert(t, clean.slice(i, i + 300));
      }
      await audit('import', 'backup', undefined, `Restored ${restore.name}`);
      setBusy(''); setRestore(null); toast('Backup restored. Reloading…'); setTimeout(() => location.reload(), 1200);
    } catch (e: any) { setBusy(''); toast('Restore stopped: ' + (e.message || e), 'bad'); }
  }

  const last = settings.last_backup;
  const days = last ? Math.floor((Date.now() - new Date(last).getTime()) / 864e5) : null;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <Card title="Download a backup">
        <div className="space-y-4 text-sm">
          <p>Last backup: {last ? <b>{new Date(last).toLocaleDateString()} ({days === 0 ? 'today' : `${days} days ago`})</b> : <b className="text-warn">never</b>}</p>
          <p className="text-muted">Downloads everything: customers, products, sales, quotations, orders, documents and settings. Passwords are never included. We suggest once a month; the dashboard reminds you after 30 days.</p>
          <div className="flex flex-wrap gap-2">
            <Btn variant="primary" disabled={!!busy} onClick={excel}>Download Excel (.xlsx)</Btn>
            <Btn disabled={!!busy} onClick={json}>Download restore file (.json)</Btn>
          </div>
          <p className="text-xs text-muted"><b>Excel</b> is for opening and reading. The <b>.json restore file</b> can be loaded back into the app.</p>
          {busy && <p className="text-sm text-muted">{busy}</p>}
        </div>
      </Card>
      <Card title="Restore from a backup">
        <div className="space-y-3 text-sm">
          <p className="text-muted">Loads a <b>.json restore file</b>. Records in the file are put back or updated; records added since the backup are kept.</p>
          <input ref={fileRef} type="file" accept="application/json,.json" className="text-sm" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
          {DEMO ? null : <p className="text-xs text-muted">Automatic daily backups are also available from Supabase on its paid plan (Project Settings → Add-ons / Billing).</p>}
        </div>
      </Card>
      {restore && (
        <Modal open onClose={() => setRestore(null)} title="Restore this backup?"
          footer={<><Btn onClick={() => setRestore(null)}>Cancel</Btn><Btn variant="danger" disabled={confirmText.trim().toUpperCase() !== 'RESTORE' || !!busy} onClick={doRestore}>{busy || 'Restore now'}</Btn></>}>
          <div className="space-y-3 text-sm">
            <p>File: <b>{restore.name}</b></p>
            <ul className="text-xs text-muted grid grid-cols-2 gap-x-4">{Object.entries(restore.data).filter(([, r]) => r?.length).map(([t, r]) => <li key={t}>{t.replace('_', ' ')}: {r.length}</li>)}</ul>
            <p>Records in the file will overwrite the current version of the same records. Type <b>RESTORE</b> to continue.</p>
            <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESTORE" />
          </div>
        </Modal>
      )}
    </div>
  );
}

export function BackupReminder() {
  const { settings, me } = useApp();
  if (me?.role !== 'admin') return null;
  const last = settings.last_backup;
  const days = last ? (Date.now() - new Date(last).getTime()) / 864e5 : Infinity;
  if (days < 30) return null;
  return (
    <div className="surface px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>{last ? `Your last backup was ${Math.floor(days)} days ago.` : 'You have not downloaded a backup yet.'} Keep a copy of your data somewhere safe.</span>
      <Link href="/settings?tab=backup"><Btn>Back up now</Btn></Link>
    </div>
  );
}

/** How the logo looks as the app icon on an iPhone home screen and the Windows taskbar. */
function AppIconPreview({ logo, name }: { logo?: string; name: string }) {
  const [dark, setDark] = useState(false);
  // same rule as the server: a light logo goes on a dark square
  useEffect(() => {
    if (!logo) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 48; c.height = 48;
      const x = c.getContext('2d')!; const k = Math.min(48 / img.width, 48 / img.height);
      x.drawImage(img, 0, 0, img.width * k, img.height * k);
      const d = x.getImageData(0, 0, 48, 48).data; let sum = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; n++; }
      setDark(n > 0 && sum / n > 0.82 && n < 48 * 48 * 0.97);
    };
    img.src = logo;
  }, [logo]);
  const tile = (px: number, radius: string) => (
    <span className="grid place-items-center overflow-hidden shadow-md shrink-0" style={{ width: px, height: px, borderRadius: radius, background: dark ? '#23213a' : '#fff' }}>
      {logo ? <img src={logo} alt="" style={{ maxWidth: '72%', maxHeight: '72%', objectFit: 'contain' }} /> : <img src="/icons/icon-192.png" alt="" className="w-full h-full" />}
    </span>
  );
  return (
    <div>
      <div className="text-xs text-muted mb-2">App icon on phones and computers</div>
      <div className="flex flex-wrap items-end gap-5 rounded-xl p-4 bg-gradient-to-br from-[#5b6cb8] to-[#9a7fd1]">
        <span className="flex flex-col items-center gap-1">{tile(60, '14px')}<span className="text-[11px] text-white drop-shadow max-w-[70px] truncate">{name}</span><span className="text-[10px] text-white/70">iPhone</span></span>
        <span className="flex flex-col items-center gap-1"><span className="rounded-lg bg-[#202020]/90 px-2.5 py-2 flex gap-2 items-center">{tile(26, '5px')}<span className="w-6 h-6 rounded bg-white/15" /><span className="w-6 h-6 rounded bg-white/15" /></span><span className="text-[10px] text-white/70">Windows taskbar</span></span>
      </div>
      <p className="text-xs text-muted mt-2">{logo ? 'Your logo is the app icon. After changing it, wait about 5 minutes, then remove the app from your phone or computer and add it again to see the new icon.' : 'Add your logo above and it becomes the app icon too.'}</p>
    </div>
  );
}
