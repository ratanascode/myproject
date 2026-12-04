import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * AI helper: summarises a customer, drafts a follow-up message, or answers a question about the sales
 * numbers the signed-in person can already see (the page sends that data along with the question).
 * Needs ANTHROPIC_API_KEY in the Vercel project settings. Each use costs about one to three US cents.
 */
type Task = 'summary' | 'followup' | 'ask';
const TASKS: Record<Task, string> = {
  summary: 'Write a short briefing about this customer for a salesperson about to call them: how they are doing (trend, what they buy, what changed), anything owed or overdue, and 2-3 concrete suggestions. Use at most 6 short bullet points. No heading.',
  followup: 'Draft a short, warm follow-up message the salesperson can send to this customer on Telegram. Mention something specific from their history (a recent order, a brand they like, an open quotation or a payment due), be polite and natural, and end with a simple next step. Plain text, at most 90 words, no subject line, no placeholders in brackets. Sign with the salesperson name and company.',
  ask: 'Answer the question using only the data provided. Give the answer first, then the few numbers that support it. Use short bullet points or a small plain-text list when comparing several items. If the data does not contain the answer, say so and suggest what to look at instead.',
};

/** Is the AI helper switched on? (No key = hidden everywhere, nothing is ever charged.) */
export async function GET() {
  return Response.json({ enabled: !!process.env.ANTHROPIC_API_KEY }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: 'not_configured' }, { status: 501 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let who = 'Salesperson';
  // only signed-in staff may use it
  if (url && anon) {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
    const sb = createClient(url, anon, { auth: { persistSession: false } });
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data.user) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
    const { data: p } = await createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } }).from('profiles').select('name').eq('id', data.user.id).maybeSingle();
    if (p?.name) who = p.name;
  }
  let body: { task?: Task; lang?: 'en' | 'km'; context?: string; question?: string; company?: string };
  try { body = await req.json(); } catch { return Response.json({ error: 'Bad request' }, { status: 400 }); }
  const task = body.task && TASKS[body.task] ? body.task : null;
  if (!task || !body.context) return Response.json({ error: 'Bad request' }, { status: 400 });
  if (body.context.length > 400_000 || (body.question || '').length > 2000) return Response.json({ error: 'Too much data in one question' }, { status: 413 });
  const km = body.lang === 'km';

  const system = `You are the sales assistant inside the CRM of ${body.company || 'a distributor'} in Cambodia (fabrics, sofas and curtains, several brands). Amounts are in US dollars unless marked ៛ (Cambodian riel). Today is ${new Date().toISOString().slice(0, 10)}. The person asking is ${who}.
${TASKS[task]}
Reply in ${km ? 'Khmer (natural, polite business Khmer; keep brand names, product codes and numbers as they are)' : 'English'}. Do not invent facts, numbers or names that are not in the data.`;
  const content = `<data>\n${body.context}\n</data>${task === 'ask' ? `\n\nQuestion: ${body.question || ''}` : ''}`;

  const client = new Anthropic();
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      try {
        const s = client.beta.messages.stream({
          model: 'claude-opus-5-5',
          max_tokens: 4000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'low' },
          system,
          messages: [{ role: 'user', content }],
        });
        for await (const ev of s) {
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') ctrl.enqueue(enc.encode(ev.delta.text));
        }
        const final = await s.finalMessage();
        if (final.stop_reason === 'refusal') ctrl.enqueue(enc.encode('\n\n(The assistant could not answer this one. Try asking it differently.)'));
        if (final.stop_reason === 'max_tokens') ctrl.enqueue(enc.encode('…'));
      } catch (e) {
        const msg = e instanceof Anthropic.AuthenticationError ? 'The AI key in Vercel is not valid.'
          : e instanceof Anthropic.RateLimitError ? 'The AI is busy right now. Please try again in a minute.'
          : e instanceof Anthropic.APIError ? `AI error ${e.status ?? ''}: ${e.message}`
          : 'Could not reach the AI service.';
        ctrl.enqueue(enc.encode(`\n\n⚠ ${msg}`));
      } finally { ctrl.close(); }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
