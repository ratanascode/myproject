'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/db';
import { useApp } from '@/lib/store';
import { customerStats, HEALTH_INFO, lastMonths } from '@/lib/insights';
import { cls, today } from '@/lib/utils';
import { Btn, Card } from './ui';
import { toast } from './Toast';
import type { Activity, Customer, Order, Profile, Quotation, Sale, Task } from '@/lib/types';

type AiTask = 'summary' | 'followup' | 'ask';

// The AI helper is a paid add-on. Without a key it stays completely hidden.
let enabledCache: Promise<boolean> | null = null;
export function useAiEnabled() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    enabledCache ??= fetch('/api/ai').then((r) => r.json()).then((j) => !!j.enabled).catch(() => false);
    enabledCache.then(setOn);
  }, []);
  return on;
}

/** Streams the AI answer into onText. Returns false when the AI helper hasn't been set up yet. */
async function askAi(p: { task: AiTask; context: string; question?: string; lang: 'en' | 'km'; company?: string }, onText: (t: string) => void, signal?: AbortSignal) {
  const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
  const r = await fetch('/api/ai', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(p) });
  if (r.status === 501) return false;
  if (!r.ok || !r.body) { const e = await r.json().catch(() => ({})); throw new Error(e.error || `Error ${r.status}`); }
  const rd = r.body.getReader(); const dec = new TextDecoder(); let out = '';
  for (;;) { const { done, value } = await rd.read(); if (done) break; out += dec.decode(value, { stream: true }); onText(out); }
  return true;
}

function useAi() {
  const { lang, settings } = useApp();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const [outLang, setOutLang] = useState<'en' | 'km'>(lang === 'km' ? 'km' : 'en');
  const ctl = useRef<AbortController | null>(null);
  const run = async (task: AiTask, context: string, question?: string) => {
    ctl.current?.abort(); const c = new AbortController(); ctl.current = c;
    setBusy(true); setText('');
    try {
      const ok = await askAi({ task, context, question, lang: outLang, company: settings.company?.name }, setText, c.signal);
      if (!ok) setSetup(true);
    } catch (e: any) { if (e?.name !== 'AbortError') toast('AI helper: ' + (e?.message || e), 'bad'); } finally { setBusy(false); }
  };
  return { text, busy, setup, run, outLang, setOutLang };
}

function Output({ text, busy, telegram }: { text: string; busy: boolean; telegram?: boolean }) {
  if (!text && !busy) return null;
  return (
    <div className="mt-3 rounded-xl border border-line bg-panel/50 p-3.5">
      <div className={cls('text-sm whitespace-pre-wrap leading-relaxed', busy && 'ai-caret')} aria-live="polite" data-no-tr>{text || 'Thinking…'}</div>
      {!busy && text && <div className="flex gap-2 mt-3">
        <Btn className="h-7 text-xs" onClick={() => { navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => toast('Select the text to copy it', 'bad')); }}>Copy</Btn>
        {telegram && <a href={`https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Btn className="h-7 text-xs">✈ Send on Telegram</Btn></a>}
      </div>}
    </div>
  );
}

function SetupNote() {
  return (
    <div className="mt-3 rounded-xl border border-dashed border-line p-3.5 text-sm space-y-1.5">
      <p className="font-medium">The AI helper isn’t switched on yet</p>
      <p className="text-muted">An admin needs to add an AI key once (about 5 minutes). Each use then costs roughly 1–3 US cents, paid to Anthropic.</p>
      <ol className="list-decimal pl-5 text-muted space-y-0.5">
        <li>Create a key at <b>console.anthropic.com</b> → API keys, and add some credit.</li>
        <li>In Vercel → project <b>myproject</b> → Settings → Environment Variables, add <code className="text-xs">ANTHROPIC_API_KEY</code> with that key.</li>
        <li>Redeploy (Deployments → ⋯ → Redeploy).</li>
      </ol>
    </div>
  );
}

function LangSwitch({ v, set }: { v: 'en' | 'km'; set: (x: 'en' | 'km') => void }) {
  return <div className="inline-flex rounded-md border border-line overflow-hidden text-xs" title="Language of the answer">{(['en', 'km'] as const).map((l) => <button key={l} onClick={() => set(l)} className={cls('h-6 px-2', v === l ? 'bg-fg text-bg' : 'hover:bg-panel')}>{l === 'en' ? 'EN' : 'ខ្មែរ'}</button>)}</div>;
}

// ---------- one customer ----------
export function AiCustomer({ c, sales, orders, quotations, acts, tasks }: { c: Customer; sales: Sale[]; orders: Order[]; quotations: Quotation[]; acts: Activity[]; tasks: Task[] }) {
  const { me, settings } = useApp();
  const ai = useAi();
  const enabled = useAiEnabled();
  const [mode, setMode] = useState<AiTask | null>(null);
  const context = () => {
    const months = lastMonths(24);
    const byM = months.map((m) => `${m}: ${sales.filter((s) => s.date.startsWith(m)).reduce((a, s) => a + s.amount, 0).toFixed(0)}`);
    const y = +today().slice(0, 4);
    const brands = Array.from(new Set(sales.map((s) => s.brand))).map((b) => `${b}: ${y} ${sum(sales.filter((s) => s.brand === b && s.date.startsWith(String(y))))} / ${y - 1} ${sum(sales.filter((s) => s.brand === b && s.date.startsWith(String(y - 1))))}`);
    const st = customerStats(sales, settings.inactive_days || 60).get(c.id);
    return [
      `Customer: ${c.name}${c.company && c.company !== c.name ? ` (${c.company})` : ''}`,
      c.contact_person && `Contact person: ${c.contact_person}`, c.group_name && `Group: ${c.group_name}`, c.payment_terms && `Payment terms: ${c.payment_terms}`,
      c.notes && `Notes: ${c.notes}`,
      st && `Health: ${HEALTH_INFO[st.health].label}. Last 12 months ${st.last12.toFixed(0)}, the 12 months before ${st.prev12.toFixed(0)}. Last order ${st.last}. Usual days between orders: ${st.gapDays || 'unknown'}.`,
      `Sales by month (USD):\n${byM.join('\n')}`,
      `Sales by brand (${y} / ${y - 1}):\n${brands.join('\n') || 'none'}`,
      `Orders (latest 10):\n${orders.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10).map((o) => `${o.number} ${o.date} total ${o.total} paid ${o.paid_amount} delivery ${o.delivery_status}${o.payment_due ? ' payment due ' + o.payment_due : ''} items: ${o.items.slice(0, 6).map((i) => `${i.qty} ${i.unit} ${i.name} (${i.brand})`).join('; ')}`).join('\n') || 'none'}`,
      `Quotations:\n${quotations.slice(0, 10).map((q) => `${q.number} ${q.date} ${q.status} total ${q.total}${q.valid_until ? ' valid until ' + q.valid_until : ''}`).join('\n') || 'none'}`,
      `Notes, calls and payments (latest 12):\n${acts.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12).map((a) => `${a.date} ${a.type}${a.amount ? ' ' + a.amount : ''}: ${a.text}`).join('\n') || 'none'}`,
      `Open follow-ups: ${tasks.filter((t) => !t.done).map((t) => `${t.title} (due ${t.due})`).join('; ') || 'none'}`,
      `Salesperson: ${me?.name}, ${settings.company?.name || ''}`,
    ].filter(Boolean).join('\n\n');
  };
  const go = (t: AiTask) => { setMode(t); ai.run(t, context()); };
  if (!enabled) return null;
  return (
    <Card title={<span className="flex items-center gap-2">✨ AI helper</span>} actions={<LangSwitch v={ai.outLang} set={ai.setOutLang} />}>
      <div className="flex flex-wrap gap-2">
        <Btn disabled={ai.busy} onClick={() => go('summary')}>{ai.busy && mode === 'summary' ? 'Reading…' : 'Summarise this customer'}</Btn>
        <Btn disabled={ai.busy} onClick={() => go('followup')}>{ai.busy && mode === 'followup' ? 'Writing…' : 'Draft a follow-up message'}</Btn>
      </div>
      {ai.setup ? <SetupNote /> : <Output text={ai.text} busy={ai.busy} telegram={mode === 'followup'} />}
    </Card>
  );
}
const sum = (rows: Sale[]) => rows.reduce((a, s) => a + s.amount, 0).toFixed(0);

// ---------- ask about the numbers (dashboard) ----------
const SUGGEST = ['Which customers are buying less than last year?', 'Which brand grew the most this year?', 'Who should I call this week?', 'How are we doing against last year?'];
export function AiAsk({ sales, customers, profiles, orders }: { sales: Sale[]; customers: Customer[]; profiles: Profile[]; orders: Order[] }) {
  const ai = useAi();
  const enabled = useAiEnabled();
  const [q, setQ] = useState('');
  const context = useMemo(() => () => {
    const y = +today().slice(0, 4);
    const st = customerStats(sales);
    const pname = new Map(profiles.map((p) => [p.id, p.name]));
    const months = lastMonths(24).map((m) => `${m}: ${sum(sales.filter((s) => s.date.startsWith(m)))}`);
    const brands = Array.from(new Set(sales.map((s) => s.brand))).sort().map((b) => `${b}: ${y} ${sum(sales.filter((s) => s.brand === b && s.date.startsWith(String(y))))}, ${y - 1} ${sum(sales.filter((s) => s.brand === b && s.date.startsWith(String(y - 1))))}`);
    const people = profiles.map((p) => `${p.name}: ${y} ${sum(sales.filter((s) => s.sales_person === p.id && s.date.startsWith(String(y))))}, ${y - 1} ${sum(sales.filter((s) => s.sales_person === p.id && s.date.startsWith(String(y - 1))))}`);
    const owed = new Map<string, number>(); orders.forEach((o) => { const b = o.total - (o.paid_amount || 0); if (b > 0.009 && o.delivery_status !== 'cancelled') owed.set(o.customer_id, (owed.get(o.customer_id) || 0) + b); });
    const cust = customers.map((c) => ({ c, s: st.get(c.id) })).filter((x) => x.s).sort((a, b) => (b.s!.last12 + b.s!.prev12) - (a.s!.last12 + a.s!.prev12)).slice(0, 400)
      .map(({ c, s }) => `${c.name} | ${c.group_name || ''} | ${pname.get(c.assigned_to || '') || ''} | ${s!.last12.toFixed(0)} | ${s!.prev12.toFixed(0)} | ${s!.last} | ${HEALTH_INFO[s!.health].label} | ${(owed.get(c.id) || 0).toFixed(0)}`);
    return [`Today: ${today()}`, `Company sales by month (USD):\n${months.join('\n')}`, `Sales by brand:\n${brands.join('\n')}`, `Sales by salesperson:\n${people.join('\n')}`,
      `Customers (name | group | salesperson | last 12 months | 12 months before | last order | health | owes now):\n${cust.join('\n')}`].join('\n\n');
  }, [sales, customers, profiles, orders]);
  const ask = (text = q) => { if (!text.trim()) return; setQ(text); ai.run('ask', context(), text.trim()); };
  if (!enabled) return null;
  return (
    <Card title="✨ Ask about your sales" actions={<LangSwitch v={ai.outLang} set={ai.setOutLang} />}>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Which customers stopped buying Yarn Pro?" aria-label="Your question"
          className="flex-1 min-w-0 h-9 rounded-lg border border-line bg-bg px-3 text-sm focus:outline-none focus:border-fg" />
        <Btn variant="primary" disabled={ai.busy || !q.trim()}>{ai.busy ? '…' : 'Ask'}</Btn>
      </form>
      {!ai.text && !ai.busy && !ai.setup && <div className="flex flex-wrap gap-1.5 mt-3">{SUGGEST.map((s) => <button key={s} onClick={() => ask(s)} className="text-xs rounded-full border border-line px-2.5 h-7 hover:bg-panel hover:border-fg transition-colors">{s}</button>)}</div>}
      {ai.setup ? <SetupNote /> : <Output text={ai.text} busy={ai.busy} />}
      <p className="text-[11px] text-muted mt-2">Answers use only the sales you can see. The AI can make mistakes, so check important numbers.</p>
    </Card>
  );
}
