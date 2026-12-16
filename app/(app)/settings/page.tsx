'use client';
import { deleteWithUndo } from '@/lib/undo';
import { confirmDialog } from '@/components/Confirm';
import { toast } from '@/components/Toast';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { quoteNumber } from '@/lib/documents';
import QRCode from 'qrcode';
import { useApp } from '@/lib/store';
import { DEMO, db, supabase } from '@/lib/db';
import { DICT } from '@/lib/i18n';
import { Badge, Btn, Card, Empty, Field, Input, MultiSelect, PageHeader, Select, Tabs, Textarea } from '@/components/ui';
import { Icon, type IconName } from '@/components/Icon';
import { DEFAULT_VIS, MONTHS, cls, today } from '@/lib/utils';
import { otpauthUri, randomSecret, verifyTotp } from '@/lib/totp';
import { LogoUpload } from '@/components/LogoUpload';
import { Avatar } from '@/components/Avatar';
import { AutomationSettings, FeelSettings } from '@/components/Automations';
import { DisplaySettings } from '@/components/DisplaySettings';
import { SlidesSettings } from '@/components/SlidesSettings';
import { AppearanceSettings, BackupSettings, BrandCard, BrandSettings, InstallCard, LayoutSettings } from '@/components/SettingsExtra';
import { LEVELS, MODULES, MODULE_LABEL, type Customer, type ExchangeRate, type Level, type Module, type Profile, type Target } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';

type TabId = 'me' | 'co';
type Part = { id: string; title?: string; node: React.ReactNode };
type Section = { id: string; tab: TabId; icon: IconName; title: string; desc: string; keys: string; more?: boolean; parts: Part[] };

/** Old ?tab= links (menu, onboarding, dashboard) → the section and part that now holds them. */
const OLD: Record<string, [string, string?]> = {
  general: ['company', 'company-details'], appearance: ['display'], rates: ['company', 'rates'], users: ['team', 'people'], targets: ['team', 'targets'],
  brands: ['selling', 'brands'], slides: ['branding', 'slides'], automations: ['selling', 'automations'], layouts: ['layouts'], labels: ['words'],
  backup: ['data'], security: ['account'], install: ['install'], brand: ['branding', 'brand'],
};
const OPEN_KEY = 'pref:settings-open';

export default function Settings() {
  const { can, me } = useApp();
  const admin = me?.role === 'admin' || can('settings', 'edit');
  const owner = me?.role === 'admin';
  const layoutsOk = admin || can('quotations', 'edit');
  const [tab, setTab] = useState<TabId>('me');
  const [open, setOpen] = useState<string[]>([]);
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const [more, setMore] = useState(false);
  const [flash, setFlash] = useState('');

  const all: (Section & { show: boolean })[] = [
    { id: 'account', tab: 'me', show: true, icon: 'person', title: 'Account and security', desc: 'Your name and photo, password and 2-factor login',
      keys: 'profile my account avatar photo picture name password change 2fa two factor authenticator otp code security welcome tour', parts: [{ id: 'account', node: <Security /> }] },
    { id: 'display', tab: 'me', show: true, icon: 'palette', title: 'Display', desc: 'Theme, light or dark, money in $ or ៛, language, background and celebrations',
      keys: 'appearance theme lavender monochrome dark light mode currency riel dollar usd khr both language khmer english background photo picture texture weave confetti celebrations', parts: [{ id: 'display', node: <DisplaySettings /> }, { id: 'background', node: <AppearanceSettings /> }, { id: 'feel', node: <FeelSettings /> }] },
    { id: 'install', tab: 'me', show: true, icon: 'install_desktop', title: 'Install the app', desc: 'Open the CRM from your phone or computer like a normal app',
      keys: 'install phone mobile iphone ipad android computer desktop home screen app icon shortcut pwa', parts: [{ id: 'install', node: <div className="max-w-xl"><InstallCard /></div> }] },

    { id: 'company', tab: 'co', show: admin, icon: 'apartment', title: 'Company and documents', desc: 'Company details, quotation numbers and terms, VAT and the exchange rate',
      keys: 'general company name legal address phone email website tagline copyright footer quotation prefix pattern number format order number validity vat tax terms conditions blank rows alerts inactive due soon delivery days postcard message exchange rate khr usd riel', parts: [{ id: 'company-details', node: <General /> }, { id: 'rates', title: 'Exchange rate', node: <Rates /> }] },
    { id: 'branding', tab: 'co', show: admin, icon: 'brush', title: 'Branding and slides', desc: 'Logo, brand colour, app icon, login page and Home slides',
      keys: 'logo brand colour color app icon favicon login welcome slides home slides slider news promotions new collections photos supporters', parts: [{ id: 'brand', node: <div className="max-w-xl"><BrandCard /></div> }, { id: 'slides', node: <SlidesSettings /> }] },
    { id: 'team', tab: 'co', show: admin, icon: 'groups', title: 'Team', desc: owner ? 'People, what each person can see and do, and sales targets' : 'Monthly sales targets',
      keys: 'assign customers territory unassigned users staff people salespeople add user permissions roles access visibility matrix brands customers targets monthly goals quota', parts: [...(owner ? [{ id: 'assign', node: <Card><div className="flex flex-wrap items-center justify-between gap-3 text-sm"><p className="text-muted">Give customers to sales people in bulk: tick many at once, or drag them onto a person.</p><Link href="/customers/assign"><Btn variant="primary">Assign sales people</Btn></Link></div></Card> }, { id: 'people', title: 'People and permissions', node: <Users /> }] : []), { id: 'targets', title: 'Sales targets', node: <Targets /> }] },
    { id: 'selling', tab: 'co', show: admin, icon: 'sell', title: 'Selling', desc: 'Brand names and automatic follow-ups',
      keys: 'brands rename merge duplicates spelling automations automatic follow up follow-ups reminders tasks quotation sent', parts: [{ id: 'brands', title: 'Brands', node: <BrandSettings /> }, { id: 'automations', title: 'Automatic follow-ups', node: <AutomationSettings /> }] },
    { id: 'data', tab: 'co', show: admin && (owner || DEMO), icon: 'database', title: 'Data', desc: 'Download a backup, restore one' + (DEMO ? ', reset the demo' : ''),
      keys: 'backup download excel json restore reset demo data export', parts: [...(owner ? [{ id: 'backup', node: <BackupSettings /> }] : []), ...(DEMO ? [{ id: 'reset', node: <DemoReset /> }] : [])] },
    { id: 'words', tab: 'co', show: admin, more: true, icon: 'translate', title: 'Words and translations', desc: 'Rename any label in English and Khmer',
      keys: 'labels words rename translate translation khmer english app name menu names', parts: [{ id: 'words', node: <Labels /> }] },
    { id: 'layouts', tab: admin ? 'co' : 'me', show: layoutsOk, more: admin, icon: 'description', title: 'Document layouts', desc: 'Saved page designs for quotations, invoices and delivery notes',
      keys: 'layouts template quotation invoice delivery note receipt design page default print ready-made acacia quote blue', parts: [{ id: 'layouts', node: <LayoutSettings /> }] },
  ];
  const visible = all.filter((s) => s.show && s.parts.length);
  const hasCo = visible.some((s) => s.tab === 'co');

  useEffect(() => {
    let saved: string[] = [];
    try { saved = JSON.parse(localStorage.getItem(OPEN_KEY) || '[]'); } catch {}
    const p = new URLSearchParams(window.location.search);
    const x = p.get('tab'); const target = x ? OLD[x] || [x] : null;
    const sec = target && all.find((s) => s.id === target[0] && s.show);
    if (sec) {
      setTab(sec.tab); if (sec.more) setMore(true);
      setOpen(Array.from(new Set([...saved, sec.id])));
      const anchor = target![1] ? 'set-' + target![1] : 'sec-' + sec.id;
      setFlash(sec.id);
      setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 380);
      setTimeout(() => setFlash(''), 2200);
    } else {
      setOpen(saved);
      if (p.get('t') === 'co') setTab('co');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggle = (id: string) => setOpen((o) => {
    const n = o.includes(id) ? o.filter((x) => x !== id) : [...o, id];
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(n)); } catch {}
    return n;
  });

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? visible.filter((s) => { const hay = `${s.title} ${s.desc} ${s.keys} ${s.parts.map((p) => p.title || '').join(' ')}`.toLowerCase(); return words.every((w) => hay.includes(w)); }) : [];
  const cur = hasCo ? tab : 'me';
  const main = visible.filter((s) => s.tab === cur && !s.more);
  const rare = visible.filter((s) => s.tab === cur && s.more);

  return (
    <div>
      <PageHeader title="Settings" subtitle={admin ? 'Your own choices, and the company’s' : 'Your own choices'}
        actions={<div className="relative w-64 max-w-full">
          <Icon name="search" size={18} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <Input value={qLive} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); }} placeholder="Search settings…" aria-label="Search settings" className="pl-9 h-9 rounded-xl" />
        </div>} />
      {words.length ? (
        <div className="space-y-3">
          <p className="text-sm text-muted">{found.length ? `${found.length} section${found.length === 1 ? '' : 's'} match “${q.trim()}”` : ''}</p>
          {found.length ? found.map((s) => <Fold key={s.id} s={s} open onToggle={() => {}} badge={hasCo ? (s.tab === 'me' ? 'My settings' : 'Company') : undefined} fixed />)
            : <div className="surface"><Empty icon="search">No settings match “{q.trim()}”. Try a simpler word, like “logo”, “password” or “rate”.</Empty></div>}
        </div>
      ) : (
        <>
          {hasCo && <Tabs value={cur} onChange={(v) => setTab(v as TabId)} tabs={[{ id: 'me', label: 'My settings' }, { id: 'co', label: 'Company' }]} />}
          {cur === 'co' && <p className="text-xs text-muted -mt-1 mb-3">Changes here apply to everyone in the company.</p>}
          <div className="space-y-3">
            {main.map((s) => <Fold key={s.id} s={s} open={open.includes(s.id)} flash={flash === s.id} onToggle={() => toggle(s.id)} />)}
          </div>
          {rare.length > 0 && (
            <div className="mt-5">
              <button onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex items-center gap-1 text-sm text-muted hover:text-fg px-1">
                {more ? 'Fewer options' : `More options (${rare.length})`}
                <Icon name="keyboard_arrow_down" size={18} className={cls('transition-transform duration-300', more && 'rotate-180')} />
              </button>
              {more && <div className="space-y-3 mt-3 feed-in">{rare.map((s) => <Fold key={s.id} s={s} open={open.includes(s.id)} flash={flash === s.id} onToggle={() => toggle(s.id)} />)}</div>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** One folding section. Its contents load the first time it opens and stay loaded, so typing isn’t lost when you fold it. */
function Fold({ s, open, onToggle, badge, flash, fixed }: { s: Section; open: boolean; onToggle: () => void; badge?: string; flash?: boolean; fixed?: boolean }) {
  const [loaded, setLoaded] = useState(open);
  const [settled, setSettled] = useState(open);
  useEffect(() => { if (open) setLoaded(true); else setSettled(false); }, [open]);
  return (
    <section id={'sec-' + s.id} className={cls('surface scroll-mt-20 md:scroll-mt-4 transition-shadow duration-500', flash && 'ring-2 ring-brand/50')}>
      <button type="button" aria-expanded={open} onClick={fixed ? undefined : onToggle}
        className={cls('w-full flex items-center gap-3.5 px-5 py-4 text-left rounded-[var(--radius)]', !fixed && 'hover:bg-panel/50')}>
        <span className="h-10 w-10 rounded-xl bg-soft text-brand grid place-items-center shrink-0"><Icon name={s.icon} size={21} filled={open} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-medium">{s.title}{badge && <span className="text-[10.5px] font-normal text-muted rounded-full bg-panel px-2 py-0.5">{badge}</span>}</span>
          <span className="block text-xs text-muted mt-0.5 truncate">{s.desc}</span>
        </span>
        {!fixed && <Icon name="keyboard_arrow_down" className={cls('text-muted shrink-0 transition-transform duration-300', open && 'rotate-180')} />}
      </button>
      <div className="grid transition-[grid-template-rows] duration-300 ease-out" style={{ gridTemplateRows: open ? '1fr' : '0fr', gridTemplateColumns: 'minmax(0, 1fr)' }}
        onTransitionEnd={(e) => { if (e.target === e.currentTarget && open) setSettled(true); }}>
        <div className="min-h-0 min-w-0" style={{ overflow: open && settled ? 'visible' : 'hidden' }} {...(!open ? { inert: '' } as any : {})}>
          {loaded && (
            <div className="border-t border-line/70 bg-panel/40 rounded-b-[var(--radius)] p-3 sm:p-4 space-y-5">
              {s.parts.map((p) => (
                <div key={p.id} id={'set-' + p.id} className="scroll-mt-20 md:scroll-mt-4 min-w-0">
                  {p.title && <h4 className="text-[11px] font-medium uppercase tracking-wider text-muted mb-2 px-1">{p.title}</h4>}
                  {p.node}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function DemoReset() {
  return (
    <Card title="Demo data">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted">Everything in this browser goes back to the sample data. Nothing online is touched.</p>
        <Btn variant="danger" onClick={async () => { if (await confirmDialog({ title: 'Reset all demo data?', message: 'Everything in this browser goes back to the sample data.', danger: true, confirmLabel: 'Reset', typeToConfirm: 'RESET' })) { db.resetLocal(); location.href = '/login'; } }}>Reset demo data</Btn>
      </div>
    </Card>
  );
}

const CO_FIELDS: [string, string, string?][] = [
  ['name', 'Company name'], ['legal_name', 'Legal name', 'Used in the copyright line at the bottom of every page. Leave empty to use the company name.'],
  ['tagline', 'Tagline'], ['address', 'Address'], ['phone', 'Phone'], ['email', 'Email'], ['website', 'Website'],
];

function General() {
  const { settings, saveSettings, audit } = useApp();
  const [s, setS] = useState(settings);
  const co = (k: string, v: string) => setS({ ...s, company: { ...s.company, [k]: v } });
  const qt = (k: string, v: any) => setS({ ...s, quote: { ...s.quote, [k]: v } });
  // Only the fields on this form; the logo, slides etc. are saved elsewhere and must not be overwritten.
  const mine = (x: typeof settings) => ({ company: Object.fromEntries(CO_FIELDS.map(([k]) => [k, (x.company as any)[k] || ''])), quote: x.quote, inactive_days: x.inactive_days, due_soon_days: x.due_soon_days, default_delivery_days: x.default_delivery_days, postcard_message: x.postcard_message });
  const dirty = JSON.stringify(mine(s)) !== JSON.stringify(mine(settings));
  const save = async () => { const m = mine(s); await saveSettings({ ...settings, ...m, company: { ...settings.company, ...m.company } }); await audit('edit', 'settings', 'app', 'Company and document settings'); toast('Saved'); };
  const owner = ((s.company as any).legal_name || s.company.name || 'Company').trim().replace(/\.$/, '');
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <Card title="Company (used on quotations, postcards and the copyright line)">
        <div className="space-y-3">
          {CO_FIELDS.map(([k, label, hint]) => (
            <Field key={k} label={label}>
              <Input value={(s.company as any)[k] || ''} placeholder={k === 'legal_name' ? s.company.name : undefined} onChange={(e) => co(k, e.target.value)} />
              {hint && <p className="text-[11px] text-muted mt-1">{hint} Shows as: <span className="text-fg">© {new Date().getFullYear()} {owner}. All rights reserved.</span></p>}
            </Field>
          ))}
          <p className="text-[11px] text-muted">The logo is under Branding and slides.</p>
        </div>
      </Card>
      <div className="space-y-4">
        <Card title="Quotation defaults">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quotation number pattern" className="col-span-2"><Input placeholder={`${s.quote.prefix}{YYYY}-{####}`} value={(s.quote as any).number_pattern || ''} onChange={(e) => qt('number_pattern', e.target.value)} />
              <p className="text-[11px] text-muted mt-1">{'{YYYY}'} year · {'{MM}'} month · {'{####}'} running number. Empty: {s.quote.prefix}2026-0101 style. Next: <b className="text-fg font-mono">{quoteNumber(s as any, [])}</b></p></Field>
            <Field label="Quotation prefix (when no pattern)"><Input value={s.quote.prefix} onChange={(e) => qt('prefix', e.target.value)} /></Field>
            <Field label="Continue numbering from"><Input inputMode="numeric" value={(s.quote as any).next_number || ''} onChange={(e) => qt('next_number', +e.target.value.replace(/\D/g, '') || '')} /></Field>
            <Field label="Order prefix"><Input value={s.quote.order_prefix} onChange={(e) => qt('order_prefix', e.target.value)} /></Field>
            <Field label="Validity (days)"><Input type="number" value={s.quote.validity_days} onChange={(e) => qt('validity_days', +e.target.value)} /></Field>
            <Field label="VAT %"><Input type="number" value={s.quote.vat_pct} onChange={(e) => qt('vat_pct', +e.target.value)} /></Field>
            <Field label="Blank item rows"><Input type="number" value={s.quote.item_rows} onChange={(e) => qt('item_rows', +e.target.value)} /></Field>
            <Field label="Footer" className="col-span-2"><Input value={s.quote.footer} onChange={(e) => qt('footer', e.target.value)} /></Field>
            <Field label="Terms (one per line)" className="col-span-2"><Textarea rows={4} value={s.quote.terms.join('\n')} onChange={(e) => qt('terms', e.target.value.split('\n'))} /></Field>
          </div>
        </Card>
        <Card title="Alerts & defaults">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Inactive customer after (days)"><Input type="number" value={s.inactive_days} onChange={(e) => setS({ ...s, inactive_days: +e.target.value })} /></Field>
            <Field label="“Due soon” warning (days)"><Input type="number" value={s.due_soon_days} onChange={(e) => setS({ ...s, due_soon_days: +e.target.value })} /></Field>
            <Field label="Default delivery time (days)"><Input type="number" value={s.default_delivery_days} onChange={(e) => setS({ ...s, default_delivery_days: +e.target.value })} /></Field>
            <Field label="Default postcard message" className="col-span-2"><Textarea rows={3} value={s.postcard_message} onChange={(e) => setS({ ...s, postcard_message: e.target.value })} /></Field>
          </div>
        </Card>
      </div>
      <div className={cls('lg:col-span-2 flex justify-end items-center gap-3', dirty && 'sticky bottom-3 z-10')}>
        {dirty && <span className="text-xs text-muted rounded-full bg-bg/90 px-3 py-1 shadow-sm">Unsaved changes</span>}
        {dirty && <Btn onClick={() => setS(settings)}>Undo changes</Btn>}
        <Btn variant="primary" disabled={!dirty} onClick={save}>Save company settings</Btn>
      </div>
    </div>
  );
}

function Rates() {
  const { rates, reloadRates, currentRate, audit, me, money } = useApp();
  const [d, setD] = useState(today()); const [r, setR] = useState(String(currentRate)); const [note, setNote] = useState('');
  const sorted = [...rates].sort((a, b) => (a.effective_date < b.effective_date ? 1 : -1));
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card title="Set new exchange rate">
        <p className="text-sm text-muted mb-3">Current: <b className="text-fg">1 USD = {currentRate.toLocaleString()} KHR</b>. Existing quotations, orders and imported sales keep the rate that was in effect on their date.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Effective from"><Input type="date" value={d} onChange={(e) => setD(e.target.value)} /></Field>
          <Field label="KHR per 1 USD"><Input type="number" value={r} onChange={(e) => setR(e.target.value)} /></Field>
          <Field label="Note" className="col-span-2"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        <div className="flex justify-end mt-3"><Btn variant="primary" onClick={async () => {
          if (!+r) return;
          await db.insert('exchange_rates', { effective_date: d, rate: +r, note, created_by: me?.id });
          await audit('create', 'exchange_rate', undefined, `${d}: ${r}`); await reloadRates(); setNote('');
        }}>Add rate</Btn></div>
        <p className="text-xs text-muted mt-3">Example: {money(100, undefined, 'BOTH')}</p>
      </Card>
      <Card title="Rate history" bodyClass="p-0">
        <table className="tbl"><thead><tr><th>Effective</th><th className="num">Rate</th><th>Note</th><th /></tr></thead>
          <tbody>{sorted.map((x: ExchangeRate) => <tr key={x.id}><td>{x.effective_date}</td><td className="num">{x.rate.toLocaleString()}</td><td className="text-muted">{x.note}</td>
            <td className="text-right"><button className="text-xs text-muted hover:text-bad" onClick={async () => { await deleteWithUndo({ table: 'exchange_rates', rows: [x], label: `Rate ${x.rate.toLocaleString()} from ${x.effective_date}`, audit, onUndone: reloadRates }); reloadRates(); }}>delete</button></td></tr>)}</tbody></table>
      </Card>
    </div>
  );
}

function Users() {
  const { audit, me } = useApp();
  const [users, setUsers] = useState<Profile[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [selId, setSelId] = useState('');
  const [draft, setDraft] = useState<Profile | null>(null);
  const [newU, setNewU] = useState({ name: '', email: '', password: '' });
  const [priceLists, setPriceLists] = useState<{ id: string; name: string; currency: string }[]>([]);
  useEffect(() => { db.list('price_lists').then(setPriceLists, () => setPriceLists([])); }, []);
  const load = async () => {
    const u = await db.list<Profile>('profiles'); setUsers(u);
    setCustomers(await db.list('customers'));
    const [s, p] = await Promise.all([db.list('sales'), db.list('products')]);
    setBrands(Array.from(new Set([...s.map((x: any) => x.brand), ...p.map((x: any) => x.brand)])).sort());
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { const u = users.find((x) => x.id === selId) || users.find((x) => x.role !== 'admin') || users[0]; if (u) { setSelId(u.id); setDraft(JSON.parse(JSON.stringify({ ...u, visibility: { ...DEFAULT_VIS, ...u.visibility } }))); } }, [selId, users]);

  async function create() {
    if (!newU.email || !newU.name) return;
    const base = { name: newU.name, email: newU.email, role: 'staff', title: 'Sales Executive', permissions: { dashboard: ['view'], customers: ['view'], quotations: ['view', 'create'] }, visibility: DEFAULT_VIS, active: true };
    if (supabase) {
      // Creates the auth user via Supabase sign-up (invite flow); profile row is created by DB trigger, then updated here.
      const { data, error } = await supabase.auth.signUp({ email: newU.email, password: newU.password || Math.random().toString(36).slice(2) + 'A1!' });
      if (error) { toast(error.message, 'bad'); return; }
      if (data.user) await db.upsert('profiles', [{ id: data.user.id, ...base }]);
      toast('User created. They will get an email to confirm their address.');
    } else await db.insert('profiles', { ...base, password: newU.password || 'demo1234' });
    await audit('create', 'user', undefined, newU.email); setNewU({ name: '', email: '', password: '' }); load();
  }
  async function save() {
    if (!draft) return;
    const { password, mfa_secret, ...rest } = draft as any;
    await db.update('profiles', draft.id, DEMO ? { ...rest, password } : rest);
    await audit('edit', 'permissions', draft.id, draft.email); load(); toast('Saved');
  }
  const setLevel = (m: Module, l: Level, on: boolean) => {
    const cur = new Set(draft!.permissions[m] || []);
    if (on) { cur.add(l); cur.add('view'); } else { cur.delete(l); if (l === 'view') cur.clear(); }
    setDraft({ ...draft!, permissions: { ...draft!.permissions, [m]: Array.from(cur) as Level[] } });
  };
  const vis = draft?.visibility || DEFAULT_VIS;
  const setVis = (patch: any) => setDraft({ ...draft!, visibility: { ...vis, ...patch } });
  const groups = Array.from(new Set(customers.map((c) => c.group_name || '').filter(Boolean)));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4">
      <div className="space-y-3">
        <Card title="Users" bodyClass="p-1">
          {users.map((u) => <button key={u.id} onClick={() => setSelId(u.id)} className={`w-full text-left px-3 py-2 rounded-md text-sm ${u.id === selId ? 'bg-brand text-brandfg' : 'hover:bg-panel'}`}>
            <div className="flex justify-between gap-2"><span className="truncate flex items-center gap-2"><Avatar p={u} size={22} />{u.name}</span>{u.role === 'admin' ? <span className="text-[10px] opacity-70">ADMIN</span> : u.active === false ? <span className="text-[10px] opacity-70">disabled</span> : null}</div>
            <div className="text-xs opacity-60 truncate">{u.email}</div></button>)}
        </Card>
        <Card title="Add user">
          <div className="space-y-2">
            <Input placeholder="Name" value={newU.name} onChange={(e) => setNewU({ ...newU, name: e.target.value })} />
            <Input placeholder="Email" type="email" value={newU.email} onChange={(e) => setNewU({ ...newU, email: e.target.value })} />
            <Input placeholder="Temporary password" type="text" value={newU.password} onChange={(e) => setNewU({ ...newU, password: e.target.value })} />
            <Btn className="w-full" onClick={create}>Create</Btn>
          </div>
        </Card>
      </div>
      {draft && (
        <div className="space-y-4">
          <Card title={`${draft.name} · ${draft.email}`} actions={<Btn variant="primary" onClick={save}>Save</Btn>}>
            <div className="grid sm:grid-cols-4 gap-3">
              <Field label="Photo" className="sm:col-span-4"><LogoUpload size="sm" label="Photo" value={draft.avatar} onChange={(v) => setDraft({ ...draft, avatar: v })} /></Field>
              <Field label="Name"><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
              <Field label="Job title"><Input value={draft.title || ''} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
              <Field label="Role"><Select className="w-full" disabled={draft.id === me?.id} value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as any })}><option value="staff">Staff</option><option value="admin">Admin (full access)</option></Select></Field>
              <Field label="Status"><Select className="w-full" disabled={draft.id === me?.id} value={draft.active === false ? 'off' : 'on'} onChange={(e) => setDraft({ ...draft, active: e.target.value === 'on' })}><option value="on">Active</option><option value="off">Disabled</option></Select></Field>
              {DEMO && <Field label="Password (demo)"><Input value={(draft as any).password || ''} onChange={(e) => setDraft({ ...draft, password: e.target.value } as any)} /></Field>}
            </div>
          </Card>
          {draft.role !== 'admin' && priceLists.length > 0 && (
            <Card title="Country and access">
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Country (the only prices this person sees)">
                  <Select className="w-full" value={draft.visibility?.price_list || (draft.visibility?.branch_only ? '' : 'kh')} aria-label="Country"
                    onChange={(e) => setDraft({ ...draft, visibility: { ...DEFAULT_VIS, ...draft.visibility, price_list: e.target.value || null } })}>
                    {draft.visibility?.branch_only && !draft.visibility?.price_list && <option value="">Choose a country…</option>}
                    {priceLists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.currency})</option>)}
                  </Select>
                </Field>
                <Field label="What this login opens">
                  <Select className="w-full" value={draft.visibility?.branch_only ? 'branch' : 'crm'} aria-label="Access"
                    onChange={(e) => { const b = e.target.value === 'branch';
                      if (b === !!draft.visibility?.branch_only) return; // the same choice again: keep the permissions
                      setDraft({ ...draft, visibility: { ...DEFAULT_VIS, ...draft.visibility, branch_only: b, price_list: draft.visibility?.price_list || (b ? null : 'kh') },
                        permissions: b ? { stock: ['view', 'create'] } : { dashboard: ['view'], customers: ['view'], quotations: ['view', 'create'], stock: ['view'] } }); }}>
                    <option value="crm">The CRM (by the permissions below)</option>
                    <option value="branch">Stock &amp; Price only (a branch)</option>
                  </Select>
                </Field>
              </div>
              <p className="text-xs text-muted mt-2">Each person sees only their own country&apos;s prices; only Admins see every country. A branch login sees only Stock &amp; Price and can upload its country&apos;s price list, never your customers, sales, quotations or products.</p>
            </Card>
          )}
          {draft.role === 'admin' ? <p className="text-sm text-muted">Admins have full access to every module and all data.</p> : draft.visibility?.branch_only ? null : (
            <>
              <Card title="Permission matrix" bodyClass="p-0">
                <div className="overflow-x-auto"><table className="tbl">
                  <thead><tr><th>Module</th><th className="text-center">None</th>{LEVELS.map((l) => <th key={l} className="text-center capitalize">{l}</th>)}</tr></thead>
                  <tbody>{MODULES.map((m) => {
                    const lv = draft.permissions[m] || [];
                    return <tr key={m}><td className="capitalize">{MODULE_LABEL[m] || m}</td>
                      <td className="text-center"><input type="radio" checked={!lv.length} onChange={() => setDraft({ ...draft, permissions: { ...draft.permissions, [m]: [] } })} /></td>
                      {LEVELS.map((l) => <td key={l} className="text-center"><input type="checkbox" checked={lv.includes(l)} onChange={(e) => setLevel(m, l, e.target.checked)} /></td>)}</tr>;
                  })}</tbody>
                </table></div>
              </Card>
              <Card title="Data visibility">
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={vis.only_assigned} onChange={(e) => setVis({ only_assigned: e.target.checked })} />Only customers assigned to this user</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={vis.show_cost} onChange={(e) => setVis({ show_cost: e.target.checked })} />Show cost price</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={vis.show_margin} onChange={(e) => setVis({ show_margin: e.target.checked })} />Show profit margin</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={vis.show_company_totals} onChange={(e) => setVis({ show_company_totals: e.target.checked })} />Show total company sales</label>
                  </div>
                  <div className="flex flex-wrap gap-3 items-center text-sm">
                    <span className="text-muted">Hide:</span>
                    <MultiSelect label="Brands" value={vis.hidden_brands} onChange={(v) => setVis({ hidden_brands: v })} options={brands.map((b) => ({ value: b, label: b }))} />
                    <MultiSelect label="Customer groups" value={vis.hidden_groups} onChange={(v) => setVis({ hidden_groups: v })} options={groups.map((g) => ({ value: g, label: g }))} />
                    <MultiSelect label="Customers" value={vis.hidden_customers} onChange={(v) => setVis({ hidden_customers: v })} options={customers.map((c) => ({ value: c.id, label: c.name }))} />
                  </div>
                  <div className="flex flex-wrap gap-1">{vis.hidden_brands.map((b) => <Badge key={b} tone="bad">brand: {b}</Badge>)}{vis.hidden_groups.map((b) => <Badge key={b} tone="bad">group: {b}</Badge>)}{vis.hidden_customers.length > 0 && <Badge tone="bad">{vis.hidden_customers.length} customers hidden</Badge>}</div>
                </div>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const parseAmount = (v: string) => { const n = parseFloat(String(v).replace(/[$,៛\s]/g, '')); return isFinite(n) ? n : NaN; };

function Targets() {
  const { audit } = useApp();
  const [users, setUsers] = useState<Profile[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [state, setState] = useState<Record<string, 'saving' | 'saved' | 'error'>>({});
  const load = async () => setTargets(await db.list<Target>('targets'));
  useEffect(() => { db.list<Profile>('profiles').then((u) => setUsers(u.filter((x) => x.active !== false))); load(); }, []);
  useEffect(() => { setVals(Object.fromEntries(targets.filter((x) => Number(x.year) === year).map((x) => [`${x.user_id}|${Number(x.month)}`, String(Number(x.amount))]))); setState({}); }, [targets, year]);

  // Saves one cell. Called when you leave a box (Tab / click away) and by "Save all".
  async function saveCell(k: string, quiet = false) {
    const raw = (vals[k] ?? '').trim();
    const [uid, m] = k.split('|');
    const ex = targets.find((x) => x.user_id === uid && Number(x.year) === year && Number(x.month) === +m);
    const amt = raw === '' ? 0 : parseAmount(raw);
    if (Number.isNaN(amt)) { setState((s) => ({ ...s, [k]: 'error' })); if (!quiet) toast(`“${raw}” is not a number. Type an amount like 12000.`, 'bad'); return false; }
    if (ex && Number(ex.amount) === amt) return true;
    if (!ex && !amt) return true;
    setState((s) => ({ ...s, [k]: 'saving' }));
    try {
      if (ex) await db.update('targets', ex.id, { amount: amt });
      else await db.insert('targets', { user_id: uid, year, month: +m, amount: amt });
      setState((s) => ({ ...s, [k]: 'saved' }));
      return true;
    } catch (e: any) {
      setState((s) => ({ ...s, [k]: 'error' }));
      if (!quiet) toast('Could not save target: ' + (e.message || e), 'bad');
      return false;
    }
  }
  async function saveAll() {
    let ok = true;
    for (const k of Object.keys(vals)) ok = (await saveCell(k, true)) && ok;
    await load();
    if (ok) { await audit('edit', 'targets', undefined, String(year)); toast(`Targets for ${year} saved`); }
    else toast('Some targets were not saved. Boxes marked in red need a plain number.', 'bad');
  }
  const total = (uid: string) => MONTHS.reduce((a, _, i) => a + (parseAmount(vals[`${uid}|${i + 1}`] || '0') || 0), 0);

  return (
    <Card title={<span className="flex gap-2 items-center">Monthly sales targets (USD) <Select value={year} onChange={(e) => setYear(+e.target.value)}>{[new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1].map((y) => <option key={y}>{y}</option>)}</Select></span>}
      actions={<Btn variant="primary" onClick={saveAll}>Save all</Btn>} bodyClass="p-0">
      <p className="px-5 pt-4 text-xs text-muted">Type an amount in USD, e.g. 12000. Each box saves by itself when you move to the next one.</p>
      <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Sales person</th>{MONTHS.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">Year</th></tr></thead>
        <tbody>{users.map((u) => <tr key={u.id}><td className="whitespace-nowrap">{u.name}</td>{MONTHS.map((_, i) => {
          const k = `${u.id}|${i + 1}`; const st = state[k];
          return <td key={i} className="p-1"><input inputMode="decimal" aria-label={`${u.name} ${MONTHS[i]} ${year}`}
            className={`w-20 bg-bg border rounded px-1 h-7 text-right text-sm field ${st === 'error' ? 'border-bad' : st === 'saved' ? 'border-ok' : 'border-line'}`}
            value={vals[k] || ''} onChange={(e) => { setVals({ ...vals, [k]: e.target.value }); setState((s) => ({ ...s, [k]: undefined as any })); }}
            onBlur={async () => { if (await saveCell(k)) load(); }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} /></td>;
        })}<td className="num font-medium">${total(u.id).toLocaleString()}</td></tr>)}</tbody></table></div>
    </Card>
  );
}

function Labels() {
  const { settings, saveSettings, audit } = useApp();
  const [labels, setLabels] = useState(settings.labels || {});
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive);
  const keys = Object.keys(DICT).filter((k) => !q || `${k} ${DICT[k].en} ${DICT[k].km}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Card title="Rename any label (English & Khmer)" actions={<><Btn onClick={() => setLabels({})}>Reset all</Btn><Btn variant="primary" onClick={async () => { await saveSettings({ ...settings, labels }); await audit('edit', 'labels'); toast('Saved'); }}>Save</Btn></>} bodyClass="p-0">
      <div className="p-3"><Input placeholder="Search labels…" value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" /></div>
      <div className="overflow-x-auto max-h-[65vh]"><table className="tbl"><thead><tr><th>Key</th><th>English</th><th>ខ្មែរ</th></tr></thead>
        <tbody>{keys.map((k) => <tr key={k}><td className="font-mono text-xs text-muted">{k}</td>
          {(['en', 'km'] as const).map((l) => <td key={l} className="p-1"><input className="w-full bg-transparent border border-line rounded px-2 h-7 text-sm" placeholder={DICT[k][l]} value={labels[k]?.[l] || ''} onChange={(e) => setLabels({ ...labels, [k]: { ...labels[k], [l]: e.target.value } })} /></td>)}</tr>)}</tbody></table></div>
    </Card>
  );
}

function Security() {
  const { me, setMe, audit } = useApp();
  const [secret, setSecret] = useState(''); const [qr, setQr] = useState(''); const [code, setCode] = useState(''); const [factorId, setFactorId] = useState('');
  const [factors, setFactors] = useState<any[]>([]);
  const [pw, setPw] = useState('');
  useEffect(() => { if (supabase) supabase.auth.mfa.listFactors().then((r) => setFactors(r.data?.totp || [])); }, []);
  const enabled = supabase ? factors.some((f) => f.status === 'verified') : !!me?.mfa_secret;

  async function start() {
    if (supabase) {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
      if (error) { toast(error.message, 'bad'); return; }
      const d: any = data; setFactorId(d.id); setSecret(d.totp.secret); setQr(d.totp.qr_code);
    } else {
      const s = randomSecret(); setSecret(s); setQr(await QRCode.toDataURL(otpauthUri(s, me!.email)));
    }
  }
  async function verify() {
    if (supabase) {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) { toast(error.message, 'bad'); return; }
      setFactors((await supabase.auth.mfa.listFactors()).data?.totp || []);
    } else {
      if (!(await verifyTotp(secret, code))) { toast('Code does not match. Check your phone clock and try again.', 'bad'); return; }
      await db.update('profiles', me!.id, { mfa_secret: secret }); setMe({ ...me!, mfa_secret: secret });
    }
    await audit('enable_2fa', 'user', me!.id); setSecret(''); setQr(''); setCode('');
  }
  async function disable() {
    if (!(await confirmDialog({ title: 'Turn off 2-factor login?', message: 'Your account will only need your password to log in.', confirmLabel: 'Turn off', danger: true }))) return;
    if (supabase) { for (const f of factors) await supabase.auth.mfa.unenroll({ factorId: f.id }); setFactors([]); }
    else { await db.update('profiles', me!.id, { mfa_secret: null }); setMe({ ...me!, mfa_secret: null }); }
    await audit('disable_2fa', 'user', me!.id);
  }
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <MyProfile />
      <Card title="2-factor login (authenticator app)">
        <p className="text-sm mb-3">Status: {enabled ? <Badge tone="ok">enabled</Badge> : <Badge>off</Badge>}</p>
        {enabled ? <Btn variant="danger" onClick={disable}>Turn off</Btn> : !secret ? <Btn variant="primary" onClick={start}>Set up 2-factor login</Btn> : (
          <div className="space-y-3">
            <p className="text-sm">Scan with Google Authenticator, Microsoft Authenticator or similar, then enter the 6-digit code.</p>
            {qr && <img src={qr} alt="QR code" className="w-44 h-44 bg-white p-2 rounded border border-line" />}
            <p className="text-xs text-muted break-all">Key: <span className="font-mono">{secret}</span></p>
            <div className="flex gap-2"><Input inputMode="numeric" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="w-32" /><Btn variant="primary" onClick={verify}>Verify & enable</Btn></div>
          </div>
        )}
      </Card>
      <Card title="Change password">
        <div className="flex gap-2"><Input type="password" placeholder="New password (min 8)" value={pw} onChange={(e) => setPw(e.target.value)} />
          <Btn onClick={async () => {
            if (pw.length < 8) { toast('Use at least 8 characters.', 'bad'); return; }
            if (supabase) { const { error } = await supabase.auth.updateUser({ password: pw }); if (error) { toast(error.message, 'bad'); return; } }
            else await db.update('profiles', me!.id, { password: pw });
            await audit('change_password', 'user', me!.id); setPw(''); toast('Password changed');
          }}>Update</Btn></div>
      </Card>
    </div>
  );
}

function MyProfile() {
  const { me, setMe, audit, savePrefs } = useApp();
  const [name, setName] = useState(me?.name || '');
  if (!me) return null;
  async function save(patch: any, msg: string) {
    try { await db.update('profiles', me!.id, patch); setMe({ ...me!, ...patch }); await audit('edit', 'user', me!.id, msg); toast(msg); }
    catch (e: any) { toast('Could not save: ' + (e.message || e), 'bad'); }
  }
  return (
    <Card title="My profile" className="lg:col-span-2">
      <div className="flex flex-wrap items-center gap-5">
        <Avatar p={me} size={64} />
        <div className="space-y-2">
          <LogoUpload size="sm" label="Photo" value={me.avatar} onChange={(v) => save({ avatar: v }, v ? 'Profile photo updated' : 'Profile photo removed')} hint="Shown next to your name on customers, quotations and orders." />
        </div>
        <div className="flex items-end gap-2">
          <Field label="Name shown to others"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Btn disabled={!name.trim() || name === me.name} onClick={() => save({ name: name.trim() }, 'Name updated')}>Save</Btn>
        </div>
        <Btn variant="ghost" className="ml-auto" onClick={() => { savePrefs({ tour_done: false }); toast('The welcome tour will show on the dashboard'); }}>Show the welcome tour again</Btn>
      </div>
    </Card>
  );
}
