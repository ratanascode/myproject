'use client';
import { useMemo, useState } from 'react';
import type * as XLSXNS from 'xlsx';
// the Excel reader loads only when a file is read or made
let XLSX: typeof XLSXNS;
const loadXLSX = async () => { if (!XLSX) { const m: any = await import('xlsx'); XLSX = m.default?.utils ? m.default : m; } return XLSX; };
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { cls, today } from '@/lib/utils';
import { Btn, Card, Empty, Field, Input, Modal, Textarea } from './ui';
import { toast } from './Toast';
import { KIND, priceListNames, stockStatus, useSamples } from './Samples';
import type { Collection, Customer, Product, Profile, Sample, SampleStock } from '@/lib/types';

const ymLabel = (ym: string) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleString('en-GB', { month: 'long', year: 'numeric' }); };
const ymShift = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const n0 = (n: number) => (n || 0).toLocaleString('en-US');
const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** In the first week of a month, report the month before. */
const defaultYm = () => { const t = today(); return Number(t.slice(8, 10)) <= 7 ? ymShift(t.slice(0, 7), -1) : t.slice(0, 7); };

type Line = { key: string; brand: string; name: string; kind: Sample['kind']; pieces: number; customers: Set<string>; stock: number | null };
export type SamplesMonth = ReturnType<typeof monthReport>;

export function monthReport(ym: string, samples: Sample[], stock: SampleStock[], collections: Collection[], products: Product[], customers: Customer[], profiles: Profile[]) {
  const cols = new Map(collections.map((c) => [c.id, c])), cname = new Map(customers.map((c) => [c.id, c.name])), staff = new Map(profiles.map((p) => [p.id, p.name || p.email || 'Team member']));
  const onList = priceListNames(collections, products);
  const sum = (l: Sample[]) => l.reduce((a, s) => a + (s.qty || 1), 0);
  const given = samples.filter((s) => s.given_on?.startsWith(ym)).sort((a, b) => (a.given_on < b.given_on ? -1 : 1));
  const prev = samples.filter((s) => s.given_on?.startsWith(ymShift(ym, -1)));
  const returned = samples.filter((s) => s.status === 'returned' && s.returned_on?.startsWith(ym));
  const stockOf = (cid: string | null, kind: string) => stock.filter((x) => x.collection_id === cid && x.kind === kind && !x.product_id).reduce((a, x) => a + x.in_stock, 0);
  const lines = new Map<string, Line>();
  given.forEach((s) => {
    const k = s.collection_id + '|' + s.kind, c = cols.get(s.collection_id || '');
    const l = lines.get(k) || { key: k, brand: c?.brand || '', name: c?.name || 'Collection', kind: s.kind, pieces: 0, customers: new Set<string>(), stock: stock.some((x) => x.collection_id === s.collection_id && x.kind === s.kind) ? stockOf(s.collection_id, s.kind) : null };
    l.pieces += s.qty || 1; l.customers.add(cname.get(s.customer_id) || '—'); lines.set(k, l);
  });
  const byCust = new Map<string, { name: string; pieces: number; items: Map<string, number> }>();
  given.forEach((s) => {
    const x = byCust.get(s.customer_id) || { name: cname.get(s.customer_id) || '—', pieces: 0, items: new Map() };
    const n = cols.get(s.collection_id || '')?.name || 'Collection';
    x.pieces += s.qty || 1; x.items.set(n, (x.items.get(n) || 0) + (s.qty || 1)); byCust.set(s.customer_id, x);
  });
  const byStaff = new Map<string, number>();
  given.forEach((s) => { const k = s.given_by ? staff.get(s.given_by) || 'Team member' : (s.note?.match(/\bby ([A-Z][\w.]+)/)?.[1] || s.note?.match(/^(\w+) visit/i)?.[1] || 'Not recorded'); byStaff.set(k, (byStaff.get(k) || 0) + (s.qty || 1)); });
  const cur = stock.filter((st) => !stockStatus(st, cols, onList).discontinued);
  const label = (st: SampleStock) => `${cols.get(st.collection_id || '')?.name || 'Collection'}${st.product_id ? ' · ' + (products.find((p) => p.id === st.product_id)?.name || 'design') : ''}`;
  return {
    ym, label: ymLabel(ym), given, returned,
    pieces: sum(given), books: sum(given.filter((s) => s.kind === 'book')), hangers: sum(given.filter((s) => s.kind === 'hanger')), prevPieces: sum(prev), prevLabel: ymLabel(ymShift(ym, -1)),
    returnedPieces: sum(returned), customers: byCust.size, visits: new Set(given.map((s) => s.customer_id + '|' + s.given_on)).size,
    lines: [...lines.values()].sort((a, b) => b.pieces - a.pieces || a.name.localeCompare(b.name)),
    byCust: [...byCust.values()].sort((a, b) => b.pieces - a.pieces || a.name.localeCompare(b.name)),
    byStaff: [...byStaff].sort((a, b) => b[1] - a[1]),
    stockNow: { date: today(), books: cur.filter((s) => s.kind === 'book').reduce((a, s) => a + s.in_stock, 0), hangers: cur.filter((s) => s.kind === 'hanger').reduce((a, s) => a + s.in_stock, 0),
      discontinued: stock.filter((st) => stockStatus(st, cols, onList).discontinued).reduce((a, s) => a + s.in_stock, 0),
      out: samples.filter((s) => s.status === 'out').reduce((a, s) => a + (s.qty || 1), 0),
      low: cur.filter((s) => s.in_stock > 0 && s.in_stock <= s.low_at).map((s) => ({ name: label(s), kind: s.kind, n: s.in_stock })).sort((a, b) => a.n - b.n || a.name.localeCompare(b.name)),
      empty: cur.filter((s) => s.in_stock <= 0).map((s) => ({ name: label(s), kind: s.kind })).sort((a, b) => a.name.localeCompare(b.name)) },
  };
}

export function samplesEmail(r: SamplesMonth, o: { company: string; sender: string; note: string }) {
  const s = r.stockNow, diff = r.pieces - r.prevPieces;
  const vs = r.prevPieces || r.pieces ? ` (${r.prevLabel}: ${n0(r.prevPieces)}${diff ? `, ${diff > 0 ? '+' : ''}${n0(diff)}` : ''})` : '';
  const subject = `Samples report – ${r.label}${o.company ? ' – ' + o.company : ''}`;
  const top = (r.lines.length > 25 ? r.lines.slice(0, 25) : r.lines);
  const t: string[] = ['Hi,', '', `Here is the samples report for ${r.label}.`];
  if (o.note.trim()) t.push('', o.note.trim());
  t.push('', `Samples given: ${n0(r.pieces)} (${n0(r.books)} sample books, ${n0(r.hangers)} hangers) to ${n0(r.customers)} customers${vs}`,
    `Returned: ${n0(r.returnedPieces)}`,
    `Stock now (${s.date}): ${n0(s.books + s.hangers)} in current collections (${n0(s.books)} books, ${n0(s.hangers)} hangers)${s.discontinued ? `; ${n0(s.discontinued)} discontinued` : ''}`,
    `With customers in total: ${n0(s.out)}`);
  if (r.lines.length) { t.push('', 'Given by collection:'); top.forEach((l) => t.push(`- ${l.name} (${l.brand}, ${KIND[l.kind].toLowerCase()}): ${n0(l.pieces)}${l.stock != null ? ` · ${n0(l.stock)} left` : ''}`)); if (r.lines.length > top.length) t.push(`- …and ${r.lines.length - top.length} more collections`); }
  if (r.byCust.length) { t.push('', 'Given by customer:'); r.byCust.forEach((c) => t.push(`- ${c.name}: ${n0(c.pieces)} (${[...c.items].map(([n, q]) => (q > 1 ? `${n} ×${q}` : n)).join(', ')})`)); }
  if (r.byStaff.length > 1 || (r.byStaff[0] && r.byStaff[0][0] !== 'Not recorded')) { t.push('', 'Given by:'); r.byStaff.forEach(([n, q]) => t.push(`- ${n}: ${n0(q)}`)); }
  if (s.low.length || s.empty.length) {
    t.push('', `Running low (current collections): ${s.low.length ? s.low.slice(0, 20).map((x) => `${x.name} ${KIND[x.kind].toLowerCase()} (${x.n})`).join(', ') + (s.low.length > 20 ? `, +${s.low.length - 20} more` : '') : 'none'}`);
    if (s.empty.length) t.push(`None left: ${s.empty.slice(0, 20).map((x) => `${x.name} ${KIND[x.kind].toLowerCase()}`).join(', ')}${s.empty.length > 20 ? `, +${s.empty.length - 20} more` : ''}`);
  }
  t.push('', 'Best regards,', o.sender, o.company);
  const text = t.filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n').trim();

  const th = 'style="text-align:left;padding:4px 10px;border-bottom:1px solid #ddd;background:#f4f2fb"';
  const td = 'style="padding:4px 10px;border-bottom:1px solid #eee"';
  const tdn = 'style="padding:4px 10px;border-bottom:1px solid #eee;text-align:right"';
  const kpi = (n: string, l: string) => `<td style="padding:10px 14px;border:1px solid #e4e0f5;border-radius:8px"><div style="font-size:20px;font-weight:600">${n}</div><div style="color:#666;font-size:12px">${esc(l)}</div></td>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222">
<p>Hi,</p><p>Here is the samples report for <b>${esc(r.label)}</b>.</p>${o.note.trim() ? `<p>${esc(o.note.trim()).replace(/\n/g, '<br>')}</p>` : ''}
<table style="border-collapse:separate;border-spacing:6px"><tr>${kpi(n0(r.pieces), `Samples given${vs}`)}${kpi(n0(r.customers), 'Customers')}${kpi(n0(r.returnedPieces), 'Returned')}${kpi(n0(s.books + s.hangers), `Stock now (${s.date})`)}</tr></table>
<p style="color:#666;font-size:12px">${n0(r.books)} sample books and ${n0(r.hangers)} hangers given. Stock now: ${n0(s.books)} books, ${n0(s.hangers)} hangers in current collections${s.discontinued ? `, ${n0(s.discontinued)} discontinued` : ''}. ${n0(s.out)} with customers in total.</p>
${r.lines.length ? `<h3 style="font-size:15px;margin:16px 0 6px">Given by collection</h3><table style="border-collapse:collapse"><tr><th ${th}>Collection</th><th ${th}>Brand</th><th ${th}>Type</th><th ${th}>Given</th><th ${th}>Left</th></tr>${r.lines.map((l) => `<tr><td ${td}>${esc(l.name)}</td><td ${td}>${esc(l.brand)}</td><td ${td}>${KIND[l.kind]}</td><td ${tdn}>${n0(l.pieces)}</td><td ${tdn}>${l.stock == null ? '—' : n0(l.stock)}</td></tr>`).join('')}</table>` : '<p>No samples were given this month.</p>'}
${r.byCust.length ? `<h3 style="font-size:15px;margin:16px 0 6px">Given by customer</h3><table style="border-collapse:collapse"><tr><th ${th}>Customer</th><th ${th}>Pieces</th><th ${th}>Collections</th></tr>${r.byCust.map((c) => `<tr><td ${td}>${esc(c.name)}</td><td ${tdn}>${n0(c.pieces)}</td><td ${td}>${esc([...c.items].map(([n, q]) => (q > 1 ? `${n} ×${q}` : n)).join(', '))}</td></tr>`).join('')}</table>` : ''}
${s.low.length || s.empty.length ? `<h3 style="font-size:15px;margin:16px 0 6px">Stock to watch</h3><p>${s.low.length ? `<b>Running low:</b> ${esc(s.low.map((x) => `${x.name} ${KIND[x.kind].toLowerCase()} (${x.n})`).join(', '))}<br>` : ''}${s.empty.length ? `<b>None left:</b> ${esc(s.empty.map((x) => `${x.name} ${KIND[x.kind].toLowerCase()}`).join(', '))}` : ''}</p>` : ''}
<p>Best regards,<br>${esc(o.sender)}<br>${esc(o.company)}</p></div>`;
  return { subject, text, html };
}

export function SampleReport() {
  const { settings, me } = useApp();
  const { customers, collections, products, profiles } = useData(['customers', 'collections', 'products', 'profiles']);
  const { samples, stock } = useSamples();
  const [ym, setYm] = useState(defaultYm);
  const [draft, setDraft] = useState(false);
  const r = useMemo(() => monthReport(ym, samples, stock, collections, products, customers, profiles), [ym, samples, stock, collections, products, customers, profiles]);
  const s = r.stockNow;

  async function excel() {
    await loadXLSX();
    const cname = new Map(customers.map((c) => [c.id, c.name])), cols = new Map(collections.map((c) => [c.id, c])), staff = new Map(profiles.map((p) => [p.id, p.name]));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[`Samples report – ${r.label}`], [], ['Samples given', r.pieces], ['Sample books', r.books], ['Hangers', r.hangers], ['Customers', r.customers], [`Given in ${r.prevLabel}`, r.prevPieces], ['Returned', r.returnedPieces], [`Stock now (${s.date}), current collections`, s.books + s.hangers], ['Discontinued in stock', s.discontinued], ['With customers in total', s.out]]), 'Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.given.map((x) => ({ Date: x.given_on, Customer: cname.get(x.customer_id) || '', Brand: cols.get(x.collection_id || '')?.brand || '', Collection: cols.get(x.collection_id || '')?.name || '', Type: KIND[x.kind], Quantity: x.qty, Status: x.status, 'Given by': x.given_by ? staff.get(x.given_by) || '' : '', Note: x.note || '' }))), 'Samples given');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.lines.map((l) => ({ Collection: l.name, Brand: l.brand, Type: KIND[l.kind], Given: l.pieces, Customers: l.customers.size, 'Left now': l.stock ?? '' }))), 'By collection');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.byCust.map((c) => ({ Customer: c.name, Pieces: c.pieces, Collections: [...c.items].map(([n, q]) => (q > 1 ? `${n} ×${q}` : n)).join(', ') }))), 'By customer');
    XLSX.writeFile(wb, `Samples report ${r.ym}.xlsx`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Btn onClick={() => setYm(ymShift(ym, -1))} aria-label="Previous month">‹</Btn>
        <Input type="month" value={ym} onChange={(e) => e.target.value && setYm(e.target.value)} className="!w-44" aria-label="Month" />
        <Btn onClick={() => setYm(ymShift(ym, 1))} aria-label="Next month">›</Btn>
        <span className="flex-1" />
        <Btn onClick={excel}>Excel</Btn>
        <Btn variant="primary" onClick={() => setDraft(true)}>✉ Email draft</Btn>
      </div>
      <section aria-label="Totals" className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[[n0(r.pieces), 'Samples given', `${n0(r.books)} books · ${n0(r.hangers)} hangers · ${r.prevLabel}: ${n0(r.prevPieces)}`], [n0(r.customers), 'Customers', `${n0(r.visits)} visits`], [n0(r.returnedPieces), 'Returned', 'this month'], [n0(s.books + s.hangers), 'Stock now', `current collections, ${s.date}`]].map(([v, l, sub]) => (
          <div key={l} className="surface px-4 py-3"><div className="display text-2xl tabular-nums">{v}</div><div className="text-sm">{l}</div><div className="text-xs text-muted">{sub}</div></div>
        ))}
      </section>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start [&>*]:min-w-0">
        <Card title={<span>Given by collection <span className="text-muted font-normal text-xs">{r.lines.length}</span></span>}>
          {r.lines.length ? <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Collection</th><th className="hidden sm:table-cell">Type</th><th className="num">Given</th><th className="num">Left now</th></tr></thead>
            <tbody>{r.lines.map((l) => <tr key={l.key}><td><b className="font-medium">{l.name}</b> <span className="text-xs text-muted">{l.brand}<span className="sm:hidden"> · {KIND[l.kind].toLowerCase()}</span></span></td><td className="text-muted hidden sm:table-cell">{KIND[l.kind]}</td><td className="num">{n0(l.pieces)}</td><td className="num">{l.stock == null ? '—' : n0(l.stock)}</td></tr>)}</tbody></table></div>
            : <Empty icon="box">No samples given in {r.label}.</Empty>}
        </Card>
        <Card title={<span>Given by customer <span className="text-muted font-normal text-xs">{r.byCust.length}</span></span>}>
          {r.byCust.length ? <ul className="divide-y divide-line">{r.byCust.map((c) => <li key={c.name} className="py-2 text-sm flex gap-3"><span className="flex-1 min-w-0"><b className="font-medium">{c.name}</b><span className="block text-xs text-muted">{[...c.items].map(([n, q]) => (q > 1 ? `${n} ×${q}` : n)).join(', ')}</span></span><b className="tabular-nums">{n0(c.pieces)}</b></li>)}</ul>
            : <p className="text-sm text-muted">No customers this month.</p>}
          {r.byStaff.length > 0 && <p className="text-xs text-muted mt-3">Given by: {r.byStaff.map(([n, q]) => `${n} ${n0(q)}`).join(' · ')}</p>}
        </Card>
      </div>
      {(s.low.length > 0 || s.empty.length > 0) && <Card title="Stock to watch (current collections)">
        <p className="text-sm">{s.low.length > 0 && <><b className="font-medium">Running low:</b> {s.low.map((x) => `${x.name} ${KIND[x.kind].toLowerCase()} (${x.n})`).join(', ')}<br /></>}
          {s.empty.length > 0 && <><b className="font-medium">None left:</b> {s.empty.map((x) => `${x.name} ${KIND[x.kind].toLowerCase()}`).join(', ')}</>}</p>
      </Card>}
      {draft && <EmailDraft r={r} company={settings.company?.name || ''} sender={me?.name || ''} onClose={() => setDraft(false)} />}
    </div>
  );
}

function EmailDraft({ r, company, sender, onClose }: { r: SamplesMonth; company: string; sender: string; onClose: () => void }) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem('crm:samples-report-mail') || '{}'); } catch { return {}; } })();
  const [to, setTo] = useState<string>(saved.to || '');
  const [cc, setCc] = useState<string>(saved.cc || '');
  const [note, setNote] = useState('');
  const d = useMemo(() => samplesEmail(r, { company, sender, note }), [r, company, sender, note]);
  const remember = () => { try { localStorage.setItem('crm:samples-report-mail', JSON.stringify({ to, cc })); } catch {} };
  async function copy(quiet = false) {
    try {
      if ('ClipboardItem' in window) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([d.html], { type: 'text/html' }), 'text/plain': new Blob([d.text], { type: 'text/plain' }) })]);
      else await navigator.clipboard.writeText(d.text);
      if (!quiet) toast('Copied. Paste it into your email (Ctrl+V).');
      return true;
    } catch { if (!quiet) toast('Could not copy. Select the text below and copy it.', 'bad'); return false; }
  }
  async function openMail() {
    remember();
    const long = d.text.length > 1800;
    if (long) await copy(true);
    const body = long ? `${d.text.slice(0, d.text.indexOf('\n\n', 300) > 0 ? d.text.indexOf('\n\n', 300) : 600)}\n\n(The full report is copied: select this text and paste with Ctrl+V.)` : d.text;
    const q = [cc && `cc=${encodeURIComponent(cc)}`, `subject=${encodeURIComponent(d.subject)}`, `body=${encodeURIComponent(body)}`].filter(Boolean).join('&');
    location.href = `mailto:${encodeURIComponent(to).replace(/%40/g, '@').replace(/%2C/gi, ',')}?${q}`;
    if (long) toast('The full report is copied: paste it into the email.', 'info', { life: 8000 });
  }
  return (
    <Modal open onClose={onClose} wide title={`Email draft · ${r.label}`}
      footer={<><Btn onClick={() => { remember(); copy(); }}>Copy for email</Btn><Btn variant="primary" onClick={openMail}>Open in email app</Btn></>}>
      <div className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="To"><Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="manager@company.com" /></Field>
          <Field label="Cc (optional)"><Input value={cc} onChange={(e) => setCc(e.target.value)} placeholder="team@company.com" /></Field>
        </div>
        <Field label="Subject"><Input value={d.subject} readOnly /></Field>
        <Field label="Add a note (optional)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. New Acacia books arrive next week." /></Field>
        <div className={cls('rounded-xl border border-line bg-bg p-4 max-h-[45vh] overflow-auto text-sm')} aria-label="Preview" dangerouslySetInnerHTML={{ __html: d.html }} />
        <p className="text-xs text-muted">“Copy for email” keeps the tables when you paste into Gmail or Outlook. To and Cc are remembered on this device.</p>
      </div>
    </Modal>
  );
}
