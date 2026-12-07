import { NextResponse } from 'next/server';

/** Sends one Telegram message. The bot token comes from the shop's own settings. */
export async function POST(req: Request) {
  const { token, chat_id, text } = await req.json().catch(() => ({}));
  if (!token || !chat_id || !text) return NextResponse.json({ ok: false, error: 'Missing bot token, chat ID or text' }, { status: 400 });
  if (!/^\d+:[\w-]+$/.test(token)) return NextResponse.json({ ok: false, error: 'That does not look like a bot token' }, { status: 400 });
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id, text: String(text).slice(0, 4000) }),
  }).catch((e) => ({ ok: false, json: async () => ({ description: String(e) }) } as any));
  const j = await r.json().catch(() => ({}));
  return NextResponse.json(r.ok ? { ok: true } : { ok: false, error: j.description || 'Telegram refused the message' }, { status: r.ok ? 200 : 502 });
}
