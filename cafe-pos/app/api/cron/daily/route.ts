import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { dailyReportText } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

/**
 * Runs every evening (vercel.json) and sends each shop's report to its Telegram chat.
 * The database hands the data over only to a caller that knows CRON_SECRET (see cron_report_data in schema.sql),
 * so no admin key is needed on the server.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 });
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data: shops, error } = await sb.rpc('cron_report_data', { secret });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Cambodia time (UTC+7); the report groups by the server's calendar, so shift times into Cambodia time first
  const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const shift = (iso?: string) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600000 + new Date().getTimezoneOffset() * 60000).toISOString() : iso);
  const out: any[] = [];
  for (const s of shops || []) {
    const tg = s.settings?.telegram;
    const orders = (s.orders || []).map((o: any) => ({ ...o, paid_at: shift(o.paid_at), created_at: shift(o.created_at) }));
    const text = dailyReportText(s.name, day, orders, s.expenses || [], s.ingredients || []);
    const r = await fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: tg.chat_id, text }),
    }).catch(() => null);
    out.push({ shop: s.id, ok: !!r?.ok });
  }
  return NextResponse.json({ sent: out });
}
