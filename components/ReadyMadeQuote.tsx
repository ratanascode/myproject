'use client';
import { useMemo, useState } from 'react';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { quoteNumber } from '@/lib/documents';
import { ACACIA, acaciaLayout } from '@/lib/quoteDesigns';
import type { Layout } from '@/lib/types';
import { Btn, Card, Field, Input, Modal } from './ui';
import { toast } from './Toast';

/** Settings → Document layouts: the ready-made Acacia quote, set up for new quotations in one go. */
export function ReadyMadeQuote({ layouts, onDone }: { layouts: Layout[]; onDone: () => void }) {
  const { settings, saveSettings, me, audit } = useApp();
  const q = settings.quote as any, co = settings.company as any;
  const [open, setOpen] = useState(false);
  const [pattern, setPattern] = useState<string>(q.number_pattern || 'BAF{YYYY}/{MM}/{######}');
  const [next, setNext] = useState<string>(String(q.next_number || ''));
  const [days, setDays] = useState<string>(String(q.number_pattern ? settings.quote.validity_days || 7 : 7));   // 7 days, as on the sheet, the first time
  const [website, setWebsite] = useState<string>(co.website || '');
  const [noVat, setNoVat] = useState(true);
  const [busy, setBusy] = useState(false);
  const existing = layouts.find((l) => l.kind === 'quotation' && l.name === 'Acacia quote');
  const inUse = !!existing?.is_default;
  const preview = useMemo(() => { try { return quoteNumber({ ...settings, quote: { ...settings.quote, number_pattern: pattern, next_number: +next || 1 } as any }, []); } catch { return ''; } }, [pattern, next, settings]);

  async function apply() {
    setBusy(true);
    try {
      const company = { ...settings.company, website: website.trim() };
      await saveSettings({ ...settings, company, quote: { ...settings.quote, number_pattern: pattern.trim(), next_number: +next || 1, validity_days: +days || settings.quote.validity_days, ...(noVat ? { vat_pct: 0 } : {}) } as any });
      const grid = acaciaLayout({ company });
      for (const l of layouts) if (l.kind === 'quotation' && l.is_default && l.id !== existing?.id) await db.update('layouts', l.id, { is_default: false });
      if (existing) await db.update('layouts', existing.id, { grid, is_default: true });
      else await db.insert('layouts', { name: 'Acacia quote', kind: 'quotation', grid, is_default: true, created_by: me?.id });
      await audit('edit', 'layout', existing?.id, 'Acacia quote design for new quotations');
      setOpen(false); onDone();
      toast('New quotations and quick quotes now use the Acacia quote. To change one you already have, open it and pick “Acacia quote” in its Layout menu.', 'ok', { life: 10000 });
    } catch (e: any) { toast('Could not set it up: ' + (e?.message || e), 'bad'); } finally { setBusy(false); }
  }

  return (
    <Card title="Ready-made quotation design">
      <div className="grid sm:grid-cols-[170px_minmax(0,1fr)] gap-5 items-center">
        <Thumb />
        <div className="text-sm space-y-2">
          <p><b>Acacia quote</b>{inUse && <span className="pill pill-ok ml-2"><span className="pill-dot" aria-hidden="true" />Used for new quotations</span>}</p>
          <p className="text-muted">Blue QUOTE title and navy headings in a classic serif type; date, quote number, customer ID and validity box; Price (retail) and Price (discount) columns; Subtotal, Discnt. and TOTAL without VAT; exchange rate and total in riels; terms and a signature box.</p>
          <div className="flex flex-wrap gap-2 items-center">
            <Btn variant="primary" onClick={() => setOpen(true)}>{inUse ? 'Update it' : 'Use for new quotations'}</Btn>
            <span className="text-xs text-muted">To change one quotation, open it and pick “Acacia quote” in its Layout menu.</span>
          </div>
        </div>
      </div>
      {open && (
        <Modal open onClose={() => setOpen(false)} title="Use the Acacia quote for new quotations"
          footer={<><Btn onClick={() => setOpen(false)}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={apply}>{busy ? 'Setting up…' : 'Use this design'}</Btn></>}>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quote number pattern" className="col-span-2"><Input value={pattern} onChange={(e) => setPattern(e.target.value)} /></Field>
              <p className="col-span-2 -mt-1 text-xs text-muted">{'{YYYY}'} year · {'{MM}'} month · {'{######}'} running number (one # per digit). Next quote: <b className="text-fg font-mono">{preview}</b></p>
              <Field label="Continue numbering from"><Input inputMode="numeric" placeholder="e.g. 424" value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ''))} /></Field>
              <Field label="Valid for (days)"><Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} /></Field>
              <Field label="Website (under the address)" className="col-span-2"><Input placeholder="www.acaciafabrics.com" value={website} onChange={(e) => setWebsite(e.target.value)} /></Field>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={noVat} onChange={(e) => setNoVat(e.target.checked)} />No VAT on quotations (the design has no VAT line)</label>
            <p className="text-xs text-muted">The company name, address, phone and email come from Settings → Company and documents. Quotations you already have keep their design.</p>
          </div>
        </Modal>
      )}
    </Card>
  );
}

/** A small picture of the design. */
function Thumb() {
  const bar = (w: string, c = ACACIA.navy, h = 5) => <div style={{ width: w, height: h, background: c, borderRadius: 1 }} />;
  return (
    <div className="aspect-[1/1.41] w-[170px] rounded-lg border border-line bg-white p-2.5 flex flex-col gap-1.5 shadow-sm" aria-hidden>
      <div className="flex justify-between items-end"><div style={{ width: '58%', height: 6, background: '#555', borderRadius: 1 }} /><span style={{ color: ACACIA.title, fontFamily: ACACIA.font, fontWeight: 700, fontSize: 13, lineHeight: 1 }}>QUOTE</span></div>
      <div className="flex justify-between"><div className="space-y-1" style={{ width: '55%' }}>{[90, 70, 60, 64].map((w) => <div key={w} style={{ width: `${w}%`, height: 2, background: '#bbb' }} />)}</div><div className="space-y-0.5" style={{ width: '28%' }}>{[0, 1, 2, 3].map((i) => <div key={i} style={{ height: 4, border: '1px solid #444' }} />)}</div></div>
      {bar('34%')}
      <div className="space-y-1">{[50, 44, 60, 36].map((w) => <div key={w} style={{ width: `${w}%`, height: 2, background: '#bbb' }} />)}</div>
      {bar('100%', ACACIA.navy, 8)}
      <div style={{ border: '1px solid #444', borderTop: 0 }}>{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} style={{ height: 5, background: i % 2 ? ACACIA.stripe : '#fff' }} />)}</div>
      <div className="self-end space-y-0.5" style={{ width: '36%' }}>{[0, 1].map((i) => <div key={i} style={{ height: 2, background: '#bbb' }} />)}<div style={{ height: 5, background: ACACIA.total }} /></div>
      {bar('52%')}
      <div style={{ width: '52%', height: 14, border: '1px solid #444', borderTop: 0 }} />
    </div>
  );
}
