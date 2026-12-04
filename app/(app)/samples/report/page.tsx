'use client';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { emailDraft, KIND_LABEL, monthReport, useSamples, ymLabel, ymShift, type MonthReport } from '@/lib/samples';
import { today } from '@/lib/utils';
import { Btn, Card, Denied, Field, Input, Modal, PageHeader, PageSkeleton, Textarea } from '@/components/ui';
import { toast } from '@/components/Toast';
import { SamplesTabs, Thumb } from '@/components/samples/parts';

async function toExcel(r: MonthReport, customers: Map<string, string>) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const t = r.totals;
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Samples Books Report', ymLabel(r.ym)], [],
    ['Opening balance', t.opening], ['New samples in', t.in], ['Returned by customers', t.returned], ['Delivered to customers', t.delivered], ['Stock corrections', t.adjust], ['Balance remaining', t.balance],
  ]), 'Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.lines.map((l) => ({ Code: l.book.code || '', Title: l.book.title, Grade: l.book.grade || '', Opening: l.opening, 'New in': l.in, Returned: l.returned, Delivered: l.delivered, Correction: l.adjust, Balance: l.balance }))), 'By book');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.customers.map((c) => ({ Customer: c.customer?.name || '', Delivered: c.delivered, Returned: c.returned, 'Still holding': c.outstanding }))), 'By customer');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.staff.map((s) => ({ 'Team member': s.name, Records: s.records, Delivered: s.delivered, Returned: s.returned, 'New in': s.in }))), 'By team member');
  const bmap = new Map(r.lines.map((l) => [l.book.id, l.book]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.moves.map((m) => ({ Date: m.date, Type: KIND_LABEL[m.kind], Book: bmap.get(m.book_id)?.title || '', Qty: m.qty, Customer: m.customer_id ? customers.get(m.customer_id) || '' : '', 'Received by': m.received_by || '', Note: m.note || '', 'Recorded by': m.by_name || '', Photo: m.photo && !m.photo.startsWith('data:') ? m.photo : '' }))), 'Records');
  XLSX.writeFile(wb, `samples-report-${r.ym}.xlsx`);
}

async function toPdf(r: MonthReport, company: string) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 14; let y = 18;
  const brand: [number, number, number] = [109, 92, 240];
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(16); pdf.text('Samples Books Report', M, y);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(90); pdf.text(`${ymLabel(r.ym)}${company ? ' · ' + company : ''}`, M, y + 6); pdf.setTextColor(0);
  y += 16;
  const t = r.totals;
  const kpis: [string, number][] = [['Opening', t.opening], ['New in', t.in], ['Returned', t.returned], ['Delivered', t.delivered], ['Balance', t.balance]];
  const kw = (W - 2 * M - 4 * 3) / 5;
  kpis.forEach(([l, v], i) => {
    const x = M + i * (kw + 3);
    if (i === 4) { pdf.setFillColor(...brand); pdf.setTextColor(255); } else { pdf.setFillColor(241, 239, 253); pdf.setTextColor(0); }
    pdf.roundedRect(x, y, kw, 16, 2, 2, 'F');
    pdf.setFontSize(8); pdf.text(l, x + 3, y + 5); pdf.setFontSize(13); pdf.setFont('helvetica', 'bold'); pdf.text(v.toLocaleString('en-US'), x + 3, y + 12.5); pdf.setFont('helvetica', 'normal');
  });
  pdf.setTextColor(0); y += 24;
  const table = (title: string, head: string[], rows: (string | number)[][], widths: number[]) => {
    if (y > 260) { pdf.addPage(); y = 18; }
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.text(title, M, y); y += 4;
    const row = (cells: (string | number)[], bold: boolean, fill?: boolean) => {
      if (y > 282) { pdf.addPage(); y = 18; }
      if (fill) { pdf.setFillColor(241, 239, 253); pdf.rect(M, y, W - 2 * M, 6.5, 'F'); }
      pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(8.5);
      let x = M;
      cells.forEach((c, i) => {
        const s = String(c); const num = i > 0 && typeof c === 'number';
        const txt = pdf.splitTextToSize(s, widths[i] - 2)[0] || '';
        pdf.text(txt, num ? x + widths[i] - 1.5 : x + 1.5, y + 4.5, { align: num ? 'right' : 'left' });
        x += widths[i];
      });
      y += 6.5;
    };
    row(head, true, true);
    rows.forEach((r) => row(r, false));
    y += 6;
  };
  table('By book', ['Title', 'Opening', 'New in', 'Returned', 'Delivered', 'Balance'], r.lines.map((l) => [l.book.title, l.opening, l.in, l.returned, l.delivered, l.balance]), [72, 22, 22, 22, 22, 22]);
  if (r.customers.length) table('By customer', ['Customer', 'Delivered', 'Returned', 'Still holding'], r.customers.map((c) => [c.customer?.name || 'Unknown', c.delivered, c.returned, c.outstanding]), [92, 30, 30, 30]);
  if (r.staff.length) table('By team member', ['Name', 'Records', 'Delivered', 'Returned', 'New in'], r.staff.map((s) => [s.name, s.records, s.delivered, s.returned, s.in]), [82, 25, 25, 25, 25]);
  pdf.save(`samples-report-${r.ym}.pdf`);
}

export default function SamplesReport() {
  const { can, me, settings, savePrefs } = useApp();
  const s = useSamples();
  const [ym, setYm] = useState(today().slice(0, 7));
  const [mail, setMail] = useState(false);
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => { const m = new URLSearchParams(location.search).get('m'); if (m && /^\d{4}-\d{2}$/.test(m)) setYm(m); }, []);
  useEffect(() => { setTo(me?.prefs?.samples_email_to || ''); setCc(me?.prefs?.samples_email_cc || ''); }, [me?.prefs?.samples_email_to, me?.prefs?.samples_email_cc]);

  const r = useMemo(() => monthReport(ym, s.allBooks, s.moves, s.allCustomers), [ym, s.allBooks, s.moves, s.allCustomers]);
  const company = settings.company?.name || '';
  const draft = useMemo(() => emailDraft(r, { company, sender: me?.name, note }), [r, company, me?.name, note]);
  const cnames = useMemo(() => new Map(s.allCustomers.map((c) => [c.id, c.name])), [s.allCustomers]);

  if (!can('samples')) return <Denied />;
  if (s.loading) return <PageSkeleton kpis />;
  const t = r.totals;

  const remember = () => savePrefs({ samples_email_to: to, samples_email_cc: cc });
  const openMail = () => {
    remember();
    const qs = [`subject=${encodeURIComponent(draft.subject)}`, `body=${encodeURIComponent(draft.text)}`, cc && `cc=${encodeURIComponent(cc)}`].filter(Boolean).join('&');
    location.href = `mailto:${encodeURIComponent(to).replace(/%40/g, '@').replace(/%2C/g, ',')}?${qs}`;
    savePrefs({ samples_report_sent: r.ym });
  };
  const copyHtml = async () => {
    remember();
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([draft.html], { type: 'text/html' }), 'text/plain': new Blob([draft.text], { type: 'text/plain' }) })]);
      toast('Copied with tables. Paste it into a new email in Gmail or Outlook.');
    } catch { await navigator.clipboard.writeText(draft.text); toast('Copied as text'); }
    savePrefs({ samples_report_sent: r.ym });
  };

  return (
    <div>
      <PageHeader title="Monthly samples report" subtitle={ymLabel(ym)}
        actions={<>
          <div className="flex items-center gap-1">
            <Btn onClick={() => setYm(ymShift(ym, -1))} aria-label="Previous month">‹</Btn>
            <Input type="month" value={ym} onChange={(e) => e.target.value && setYm(e.target.value)} className="w-40" aria-label="Month" />
            <Btn onClick={() => setYm(ymShift(ym, 1))} aria-label="Next month">›</Btn>
          </div>
          {can('samples', 'export') && <><Btn onClick={() => toExcel(r, cnames)}>Excel</Btn><Btn onClick={() => toPdf(r, company)}>PDF</Btn></>}
          <Btn variant="primary" onClick={() => setMail(true)}>Email draft</Btn>
        </>} />
      <SamplesTabs />

      <section aria-label="Totals" className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        {[['Opening balance', t.opening], ['New in', t.in], ['Returned', t.returned], ['Delivered', t.delivered], ['Balance remaining', t.balance]].map(([l, v], i) => (
          <div key={l as string} className={i === 4 ? 'rounded-2xl p-4 bg-brand text-brandfg col-span-2 md:col-span-1' : 'surface p-4'}>
            <div className={i === 4 ? 'text-xs opacity-85' : 'text-xs text-muted'}>{l}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{(v as number).toLocaleString('en-US')}</div>
          </div>
        ))}
      </section>
      <p className="mb-4 text-xs text-muted">Balance = opening + new in + returned − delivered{t.adjust ? ` + corrections (${t.adjust})` : ''}.</p>

      <Card title="By book" bodyClass="p-0" className="mb-4">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted border-b border-line">
              <th className="px-4 py-2.5 font-medium">Book</th>{['Opening', 'New in', 'Returned', 'Delivered', 'Balance'].map((h) => <th key={h} className="px-3 py-2.5 font-medium text-right">{h}</th>)}
            </tr></thead>
            <tbody>
              {r.lines.map((l) => (
                <tr key={l.book.id} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-2"><span className="flex items-center gap-2.5"><Thumb src={l.book.photo} alt="" size={24} /><span className="min-w-0"><span className="block truncate max-w-[260px]">{l.book.title}</span>{l.book.code && <span className="block text-xs text-muted">{l.book.code}</span>}</span></span></td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.opening}</td><td className="px-3 py-2 text-right tabular-nums">{l.in}</td><td className="px-3 py-2 text-right tabular-nums">{l.returned}</td><td className="px-3 py-2 text-right tabular-nums">{l.delivered}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{l.balance}</td>
                </tr>
              ))}
              {!r.lines.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">No samples in stock or moving in {ymLabel(ym)}.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="By customer" bodyClass="p-0">
          <table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted border-b border-line"><th className="px-4 py-2 font-medium">Customer</th><th className="px-3 py-2 font-medium text-right">Delivered</th><th className="px-3 py-2 font-medium text-right">Returned</th><th className="px-4 py-2 font-medium text-right">Holding</th></tr></thead>
            <tbody>{r.customers.map((c) => <tr key={c.id} className="border-b border-line/60 last:border-0"><td className="px-4 py-2 truncate max-w-[200px]">{c.customer?.name || 'Unknown'}</td><td className="px-3 py-2 text-right tabular-nums">{c.delivered}</td><td className="px-3 py-2 text-right tabular-nums">{c.returned}</td><td className="px-4 py-2 text-right tabular-nums font-semibold">{c.outstanding}</td></tr>)}
              {!r.customers.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-muted">No customer records this month.</td></tr>}</tbody></table>
        </Card>
        <Card title="By team member" bodyClass="p-0">
          <table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted border-b border-line"><th className="px-4 py-2 font-medium">Name</th><th className="px-3 py-2 font-medium text-right">Records</th><th className="px-3 py-2 font-medium text-right">Delivered</th><th className="px-3 py-2 font-medium text-right">Returned</th><th className="px-4 py-2 font-medium text-right">New in</th></tr></thead>
            <tbody>{r.staff.map((p) => <tr key={p.name} className="border-b border-line/60 last:border-0"><td className="px-4 py-2">{p.name}</td><td className="px-3 py-2 text-right tabular-nums">{p.records}</td><td className="px-3 py-2 text-right tabular-nums">{p.delivered}</td><td className="px-3 py-2 text-right tabular-nums">{p.returned}</td><td className="px-4 py-2 text-right tabular-nums">{p.in}</td></tr>)}
              {!r.staff.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-muted">No records this month.</td></tr>}</tbody></table>
        </Card>
      </div>

      <Modal open={mail} onClose={() => setMail(false)} title="Monthly email draft" wide
        footer={<div className="flex w-full flex-wrap justify-end gap-2">
          {can('samples', 'export') && <Btn onClick={() => toExcel(r, cnames)} className="sm:mr-auto h-10">Excel file</Btn>}
          <Btn onClick={copyHtml} className="h-10">Copy email</Btn>
          <Btn variant="primary" onClick={openMail} className="h-10">Open in mail app</Btn>
        </div>}>
        <div className="flex flex-col gap-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="To (separate several with commas)"><Input type="email" multiple value={to} onChange={(e) => setTo(e.target.value)} placeholder="manager@company.com" /></Field>
            <Field label="Cc"><Input type="email" multiple value={cc} onChange={(e) => setCc(e.target.value)} placeholder="team@company.com" /></Field>
          </div>
          <Field label="Subject"><Input value={draft.subject} readOnly /></Field>
          <Field label="Add a note (optional)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please reorder Math Grade 5 before school opens." /></Field>
          <div>
            <div className="text-xs text-muted mb-1">Preview</div>
            <div className="rounded-xl border border-line bg-white text-[#1c1830] p-4 max-h-[45vh] overflow-auto" dangerouslySetInnerHTML={{ __html: draft.html }} />
          </div>
          <p className="text-xs text-muted">“Open in mail app” starts a new email with this text in Gmail, Outlook or Mail on your phone. “Copy email” keeps the tables: paste it into a new email. Download the Excel file and attach it before sending.</p>
        </div>
      </Modal>
    </div>
  );
}
