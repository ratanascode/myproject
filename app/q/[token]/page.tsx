'use client';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { db, supabase } from '@/lib/db';
import { GridEditor } from '@/components/GridEditor';
import { celebrate, CelebrateHost } from '@/components/Celebrate';
import { nodesToPdf } from '@/lib/exporter';
import { cls } from '@/lib/utils';
import { PaperSkeleton } from '@/components/ui';

type Portal = { number: string; date: string; valid_until?: string; status: string; total: number; rate: number; grid: any; accepted_at?: string; accepted_by?: string; customer?: string; company: any; documents: { kind: string; number: string; date: string; total: number; rate: number; grid: any }[] };
const DOC = { invoice: 'Invoice', receipt: 'Receipt', delivery_note: 'Delivery note' } as Record<string, string>;

async function load(token: string): Promise<Portal | null> {
  if (supabase) {
    const { data, error } = await supabase.rpc('portal_get', { p_token: token });
    if (error) throw error;
    return data as Portal | null;
  }
  // demo mode: read from this browser
  const l = (await db.list('share_links', { token }))[0];
  if (!l || l.kind !== 'quote' || (l.expires_at && new Date(l.expires_at) < new Date())) return null;
  const q = await db.get('quotations', l.payload.quotation_id); if (!q) return null;
  const c = q.customer_id ? await db.get('customers', q.customer_id) : null;
  const s = (await db.list('settings', { id: 'app' }))[0]?.value || {};
  const orders = (await db.list('orders')).filter((o: any) => o.quotation_id === q.id).map((o: any) => o.id);
  const docs = (await db.list('documents')).filter((d: any) => orders.includes(d.order_id));
  return { ...q, customer: c?.name, company: s.company || {}, documents: docs };
}

export default function CustomerPortal() {
  const { token } = useParams<{ token: string }>();
  const [p, setP] = useState<Portal | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number>(-1);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => { load(token).then(setP).catch((e) => { setErr(e?.message || String(e)); setP(null); }); }, [token]);

  async function accept() {
    if (!name.trim()) { setErr('Please type your name first.'); return; }
    setBusy(true); setErr('');
    try {
      if (supabase) { const { error } = await supabase.rpc('portal_accept', { p_token: token, p_name: name.trim() }); if (error) throw error; }
      else { const l = (await db.list('share_links', { token }))[0]; await db.update('quotations', l.payload.quotation_id, { status: 'accepted', accepted_at: new Date().toISOString(), accepted_by: name.trim() }); }
      setP(await load(token));
      celebrate({ title: 'Thank you! 🎉', sub: 'Your acceptance has been sent. We’ll be in touch shortly.', big: true });
    } catch (e: any) { setErr(e?.message || String(e)); } finally { setBusy(false); }
  }
  async function pdf() { if (page.current) await nodesToPdf([page.current], `${p!.number}.pdf`, { w: 210, h: 297 }); }

  if (p === undefined) return <div className="min-h-screen grid place-items-center p-4"><PaperSkeleton /></div>;
  if (!p) return <div className="min-h-screen grid place-items-center p-6 text-center"><div><p className="font-medium">This link isn’t valid any more.</p><p className="text-sm text-muted mt-1">{err ? 'Something went wrong. Please try again later.' : 'Please ask us for a new link.'}</p></div></div>;
  const c = p.company || {};
  const expired = p.valid_until && p.valid_until < new Date().toISOString().slice(0, 10);
  const canAccept = ['draft', 'sent'].includes(p.status) && !expired;
  const accepted = p.status === 'accepted' || p.status === 'converted';
  const usd = (n: number) => '$' + (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <div className="min-h-screen bg-canvas" data-no-tr>
      <CelebrateHost />
      <header className="no-print bg-bg border-b border-line">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center gap-3">
          {c.logo && <img src={c.logo} alt="" className="h-10 max-w-[64px] object-contain" />}
          <div className="min-w-0"><div className="font-semibold truncate">{c.name || 'Quotation'}</div><div className="text-xs text-muted truncate">{[c.phone, c.email].filter(Boolean).join(' · ')}</div></div>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        <section className="no-print surface p-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_320px] items-start page-enter">
          <div>
            <p className="text-sm text-muted">{p.customer ? `For ${p.customer}` : 'Quotation'}</p>
            <h1 className="text-2xl font-semibold tracking-tight">Quotation {p.number}</h1>
            <div className="text-3xl font-semibold tabular-nums mt-2">{usd(p.total)}</div>
            <p className="text-sm text-muted">≈ ៛{Math.round(p.total * (p.rate || 4100)).toLocaleString('en-US')} · dated {p.date}{p.valid_until ? ` · valid until ${p.valid_until}` : ''}</p>
            <div className="flex flex-wrap gap-2 mt-4">
              <button className="btn-fx h-9 px-3 rounded-lg border border-line bg-bg text-sm" onClick={pdf}>⤓ Download PDF</button>
              <button className="btn-fx h-9 px-3 rounded-lg border border-line bg-bg text-sm" onClick={() => window.print()}>Print</button>
            </div>
          </div>
          <div className={cls('rounded-2xl border p-4', accepted ? 'border-ok/50 bg-ok/5' : 'border-line bg-panel/40')}>
            {accepted ? <div className="text-center py-2"><div className="text-3xl" aria-hidden="true">✅</div><p className="font-medium mt-1">Accepted{p.accepted_by ? ` by ${p.accepted_by}` : ''}</p>
              {p.accepted_at && <p className="text-xs text-muted">{new Date(p.accepted_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
              <p className="text-sm text-muted mt-2">Thank you for your order. We’ll contact you about delivery.</p></div>
            : canAccept ? <div className="space-y-2.5">
              <p className="font-medium">Happy with this quotation?</p>
              <label className="block text-xs text-muted" htmlFor="nm">Your name</label>
              <input id="nm" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sok Dara" className="w-full h-10 rounded-lg border border-line bg-bg px-3 text-sm field" />
              <button disabled={busy} onClick={accept} className="btn-fx w-full h-10 rounded-lg bg-brand text-brandfg text-sm font-medium disabled:opacity-60">{busy ? 'Sending…' : 'Accept quotation'}</button>
              <p className="text-[11px] text-muted">By accepting, you confirm the order at the prices shown. Questions? Call {c.phone || 'us'}.</p>
            </div> : <p className="text-sm text-muted">{expired ? `This quotation expired on ${p.valid_until}. Please contact us for an updated one.` : `This quotation is ${p.status}.`}</p>}
            {err && <p className="text-sm text-bad mt-2">{err}</p>}
          </div>
        </section>
        {p.documents?.length > 0 && <section className="no-print surface p-5">
          <h2 className="font-medium mb-2">Your documents</h2>
          <ul className="divide-y divide-line">{p.documents.map((d, i) => <li key={i} className="py-2 flex items-center gap-3 text-sm">
            <span className="flex-1">{DOC[d.kind] || d.kind} <b>{d.number}</b> <span className="text-muted">· {d.date}</span></span>
            {d.kind !== 'delivery_note' && <span className="tabular-nums">{usd(d.total)}</span>}
            <button className="underline text-xs" onClick={() => setOpen(open === i ? -1 : i)}>{open === i ? 'Hide' : 'View'}</button></li>)}</ul>
        </section>}
        <div className="print-root overflow-x-auto">
          <GridEditor value={open >= 0 ? p.documents[open].grid : p.grid} onChange={() => {}} rate={open >= 0 ? p.documents[open].rate : p.rate} readOnly pageRef={page} />
        </div>
      </main>
      <footer className="no-print max-w-5xl mx-auto px-4 pb-8 text-center text-[11px] text-muted">© {new Date().getFullYear()} {String(c.legal_name || c.name || '').trim().replace(/\.+$/, '')}. All rights reserved.</footer>
    </div>
  );
}
