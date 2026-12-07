import { NextResponse } from 'next/server';
import { shop } from '@/shop.config';
import { totals, validateOrder, type OrderInput } from '@/lib/order';
import { money } from '@/lib/format';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Simple per-IP limit so nobody can flood your Telegram: 5 orders a minute.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 5;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function orderNumber() {
  const d = new Date(Date.now() + 7 * 3600_000); // Cambodia time
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, '');
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${ymd}-${rnd}`;
}

function buildMessage(no: string, o: OrderInput) {
  const t = totals(o.items, o.method, o.area);
  const both = (usd: number) => `${money(usd, 'USD')} (${money(usd, 'KHR')})`;
  const tg = o.telegram?.trim().replace(/^@/, '');
  const lines: string[] = [
    `🛒 <b>New order #${no}</b>`,
    '',
    `👤 ${esc(o.name.trim())}`,
    `📞 ${esc(o.phone.trim())}`,
  ];
  if (tg) lines.push(`💬 @${esc(tg)}`);
  if (o.method === 'delivery') {
    lines.push(`🚚 Delivery: ${esc(t.area?.name.en || '')}`);
    lines.push(`📍 ${esc(o.address!.trim())}`);
  } else {
    lines.push('🏪 Pick up at shop');
  }
  if (o.location) lines.push(`🗺 <a href="https://maps.google.com/?q=${o.location.lat},${o.location.lng}">Open map</a>`);
  lines.push(`💳 ${o.payment === 'cod' ? 'Cash on delivery / pickup' : 'Bank transfer (send QR)'}`);
  lines.push(`🌐 Customer language: ${o.lang === 'km' ? 'Khmer' : 'English'}`);
  lines.push('', '<b>Items</b>');
  for (const l of t.lines) {
    lines.push(`• ${l.qty} × ${esc(l.product.name.en)} (${esc(l.product.unit.en)}) @ ${money(l.product.price, 'USD')} = <b>${money(l.product.price * l.qty, 'USD')}</b>`);
  }
  lines.push('', `Subtotal: ${money(t.subtotal, 'USD')}`);
  if (o.method === 'delivery') lines.push(`Delivery: ${t.delivery === 0 ? 'Free' : money(t.delivery, 'USD')}`);
  lines.push(`<b>Total: ${both(t.total)}</b>`);
  if (o.note?.trim()) lines.push('', `📝 ${esc(o.note.trim())}`);
  return { text: lines.join('\n'), total: t.total };
}

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  if (limited(ip)) return NextResponse.json({ error: 'Too many orders. Please wait a minute.' }, { status: 429 });

  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }
  const err = validateOrder(body);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const order = body as OrderInput;
  const no = orderNumber();
  const { text, total } = buildMessage(no, order);

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.log(`[demo] order #${no} not sent (no Telegram settings)\n${text}`);
    return NextResponse.json({ ok: true, orderNo: no, total, demo: true });
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      console.error('Telegram error', res.status, data);
      return NextResponse.json({ error: 'Could not send the order' }, { status: 502 });
    }
  } catch (e) {
    console.error('Telegram request failed', e);
    return NextResponse.json({ error: 'Could not send the order' }, { status: 502 });
  }

  return NextResponse.json({ ok: true, orderNo: no, total });
}
