import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { dailyReportText } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

/** Runs every evening (vercel.json) and sends each shop's report to its Telegram chat. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: 'Supabase service key not set' }, { status: 500 });
  const sb = createClient(url, key, { auth: { persistSession: false } });
  // Cambodia time (UTC+7)
  const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const { data: shops } = await sb.from('shops').select('id,name,settings');
  const out: any[] = [];
  for (const s of shops || []) {
    const tg = s.settings?.telegram;
    if (!tg?.enabled || !tg.token || !tg.chat_id) continue;
    const kinds = ['orders', 'expenses', 'ingredients'];
    const rows: Record<string, any[]> = { orders: [], expenses: [], ingredients: [] };
    for (const k of kinds) {
      for (let from = 0; ; from += 1000) {
        let q = sb.from('records').select('data').eq('shop_id', s.id).eq('kind', k).range(from, from + 999);
        if (k === 'orders') q = q.gte('updated_at', new Date(Date.now() - 3 * 86400000).toISOString());
        const { data } = await q;
        rows[k].push(...(data || []).map((r: any) => r.data));
        if (!data || data.length < 1000) break;
      }
    }
    // the report groups by the server's calendar; shift paid times into Cambodia time first
    const shift = (iso?: string) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600000 + new Date().getTimezoneOffset() * 60000).toISOString() : iso);
    const orders = rows.orders.map((o) => ({ ...o, paid_at: shift(o.paid_at), created_at: shift(o.created_at) }));
    const text = dailyReportText(s.name, day, orders, rows.expenses, rows.ingredients);
    const r = await fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: tg.chat_id, text }),
    }).catch(() => null);
    out.push({ shop: s.id, ok: !!r?.ok });
  }
  return NextResponse.json({ sent: out });
}
