'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CARD_BGS } from '@/lib/postcardStyles';
import { LogoUpload } from '@/components/LogoUpload';
import { imageToDataUrl } from '@/lib/image';
import { toast } from '@/components/Toast';
import { cls } from '@/lib/utils';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db, uid } from '@/lib/db';
import { Btn, Check, Denied, Field, Modal, MultiSelect, PageHeader, Select, Textarea, Input } from '@/components/ui';
import { Postcard, PostcardData } from '@/components/Postcard';
import { nodeToPng, nodesToPdf, downloadDataUrl } from '@/lib/exporter';
import { MONTHS, today } from '@/lib/utils';

export default function Page() { return <Suspense><Postcards /></Suspense>; }

function Postcards() {
  const sp = useSearchParams();
  const { t, can, settings, currency, currentRate, audit, saveSettings, me } = useApp();
  const { sales, customers, loading, reload } = useData(['sales', 'customers']);
  const cy = +today().slice(0, 4);
  const [sel, setSel] = useState<string[]>(sp.get('c') ? [sp.get('c')!] : []);
  const [ya, setYa] = useState(cy - 1);
  const [yb, setYb] = useState(cy);
  const [brands, setBrands] = useState<string[]>([]);
  const [m1, setM1] = useState(1);
  const [m2, setM2] = useState(12);
  const [message, setMessage] = useState(settings.postcard_message);
  const [show, setShow] = useState({ brands: true, chart: true, amounts: true, logos: true });
  const [bg, setBgS] = useState<string>((settings as any).postcard_bg || 'linen');
  useEffect(() => { try { const x = localStorage.getItem('pref:postcard-bg'); if (x) setBgS(x); } catch {} }, []);
  const setBg = (id: string) => { setBgS(id); try { localStorage.setItem('pref:postcard-bg', id); } catch {} };
  const companyLogo = (settings.company as any).logo as string | undefined;
  const canBrand = me?.role === 'admin' || can('settings', 'edit');
  const logoInput = useRef<HTMLInputElement>(null);
  const [logoFor, setLogoFor] = useState<string | null>(null);
  async function saveCustomerLogo(id: string, v: string | null) {
    try { await db.update('customers', id, { logo: v }); await audit('edit', 'customer', id, v ? 'Logo added' : 'Logo removed'); toast(v ? 'Customer logo saved' : 'Customer logo removed'); reload(); }
    catch (e: any) { toast('Could not save the logo: ' + (e.message || e), 'bad'); }
  }
  const [cur, setCur] = useState<'USD' | 'KHR' | 'BOTH'>(currency);
  const [busy, setBusy] = useState('');
  const [share, setShare] = useState<{ url: string; c: any } | null>(null);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});

  const years = Array.from(new Set(sales.map((s) => +s.date.slice(0, 4)))).sort();
  const allBrands = Array.from(new Set(sales.map((s) => s.brand))).sort();
  // The cards are drawn from a deferred copy of the settings: typing a message or picking months stays
  // instant, and the 60 previews catch up in the background.
  const inputs = useMemo(() => ({ sel, brands, m1, m2, ya, yb, message, cur, show, bg }), [sel, brands, m1, m2, ya, yb, message, cur, show, bg]);
  const di = useDeferredValue(inputs);
  const stale = di !== inputs;
  const targets = useMemo(() => (di.sel.length ? customers.filter((c) => di.sel.includes(c.id)) : customers).slice(0, 60), [di.sel, customers]);
  // the print copies are only built while printing
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before); window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);

  const cards = useMemo(() => { const { brands, m1, m2, ya, yb, message, cur, show, bg } = di; return targets.map((c) => {
    const cs = sales.filter((s) => s.customer_id === c.id && (!brands.length || brands.includes(s.brand)) && +s.date.slice(5, 7) >= m1 && +s.date.slice(5, 7) <= m2);
    const yr = (y: number) => cs.filter((s) => s.date.startsWith(String(y)));
    const A = yr(ya), B = yr(yb);
    const bmap = new Map<string, { a: number; b: number }>();
    A.forEach((s) => { const x = bmap.get(s.brand) || { a: 0, b: 0 }; x.a += s.amount; bmap.set(s.brand, x); });
    B.forEach((s) => { const x = bmap.get(s.brand) || { a: 0, b: 0 }; x.b += s.amount; bmap.set(s.brand, x); });
    const months = [];
    for (let m = m1; m <= m2; m++) {
      const k = String(m).padStart(2, '0');
      months.push({ label: MONTHS[m - 1], a: A.filter((s) => s.date.slice(5, 7) === k).reduce((x, s) => x + s.amount, 0), b: B.filter((s) => s.date.slice(5, 7) === k).reduce((x, s) => x + s.amount, 0) });
    }
    const d: PostcardData = {
      name: c.name, company: c.company, ya, yb,
      a: A.reduce((x, s) => x + s.amount, 0), b: B.reduce((x, s) => x + s.amount, 0),
      brands: Array.from(bmap).map(([name, v]) => ({ name, ...v })).sort((p, q) => q.b - p.b),
      months, message, from: settings.company.name, currency: cur, rate: currentRate, show,
      logo: companyLogo || null, customerLogo: c.logo || null, bg,
    };
    return { c, d };
  }); }, [targets, sales, di, currentRate, settings.company.name, companyLogo]);

  if (!can('postcards')) return <Denied />;
  const canExport = can('postcards', 'export');
  const file = (n: string) => n.replace(/[^\wក-៿]+/g, '_');

  async function png(id: string, name: string) {
    const n = refs.current[id]; if (!n) return;
    downloadDataUrl(await nodeToPng(n, 4), `postcard_${file(name)}.png`);
    await audit('export', 'postcard', id, `PNG ${name}`);
  }
  async function pdfAll() {
    setBusy('Rendering PDF…');
    try {
      const nodes = cards.map((x) => refs.current[x.c.id]).filter(Boolean) as HTMLElement[];
      await nodesToPdf(nodes, `postcards_${yb}.pdf`, { w: 148, h: 105 });
      await audit('export', 'postcard', undefined, `Batch PDF (${nodes.length})`);
    } finally { setBusy(''); }
  }
  async function makeShare(c: any, d: PostcardData) {
    const token = uid().replace(/-/g, '') + Math.random().toString(36).slice(2, 8);
    const days = 30;
    await db.insert('share_links', { token, kind: 'postcard', payload: d, expires_at: new Date(Date.now() + days * 864e5).toISOString() });
    await audit('share', 'postcard', c.id, c.name);
    setShare({ url: `${location.origin}/share/${token}`, c });
  }

  return (
    <div>
      <PageHeader title={t('postcards')} subtitle={`${cards.length} card(s) · A6 (148 × 105 mm)`}
        actions={canExport && <>
          <Btn onClick={() => { flushSync(() => setPrinting(true)); window.print(); }}>{t('print')}</Btn>
          <Btn variant="primary" onClick={pdfAll} disabled={!!busy || !cards.length}>{busy || `PDF (${cards.length})`}</Btn>
        </>} />
      <div className="no-print grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
        <aside className="surface self-start divide-y divide-line/70 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto" aria-label="Postcard settings">
          <StudioSection n={1} title="Design & Branding">
            <div>
              <div className="text-xs text-muted mb-1.5">Background · <span className="text-fg">{CARD_BGS.find((b) => b.id === bg)?.name}</span></div>
              <div className="grid grid-cols-5 gap-1.5">
                {CARD_BGS.map((b) => (
                  <button key={b.id} title={b.name} aria-label={b.name} aria-pressed={bg === b.id} onClick={() => setBg(b.id)}
                    className={cls('btn-fx aspect-square rounded-lg border bg-white', bg === b.id ? 'border-brand ring-2 ring-brand ring-offset-2 ring-offset-bg' : 'border-line')}
                    style={{ background: b.thumb.startsWith('#') ? b.thumb : `${b.thumb} center / ${b.id === 'room' ? 'cover' : '28px'} repeat, #f4f1eb` }} />
                ))}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted mb-1.5">Your logo</div>
              {canBrand
                ? <LogoUpload size="sm" value={companyLogo} label="Logo" hint="Saved for all postcards." onChange={async (v) => { await saveSettings({ ...settings, company: { ...settings.company, logo: v } as any }); await audit('edit', 'settings', 'app', v ? 'Company logo' : 'Company logo removed'); toast(v ? 'Logo saved' : 'Logo removed'); }} />
                : companyLogo ? <img src={companyLogo} alt="" className="h-10 object-contain" /> : <p className="text-xs text-muted">Ask the Admin to upload the company logo (Settings → General).</p>}
              <p className="text-[11px] text-muted mt-1.5">Customer logos are optional. Add one under any card, or in the customer’s details.</p>
            </div>
          </StudioSection>
          <StudioSection n={2} title="Recipients & Date Range">
            <Field group label="Customers"><MultiSelect wide label={t('customers')} value={sel} onChange={setSel} options={customers.map((c) => ({ value: c.id, label: c.name }))} /></Field>
            {!sel.length && customers.length > 60 && <p className="text-xs text-warn -mt-1">Showing the first 60 customers. Choose customers to narrow it down.</p>}
            <Field group label="Compare years"><span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 items-center"><Select className="w-full" aria-label="First year" value={ya} onChange={(e) => setYa(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</Select><span className="text-xs text-muted">vs</span><Select className="w-full" aria-label="Second year" value={yb} onChange={(e) => setYb(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</Select></span></Field>
            <Field group label="Months"><span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 items-center">
              <Select className="w-full" aria-label="From month" value={m1} onChange={(e) => setM1(+e.target.value)}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</Select><span className="text-xs text-muted">→</span>
              <Select className="w-full" aria-label="To month" value={m2} onChange={(e) => setM2(+e.target.value)}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</Select>
            </span></Field>
            <Field group label="Brands"><MultiSelect wide label={t('brands')} value={brands} onChange={setBrands} options={allBrands.map((b) => ({ value: b, label: b }))} /></Field>
          </StudioSection>
          <StudioSection n={3} title="Card Elements">
            <div className="grid grid-cols-2 gap-x-3">
              <Check checked={show.logos} onChange={(v) => setShow({ ...show, logos: v })}>Logos</Check>
              {(['amounts', 'brands', 'chart'] as const).map((k) => <Check key={k} checked={show[k]} onChange={(v) => setShow({ ...show, [k]: v })}>{k === 'amounts' ? 'Amounts' : k === 'brands' ? 'Brand list' : 'Monthly chart'}</Check>)}
            </div>
            <Field label="Currency"><Select className="w-full" value={cur} onChange={(e) => setCur(e.target.value as any)}><option value="USD">USD</option><option value="KHR">KHR</option><option value="BOTH">USD + KHR</option></Select></Field>
            <Field label="Message"><Textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
            <button className="text-xs underline text-muted hover:text-fg" onClick={() => setMessage(t('thank_you'))}>Use the default thank-you ({t('thank_you')})</button>
          </StudioSection>
        </aside>
        <div aria-busy={stale} className="studio-grid rounded-[var(--radius)] border border-line/70 min-w-0 px-4 py-8 sm:px-8 sm:py-12 flex flex-wrap justify-center content-start gap-x-10 gap-y-12 min-h-[60vh]" aria-label="Postcard previews">
          {loading && <div className="skeleton card-elev" style={{ width: '148mm', maxWidth: '100%', height: '105mm' }} />}
          {!loading && !cards.length && <p className="self-center text-sm text-muted">No customers to make postcards for yet.</p>}
          {cards.map(({ c, d }) => (
            <figure key={c.id} className="cv-card space-y-3 max-w-full flex flex-col items-center">
              <div className="overflow-x-auto max-w-full p-3 -m-3"><div className="card-elev rounded-[3px] w-max"><Postcard d={d} ref={(n) => { refs.current[c.id] = n; }} /></div></div>
              <figcaption className="text-xs text-muted">{c.name}</figcaption>
              {canExport && <div className="flex flex-wrap justify-center gap-2">
                <Btn onClick={() => png(c.id, c.name)}>PNG</Btn>
                <Btn onClick={async () => { const n = refs.current[c.id]; if (n) { await nodesToPdf([n], `postcard_${file(c.name)}.pdf`, { w: 148, h: 105 }); await audit('export', 'postcard', c.id, `PDF ${c.name}`); } }}>PDF</Btn>
                <Btn onClick={() => makeShare(c, d)}>Share link / Telegram / Email</Btn>
              </div>}
              {can('customers', 'edit') && <div className="flex flex-wrap justify-center gap-2 text-xs">
                <button className="underline text-muted hover:text-fg" onClick={() => { setLogoFor(c.id); logoInput.current?.click(); }}>{c.logo ? 'Change customer logo' : '+ Customer logo (optional)'}</button>
                {c.logo && <button className="underline text-muted hover:text-bad" onClick={() => saveCustomerLogo(c.id, null)}>Remove</button>}
              </div>}
            </figure>
          ))}
        </div>
      </div>
      <input ref={logoInput} type="file" accept="image/*" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f || !logoFor) return;
        try { await saveCustomerLogo(logoFor, await imageToDataUrl(f, 360)); } catch (err: any) { toast(err.message || 'Could not use that image.', 'bad'); }
      }} />
      {/* print layout: one card per A4 half, cut lines */}
      {printing && <div className="hidden print-postcards">
        {cards.map(({ c, d }) => <div key={c.id} style={{ breakInside: 'avoid', margin: '10mm auto', width: '148mm' }}><Postcard d={d} /></div>)}
      </div>}
      {share && (
        <Modal open onClose={() => setShare(null)} title={`Share · ${share.c.name}`}>
          <div className="space-y-3">
            <Field label="Secure link (expires in 30 days, read-only, no login needed)"><Input readOnly value={share.url} onFocus={(e) => e.target.select()} /></Field>
            <div className="flex flex-wrap gap-2">
              <Btn onClick={() => navigator.clipboard.writeText(share.url)}>Copy link</Btn>
              <a target="_blank" href={`https://t.me/share/url?url=${encodeURIComponent(share.url)}&text=${encodeURIComponent(message)}`}><Btn>Send via Telegram</Btn></a>
              <a href={`mailto:${share.c.email || ''}?subject=${encodeURIComponent(`${settings.company.name} — ${yb} summary`)}&body=${encodeURIComponent(message + '\n\n' + share.url)}`}><Btn>Send via Email</Btn></a>
            </div>
            <p className="text-xs text-muted">Tip: download the PNG and attach it in Telegram for an image preview.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** One titled group of studio controls. */
function StudioSection({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="p-4 space-y-3">
      <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
        <span className="h-5 w-5 grid place-items-center rounded-md bg-brand/15 text-brand text-[10px] tracking-normal">{n}</span>{title}
      </h3>
      {children}
    </section>
  );
}
