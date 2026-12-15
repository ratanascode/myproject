'use client';
import Link from 'next/link';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { db } from '@/lib/db';
import { monthlyReview, Review, ymAdd, ymLabel } from '@/lib/monthly';
import { nodesToPdf } from '@/lib/exporter';
import { cls, today } from '@/lib/utils';
import { Btn, Card, Crumbs, Denied, Field, Input, PageHeader, PageSkeleton, Select, Textarea } from '@/components/ui';
import { toast } from '@/components/Toast';
import type { Target } from '@/lib/types';

const W = 1280, H = 720;
const usd = (n: number) => '$' + Math.round(n || 0).toLocaleString('en-US');
const chg = (a: number, b: number) => (b ? `${a >= b ? '▲' : '▼'} ${Math.abs(((a - b) / b) * 100).toFixed(0)}%` : '—');

export default function MonthlyReview() {
  const { can, me, settings, savePrefs, audit } = useApp();
  const { sales, customers, profiles, quotations, orders, loading } = useData(['sales', 'customers', 'profiles', 'quotations', 'orders']);
  const [targets, setTargets] = useState<Target[]>([]);
  useEffect(() => { db.list<Target>('targets').then(setTargets).catch(() => {}); }, []);
  const lastMonth = ymAdd(today().slice(0, 7), -1);
  const [ym, setYm] = useState(lastMonth);
  const [goalEdit, setGoalEdit] = useState<{ sales?: number; people: Record<string, number> }>({ people: {} });
  const notes: string = me?.prefs?.reviewNotes?.[ym] || '';
  const [noteDraft, setNoteDraft] = useState(notes);
  useEffect(() => { setNoteDraft(me?.prefs?.reviewNotes?.[ym] || ''); setGoalEdit({ people: {} }); }, [ym]); // eslint-disable-line react-hooks/exhaustive-deps
  const [present, setPresent] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const mine = me?.role !== 'admin' && !me?.visibility?.show_company_totals;
  const fmt = (n: number) => usd(n);

  const base = useMemo(() => (mine ? sales.filter((s) => s.sales_person === me?.id) : sales), [sales, mine, me]);
  const r0 = useMemo(() => monthlyReview(ym, { sales: base, customers, profiles: mine ? profiles.filter((p) => p.id === me?.id) : profiles, quotations, orders, targets: mine ? targets.filter((t) => t.user_id === me?.id) : targets }, fmt), [ym, base, customers, profiles, quotations, orders, targets, mine, me]); // eslint-disable-line react-hooks/exhaustive-deps
  const r: Review = useMemo(() => ({ ...r0, goals: { ...r0.goals, sales: goalEdit.sales ?? r0.goals.sales, people: r0.goals.people.map((p) => ({ ...p, goal: goalEdit.people[p.id] ?? p.goal })) } }), [r0, goalEdit]);

  const slides = useMemo(() => buildSlides(r, settings.company?.name || 'Sales', (settings.company as any)?.logo, noteDraft), [r, settings.company, noteDraft]);
  const months = Array.from({ length: 24 }, (_, i) => ymAdd(today().slice(0, 7), -i));
  const exportRef = useRef<HTMLDivElement>(null);

  if (!can('dashboard')) return <Denied />;
  if (loading) return <PageSkeleton rows={8} />;

  async function saveTargets() {
    const y = +r.next.slice(0, 4), m = +r.next.slice(5, 7);
    for (const p of r.goals.people) {
      const ex = targets.find((t) => t.user_id === p.id && t.year === y && t.month === m);
      if (ex) await db.update('targets', ex.id, { amount: p.goal }); else await db.insert('targets', { user_id: p.id, year: y, month: m, amount: p.goal });
    }
    await audit('edit', 'targets', undefined, `Targets for ${r.nextLabel} from monthly review`);
    setTargets(await db.list<Target>('targets'));
    toast(`Targets for ${r.nextLabel} saved for ${r.goals.people.length} people`);
  }
  async function pptx() {
    setBusy('pptx');
    try { await toPptx(r, settings.company?.name || 'Sales', noteDraft); await audit('export', 'monthly review', undefined, `${r.label} PowerPoint`); }
    catch (e: any) { toast('Could not make the PowerPoint: ' + (e?.message || e), 'bad'); } finally { setBusy(''); }
  }
  async function pdf() {
    setBusy('pdf');
    try { const nodes = Array.from(exportRef.current!.children) as HTMLElement[]; await nodesToPdf(nodes, `Sales review ${r.label}.pdf`, { w: 338.67, h: 190.5 }, { jpeg: true, scale: 2 }); }
    catch (e: any) { toast('Could not make the PDF: ' + (e?.message || e), 'bad'); } finally { setBusy(''); }
  }

  return (
    <div>
      <Crumbs items={[{ label: 'Reports', href: '/reports' }, { label: 'Monthly review' }]} />
      <PageHeader title="Monthly sales review" subtitle={`What happened in ${r.label}, what to improve, and goals for ${r.nextLabel}${mine ? ' · your own sales' : ''}`}
        actions={<>
          <Select value={ym} onChange={(e) => setYm(e.target.value)} aria-label="Month">{months.map((m) => <option key={m} value={m}>{ymLabel(m)}{m === lastMonth ? ' (last month)' : ''}</option>)}</Select>
          <Btn variant="primary" onClick={() => setPresent(0)}>▶ Present</Btn>
          <Btn disabled={!!busy} onClick={pptx}>{busy === 'pptx' ? 'Making…' : '⤓ PowerPoint'}</Btn>
          <Btn disabled={!!busy} onClick={pdf}>{busy === 'pdf' ? 'Making…' : '⤓ PDF'}</Btn>
        </>} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
        <div className="space-y-4">
          {slides.map((s, i) => (
            <div key={i} className="group relative">
              <ScaledSlide>{s}</ScaledSlide>
              <button onClick={() => setPresent(i)} className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity btn-fx h-8 px-3 rounded-lg bg-fg text-bg text-xs shadow">▶ Present from here</button>
              <div className="text-[11px] text-muted mt-1">Slide {i + 1} of {slides.length}</div>
            </div>))}
        </div>
        <div className="space-y-4 lg:sticky lg:top-4">
          <Card title={`Goals for ${r.nextLabel}`}>
            <Field label="Sales goal (USD)"><Input inputMode="decimal" value={r.goals.sales} onChange={(e) => setGoalEdit({ ...goalEdit, sales: +e.target.value.replace(/[^\d.]/g, '') || 0 })} /></Field>
            <p className="text-[11px] text-muted mt-1">{r.goals.basis}</p>
            {r.goals.people.length > 0 && <div className="mt-3 space-y-2">{r.goals.people.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm"><span className="flex-1 truncate">{p.name}</span>
                <Input className="!w-28 text-right" inputMode="decimal" value={p.goal} onChange={(e) => setGoalEdit({ ...goalEdit, people: { ...goalEdit.people, [p.id]: +e.target.value.replace(/[^\d.]/g, '') || 0 } })} /></label>))}
              <p className="text-[11px] text-muted">Split by each person’s share of the last 3 months. Change any number; the slides update.</p>
            </div>}
            {me?.role === 'admin' && r.goals.people.length > 0 && <Btn variant="primary" className="mt-3 w-full" onClick={saveTargets}>Save as {r.nextLabel} targets</Btn>}
            {me?.role === 'admin' && <p className="text-[11px] text-muted mt-2">Saved targets show in the goal ring, leaderboard and <Link className="underline" href="/settings?tab=targets">Settings → Sales targets</Link>.</p>}
          </Card>
          <Card title="Your notes (shown on the last slide)">
            <Textarea rows={5} className="w-full" placeholder="e.g. New price list from January. Stock of Yarn Pro arrives on the 10th." value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => { if (noteDraft !== notes) savePrefs({ reviewNotes: { ...(me?.prefs?.reviewNotes || {}), [ym]: noteDraft } }); }} />
          </Card>
          <p className="text-[11px] text-muted px-1">This review is worked out with fixed rules from your own sales, quotations and orders. It is free, private and instant. Check the suggestions before sharing.</p>
        </div>
      </div>

      {/* full-size copies for PDF export (off screen) */}
      <div className="fixed -left-[20000px] top-0" aria-hidden="true"><div ref={exportRef}>{slides.map((s, i) => <div key={i} style={{ width: W, height: H }}>{s}</div>)}</div></div>
      {present !== null && <Presenter slides={slides} start={present} onClose={() => setPresent(null)} />}
    </div>
  );
}

// ---------- slide frame & scaling ----------
function ScaledSlide({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.5);
  useEffect(() => { const el = box.current!; const ro = new ResizeObserver(() => setK(el.clientWidth / W)); ro.observe(el); return () => ro.disconnect(); }, []);
  // the full-size slide is placed absolutely, so its 1280px never widens the page on a phone
  return <div ref={box} className="relative w-full min-w-0 rounded-xl overflow-hidden shadow-lg border border-line" style={{ aspectRatio: `${W} / ${H}` }}><div className="absolute left-0 top-0" style={{ width: W, height: H, transform: `scale(${k})`, transformOrigin: 'top left' }}>{children}</div></div>;
}

function Presenter({ slides, start, onClose }: { slides: React.ReactNode[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [dir, setDir] = useState(1);
  const [k, setK] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fit = () => setK(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit(); window.addEventListener('resize', fit);
    root.current?.requestFullscreen?.().catch(() => {});
    const onFs = () => { if (!document.fullscreenElement) onClose(); };
    document.addEventListener('fullscreenchange', onFs);
    return () => { window.removeEventListener('resize', fit); document.removeEventListener('fullscreenchange', onFs); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (n: number) => { const x = Math.max(0, Math.min(slides.length - 1, n)); if (x !== i) { setDir(x > i ? 1 : -1); setI(x); } };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); go(i + 1); }
      if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(i - 1); }
      if (e.key === 'Escape') onClose();
      if (e.key === 'Home') go(0); if (e.key === 'End') go(slides.length - 1);
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });
  let sx = 0;
  return (
    <div ref={root} className="fixed inset-0 z-[95] bg-black flex items-center justify-center select-none" onClick={(e) => go(i + (e.clientX > window.innerWidth / 3 ? 1 : -1))}
      onTouchStart={(e) => { sx = e.touches[0].clientX; }} onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1)); }}>
      <div style={{ width: W * k, height: H * k }} className="relative overflow-hidden">
        <div key={i} className={dir > 0 ? 'slide-next' : 'slide-prev'} style={{ width: W, height: H, transform: `scale(${k})`, transformOrigin: 'top left' }}>{slides[i]}</div>
      </div>
      <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        {slides.map((_, n) => <button key={n} aria-label={`Slide ${n + 1}`} onClick={() => go(n)} className={cls('h-1.5 rounded-full transition-all', n === i ? 'w-6 bg-white' : 'w-1.5 bg-white/40')} />)}
      </div>
      <button className="absolute top-3 right-3 text-white/70 hover:text-white text-sm px-3 h-8 rounded-lg bg-white/10" onClick={(e) => { e.stopPropagation(); onClose(); }}>Esc · close</button>
    </div>
  );
}

// ---------- the slides ----------
const C = { ink: '#111111', muted: '#7a7a7a', line: '#e6e6e6', soft: '#f4f4f2', ok: '#15803d', bad: '#c62828', warm: '#b45309' };
const S = {
  slide: { width: W, height: H, background: '#ffffff', color: C.ink, fontFamily: 'Inter, "Kantumruy Pro", sans-serif', padding: '56px 72px', boxSizing: 'border-box', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column' } as React.CSSProperties,
  kicker: { fontSize: 18, letterSpacing: 2, textTransform: 'uppercase', color: C.muted, fontWeight: 600 } as React.CSSProperties,
  h: { fontSize: 44, fontWeight: 700, letterSpacing: -1, margin: '8px 0 28px', lineHeight: 1.1 } as React.CSSProperties,
};
function Frame({ kicker, title, children, n, company }: { kicker: string; title: string; children: React.ReactNode; n: number; company: string }) {
  return (
    <div className="paper" style={S.slide}>
      <div style={S.kicker}>{kicker}</div>
      <div style={S.h}>{title}</div>
      <div style={{ flex: 1, minHeight: 0 }}>{children}</div>
      <div style={{ position: 'absolute', left: 72, right: 72, bottom: 24, display: 'flex', justifyContent: 'space-between', fontSize: 14, color: C.muted }}><span>{company}</span><span>{n}</span></div>
    </div>
  );
}
function Big({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return <div style={{ background: C.soft, borderRadius: 20, padding: '22px 26px' }}><div style={{ fontSize: 17, color: C.muted }}>{label}</div><div style={{ fontSize: 46, fontWeight: 700, letterSpacing: -1, marginTop: 4 }}>{value}</div>{sub && <div style={{ fontSize: 18, marginTop: 4, color: tone || C.muted, fontWeight: tone ? 600 : 400 }}>{sub}</div>}</div>;
}
function HBars({ rows, max, showLy }: { rows: { name: string; v: number; ly?: number; note?: string }[]; max: number; showLy?: boolean }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{rows.map((b) => (
    <div key={b.name} style={{ display: 'grid', gridTemplateColumns: '230px 1fr 170px', alignItems: 'center', gap: 18, fontSize: 20 }}>
      <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.name}</div>
      <div style={{ position: 'relative', height: 26 }}>
        {showLy && b.ly ? <div style={{ position: 'absolute', top: 18, height: 6, width: `${(b.ly / max) * 100}%`, background: '#cfcfcf', borderRadius: 4 }} /> : null}
        <div style={{ height: showLy ? 16 : 26, width: `${Math.max(0.5, (b.v / max) * 100)}%`, background: C.ink, borderRadius: 6 }} />
      </div>
      <div style={{ textAlign: 'right', fontWeight: 600 }}>{usd(b.v)} {b.note && <span style={{ fontSize: 16, fontWeight: 600, color: b.note.startsWith('▲') ? C.ok : b.note.startsWith('▼') ? C.bad : C.muted }}>{b.note}</span>}</div>
    </div>))}</div>;
}

function buildSlides(r: Review, company: string, logo: string | undefined, notes: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let n = 1;
  const tone = (a: number, b: number) => (!b ? undefined : a >= b ? C.ok : C.bad);
  // 1 title
  out.push(
    <div className="paper" style={{ ...S.slide, background: C.ink, color: '#fff', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>{logo && <img src={logo} alt="" style={{ height: 64, maxWidth: 140, objectFit: 'contain', background: '#fff', borderRadius: 12, padding: 8 }} />}<span style={{ fontSize: 24, opacity: 0.85 }}>{company}</span></div>
      <div><div style={{ fontSize: 22, letterSpacing: 3, textTransform: 'uppercase', opacity: 0.6 }}>Monthly sales review</div><div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -3, lineHeight: 1 }}>{r.label}</div>
        <div style={{ fontSize: 28, marginTop: 18, opacity: 0.85 }}>{usd(r.sales)} in sales · {r.activeCustomers} customers · goal for {r.nextLabel}: {usd(r.goals.sales)}</div></div>
      <div style={{ fontSize: 16, opacity: 0.5 }}>Prepared {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
    </div>);
  n++;
  // 2 headline numbers
  out.push(<Frame n={n++} company={company} kicker="The month in numbers" title={`${usd(r.sales)} in ${r.label}`}>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
      <Big label="Sales" value={usd(r.sales)} sub={r.target ? `${Math.round((r.sales / r.target) * 100)}% of ${usd(r.target)} target` : undefined} tone={r.target ? tone(r.sales, r.target) : undefined} />
      <Big label="vs last month" value={chg(r.sales, r.prev)} sub={usd(r.prev)} tone={tone(r.sales, r.prev)} />
      <Big label="vs same month last year" value={chg(r.sales, r.ly)} sub={usd(r.ly)} tone={tone(r.sales, r.ly)} />
      <Big label="Invoices" value={String(r.invoices)} sub={`Average ${usd(r.avgInvoice)}`} />
      <Big label="Customers who bought" value={String(r.activeCustomers)} sub={`${r.newCustomers.length} new`} />
      <Big label="Quotations made" value={String(r.quotes.made)} sub={r.quotes.rate !== null ? `${Math.round(r.quotes.rate * 100)}% usually won` : undefined} />
    </div>
  </Frame>);
  // 3 trend
  const tmax = Math.max(1, ...r.trend.map((t) => Math.max(t.v, t.ly)));
  out.push(<Frame n={n++} company={company} kicker="Last 12 months" title="Sales trend">
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 400, borderBottom: `2px solid ${C.line}`, paddingBottom: 2 }}>
      {r.trend.map((t) => (
        <div key={t.ym} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', position: 'relative' }}>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 4 }}>{t.v >= 1000 ? `$${(t.v / 1000).toFixed(1)}k` : usd(t.v)}</div>
          <div style={{ width: '100%', display: 'flex', gap: 4, alignItems: 'flex-end', height: '88%' }}>
            <div style={{ flex: 1, height: `${(t.ly / tmax) * 100}%`, background: '#d4d4d4', borderRadius: '4px 4px 0 0' }} />
            <div style={{ flex: 1.4, height: `${(t.v / tmax) * 100}%`, background: t.ym === r.ym ? C.ink : '#555', borderRadius: '4px 4px 0 0' }} />
          </div>
        </div>))}
    </div>
    <div style={{ display: 'flex', gap: 14, marginTop: 8 }}>{r.trend.map((t) => <div key={t.ym} style={{ flex: 1, textAlign: 'center', fontSize: 16, fontWeight: t.ym === r.ym ? 700 : 400 }}>{t.label}</div>)}</div>
    <div style={{ display: 'flex', gap: 24, marginTop: 14, fontSize: 16, color: C.muted }}><span><b style={{ display: 'inline-block', width: 14, height: 14, background: '#555', borderRadius: 3, marginRight: 6, verticalAlign: -2 }} />This year</span><span><b style={{ display: 'inline-block', width: 14, height: 14, background: '#d4d4d4', borderRadius: 3, marginRight: 6, verticalAlign: -2 }} />Year before</span></div>
  </Frame>);
  // 4 brands
  const br = r.brands.slice(0, 8);
  out.push(<Frame n={n++} company={company} kicker="Brands" title={br[0] ? `${br[0].name} led the month` : 'Sales by brand'}>
    {br.length ? <HBars rows={br.map((b) => ({ name: b.name, v: b.v, ly: b.ly, note: b.ly ? chg(b.v, b.ly) : 'new' }))} max={Math.max(1, ...br.map((b) => Math.max(b.v, b.ly)))} showLy /> : <p style={{ fontSize: 22, color: C.muted }}>No sales this month.</p>}
    <div style={{ fontSize: 15, color: C.muted, marginTop: 18 }}>Grey line = same month last year. % = change vs last year.</div>
  </Frame>);
  // 5 team
  if (r.people.length) out.push(<Frame n={n++} company={company} kicker="Sales team" title="Who sold what">
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>{r.people.slice(0, 7).map((p, i) => {
      const k = p.target ? p.v / p.target : 0;
      return <div key={p.id} style={{ fontSize: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{['🥇', '🥈', '🥉'][i] || `${i + 1}.`} {p.name}</span><span style={{ fontWeight: 600 }}>{usd(p.v)}{p.target ? <span style={{ color: k >= 1 ? C.ok : C.muted, fontWeight: 400 }}> · {Math.round(k * 100)}% of {usd(p.target)}</span> : null}</span></div>
        <div style={{ height: 14, background: C.soft, borderRadius: 8, marginTop: 8, overflow: 'hidden' }}><div style={{ height: '100%', width: `${p.target ? Math.min(100, k * 100) : (p.v / Math.max(1, r.people[0].v)) * 100}%`, background: k >= 1 ? C.ok : C.ink, borderRadius: 8 }} /></div>
      </div>; })}</div>
  </Frame>);
  // 6 customers
  out.push(<Frame n={n++} company={company} kicker="Customers" title="Top, new and missing customers">
    <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr', gap: 28, fontSize: 19 }}>
      <div><div style={{ fontWeight: 700, marginBottom: 12 }}>🏆 Top customers</div>{r.top.slice(0, 7).map((c, i) => <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: `1px solid ${C.line}` }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i + 1}. {c.name}</span><b>{usd(c.v)}</b></div>)}</div>
      <div><div style={{ fontWeight: 700, marginBottom: 12 }}>👋 New this month</div>{r.newCustomers.length ? r.newCustomers.slice(0, 7).map((c) => <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: `1px solid ${C.line}` }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span><b>{usd(c.v)}</b></div>) : <div style={{ color: C.muted }}>None this month</div>}</div>
      <div><div style={{ fontWeight: 700, marginBottom: 12, color: C.warm }}>⚠ Didn’t order this month</div>{r.slipping.length ? r.slipping.slice(0, 7).map((c) => <div key={c.id} style={{ padding: '7px 0', borderBottom: `1px solid ${C.line}` }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div><div style={{ fontSize: 14, color: C.muted }}>usually {usd(c.usual)}/month · last {c.last || '—'}</div></div>) : <div style={{ color: C.muted }}>Every regular ordered 👍</div>}</div>
    </div>
  </Frame>);
  // 7 wins
  out.push(<Frame n={n++} company={company} kicker="What went well" title="Highlights">
    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>{r.wins.map((w, i) => <li key={i} style={{ display: 'flex', gap: 16, fontSize: 26, lineHeight: 1.3 }}><span style={{ color: C.ok, fontWeight: 700 }}>✓</span><span>{w}</span></li>)}</ul>
  </Frame>);
  // 8 improve
  out.push(<Frame n={n++} company={company} kicker="What to improve" title="Where we can do better">
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>{r.improve.map((x, i) => <div key={i} style={{ background: C.soft, borderRadius: 18, padding: '20px 24px', borderLeft: `6px solid ${C.warm}` }}><div style={{ fontSize: 23, fontWeight: 700 }}>{x.title}</div><div style={{ fontSize: 18, color: '#444', marginTop: 6, lineHeight: 1.35 }}>{x.detail}</div></div>)}</div>
  </Frame>);
  // 9 goals
  out.push(<Frame n={n++} company={company} kicker={`Goals for ${r.nextLabel}`} title={`Target: ${usd(r.goals.sales)}`}>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: 36 }}>
      <div>
        {r.goals.people.length > 0 && <><div style={{ fontWeight: 700, fontSize: 20, marginBottom: 10 }}>By sales person</div>{r.goals.people.map((p) => <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 20, padding: '8px 0', borderBottom: `1px solid ${C.line}` }}><span>{p.name}</span><b>{usd(p.goal)}</b></div>)}</>}
        {r.goals.brands.length > 0 && <><div style={{ fontWeight: 700, fontSize: 20, margin: '20px 0 10px' }}>By brand</div><div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{r.goals.brands.map((b) => <span key={b.name} style={{ background: C.soft, borderRadius: 999, padding: '6px 14px', fontSize: 17 }}>{b.name} <b>{usd(b.goal)}</b></span>)}</div></>}
      </div>
      <div><div style={{ fontWeight: 700, fontSize: 20, marginBottom: 10 }}>Actions</div>
        <ol style={{ margin: 0, paddingLeft: 26, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 21, lineHeight: 1.35 }}>{r.goals.actions.map((a, i) => <li key={i}>{a}</li>)}</ol></div>
    </div>
  </Frame>);
  // 10 notes
  if (notes.trim()) out.push(<Frame n={n++} company={company} kicker="Notes" title="From the manager"><div style={{ fontSize: 26, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{notes}</div></Frame>);
  return out;
}

// ---------- PowerPoint (editable, with real charts) ----------
async function toPptx(r: Review, company: string, notes: string) {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const p = new PptxGenJS();
  p.layout = 'LAYOUT_WIDE'; p.company = company; p.title = `Sales review ${r.label}`;
  const F = 'Arial', INK = '111111', MUT = '7A7A7A';
  const head = (s: any, kicker: string, title: string, n: number) => {
    s.addText(kicker.toUpperCase(), { x: 0.6, y: 0.35, w: 12, h: 0.4, fontFace: F, fontSize: 13, color: MUT, bold: true, charSpacing: 2 });
    s.addText(title, { x: 0.6, y: 0.75, w: 12, h: 0.8, fontFace: F, fontSize: 32, color: INK, bold: true });
    s.addText(`${company}    ${n}`, { x: 0.6, y: 7.0, w: 12.1, h: 0.3, fontFace: F, fontSize: 10, color: MUT, align: 'right' });
  };
  let n = 1;
  let s = p.addSlide(); s.background = { color: INK };
  s.addText('MONTHLY SALES REVIEW', { x: 0.7, y: 2.3, w: 12, h: 0.5, fontFace: F, fontSize: 18, color: 'AAAAAA', charSpacing: 3 });
  s.addText(r.label, { x: 0.7, y: 2.8, w: 12, h: 1.4, fontFace: F, fontSize: 66, color: 'FFFFFF', bold: true });
  s.addText(`${usd(r.sales)} in sales · ${r.activeCustomers} customers · goal for ${r.nextLabel}: ${usd(r.goals.sales)}`, { x: 0.7, y: 4.3, w: 12, h: 0.5, fontFace: F, fontSize: 20, color: 'DDDDDD' });
  s.addText(company, { x: 0.7, y: 0.6, w: 12, h: 0.5, fontFace: F, fontSize: 18, color: 'CCCCCC' });
  n++;
  s = p.addSlide(); head(s, 'The month in numbers', `${usd(r.sales)} in ${r.label}`, n++);
  const cards: [string, string, string][] = [
    ['Sales', usd(r.sales), r.target ? `${Math.round((r.sales / r.target) * 100)}% of ${usd(r.target)} target` : ''],
    ['vs last month', chg(r.sales, r.prev), usd(r.prev)], ['vs last year', chg(r.sales, r.ly), usd(r.ly)],
    ['Invoices', String(r.invoices), `Average ${usd(r.avgInvoice)}`], ['Customers who bought', String(r.activeCustomers), `${r.newCustomers.length} new`],
    ['Quotations made', String(r.quotes.made), r.quotes.rate !== null ? `${Math.round(r.quotes.rate * 100)}% usually won` : ''],
  ];
  cards.forEach(([l, v, sub], i) => {
    const x = 0.6 + (i % 3) * 4.1, y = 1.8 + Math.floor(i / 3) * 2.5;
    s.addShape(p.ShapeType.roundRect, { x, y, w: 3.9, h: 2.25, fill: { color: 'F4F4F2' }, line: { color: 'F4F4F2' }, rectRadius: 0.15 });
    s.addText([{ text: l + '\n', options: { fontSize: 13, color: MUT } }, { text: v + '\n', options: { fontSize: 34, bold: true, color: INK } }, { text: sub, options: { fontSize: 13, color: MUT } }], { x: x + 0.25, y: y + 0.15, w: 3.5, h: 1.95, fontFace: F, valign: 'top' });
  });
  s = p.addSlide(); head(s, 'Last 12 months', 'Sales trend', n++);
  s.addChart(p.ChartType.bar, [{ name: 'Year before', labels: r.trend.map((t) => t.label), values: r.trend.map((t) => Math.round(t.ly)) }, { name: 'This year', labels: r.trend.map((t) => t.label), values: r.trend.map((t) => Math.round(t.v)) }],
    { x: 0.6, y: 1.7, w: 12.1, h: 5.1, barDir: 'col', chartColors: ['D0D0D0', '333333'], showLegend: true, legendPos: 'b', valAxisLabelFormatCode: '$#,##0', catAxisLabelFontFace: F, valAxisLabelFontFace: F, legendFontFace: F, barGapWidthPct: 40 });
  const br = r.brands.slice(0, 8);
  s = p.addSlide(); head(s, 'Brands', br[0] ? `${br[0].name} led the month` : 'Sales by brand', n++);
  if (br.length) s.addChart(p.ChartType.bar, [{ name: 'Last year', labels: [...br].reverse().map((b) => b.name), values: [...br].reverse().map((b) => Math.round(b.ly)) }, { name: r.label, labels: [...br].reverse().map((b) => b.name), values: [...br].reverse().map((b) => Math.round(b.v)) }],
    { x: 0.6, y: 1.7, w: 12.1, h: 5.1, barDir: 'bar', chartColors: ['D0D0D0', '111111'], showLegend: true, legendPos: 'b', valAxisLabelFormatCode: '$#,##0', catAxisLabelFontFace: F, valAxisLabelFontFace: F, legendFontFace: F });
  if (r.people.length) {
    s = p.addSlide(); head(s, 'Sales team', 'Who sold what', n++);
    s.addTable([[{ text: 'Sales person', options: { bold: true } }, { text: 'Sales', options: { bold: true, align: 'right' } }, { text: 'Target', options: { bold: true, align: 'right' } }, { text: '% of target', options: { bold: true, align: 'right' } }],
      ...r.people.map((x) => [x.name, { text: usd(x.v), options: { align: 'right' } }, { text: x.target ? usd(x.target) : '—', options: { align: 'right' } }, { text: x.target ? Math.round((x.v / x.target) * 100) + '%' : '—', options: { align: 'right', color: x.target && x.v >= x.target ? '15803D' : INK } }])] as any,
      { x: 0.6, y: 1.8, w: 12.1, fontFace: F, fontSize: 16, border: { type: 'solid', color: 'E6E6E6', pt: 0.75 }, rowH: 0.5 });
  }
  s = p.addSlide(); head(s, 'Customers', 'Top, new and missing customers', n++);
  const col = (x: number, title: string, lines: string[]) => s.addText([{ text: title + '\n', options: { bold: true, fontSize: 16 } }, ...lines.map((l) => ({ text: l + '\n', options: { fontSize: 14 } }))], { x, y: 1.8, w: 3.9, h: 5, fontFace: F, valign: 'top', color: INK, paraSpaceAfter: 6 });
  col(0.6, 'Top customers', r.top.slice(0, 8).map((c, i) => `${i + 1}. ${c.name} — ${usd(c.v)}`));
  col(4.7, 'New this month', r.newCustomers.length ? r.newCustomers.slice(0, 8).map((c) => `${c.name} — ${usd(c.v)}`) : ['None this month']);
  col(8.8, 'Didn’t order this month', r.slipping.length ? r.slipping.slice(0, 8).map((c) => `${c.name} (usually ${usd(c.usual)}/month)`) : ['Every regular ordered']);
  s = p.addSlide(); head(s, 'What went well', 'Highlights', n++);
  s.addText(r.wins.map((w) => ({ text: w, options: { bullet: { code: '2713' } } })), { x: 0.6, y: 1.8, w: 12.1, h: 5, fontFace: F, fontSize: 22, color: INK, valign: 'top', paraSpaceAfter: 14 });
  s = p.addSlide(); head(s, 'What to improve', 'Where we can do better', n++);
  r.improve.forEach((x, i) => {
    const X = 0.6 + (i % 2) * 6.15, Y = 1.8 + Math.floor(i / 2) * 1.7;
    s.addShape(p.ShapeType.rect, { x: X, y: Y, w: 5.95, h: 1.5, fill: { color: 'F4F4F2' }, line: { color: 'F4F4F2' } });
    s.addShape(p.ShapeType.rect, { x: X, y: Y, w: 0.08, h: 1.5, fill: { color: 'B45309' }, line: { color: 'B45309' } });
    s.addText([{ text: x.title + '\n', options: { bold: true, fontSize: 17 } }, { text: x.detail, options: { fontSize: 13, color: '444444' } }], { x: X + 0.25, y: Y + 0.1, w: 5.55, h: 1.3, fontFace: F, valign: 'top', color: INK });
  });
  s = p.addSlide(); head(s, `Goals for ${r.nextLabel}`, `Target: ${usd(r.goals.sales)}`, n++);
  s.addText([{ text: 'By sales person\n', options: { bold: true, fontSize: 16 } }, ...r.goals.people.map((x) => ({ text: `${x.name}: ${usd(x.goal)}\n`, options: { fontSize: 15 } })),
    { text: '\nBy brand\n', options: { bold: true, fontSize: 16 } }, ...r.goals.brands.map((b) => ({ text: `${b.name}: ${usd(b.goal)}\n`, options: { fontSize: 15 } }))], { x: 0.6, y: 1.8, w: 5, h: 5, fontFace: F, valign: 'top', color: INK });
  s.addText([{ text: 'Actions\n', options: { bold: true, fontSize: 16 } }, ...r.goals.actions.map((a) => ({ text: a, options: { fontSize: 16, bullet: { type: 'number' as const } } }))], { x: 6, y: 1.8, w: 6.7, h: 5, fontFace: F, valign: 'top', color: INK, paraSpaceAfter: 8 });
  if (notes.trim()) { s = p.addSlide(); head(s, 'Notes', 'From the manager', n++); s.addText(notes, { x: 0.6, y: 1.8, w: 12.1, h: 5, fontFace: F, fontSize: 20, valign: 'top', color: INK }); }
  await p.writeFile({ fileName: `Sales review ${r.label}.pptx` });
}
