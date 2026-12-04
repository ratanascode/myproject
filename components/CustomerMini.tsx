'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { useApp } from '@/lib/store';
import { HEALTH_INFO } from '@/lib/insights';
import { Badge, Btn, Card } from './ui';
import { CustomerLogo } from './CustomerLogo';
import { Spark } from './Spark';
import { statsFor } from './Peek';
import type { Customer, Order, Sale } from '@/lib/types';

/** Small customer card for other pages: health, 12-month trend, what they owe, quick contact. */
export function CustomerMini({ c, sales, orders }: { c?: Customer | null; sales: Sale[]; orders: Order[] }) {
  const { money, settings } = useApp();
  const st = useMemo(() => (c ? statsFor(sales, settings.inactive_days || 60).get(c.id) : undefined), [c, sales, settings.inactive_days]);
  if (!c) return <Card title="Customer"><p className="text-sm text-muted">Choose a customer to see their details here.</p></Card>;
  const h = HEALTH_INFO[st?.health || 'none'];
  const owed = orders.filter((o) => o.customer_id === c.id && o.delivery_status !== 'cancelled').reduce((a, o) => a + Math.max(0, o.total - (o.paid_amount || 0)), 0);
  const tg = c.telegram ? (c.telegram.startsWith('@') ? `https://t.me/${c.telegram.slice(1)}` : `https://t.me/+${c.telegram.replace(/\D/g, '')}`) : '';
  return (
    <Card title="Customer" actions={<Link href={`/customers/${c.id}`} className="text-xs underline">Open</Link>}>
      <div className="flex items-center gap-3">
        <CustomerLogo c={c} size={44} />
        <div className="min-w-0 flex-1"><div className="font-medium truncate">{c.name}</div><div className="text-xs text-muted truncate">{[c.contact_person, c.group_name].filter(Boolean).join(' · ') || '—'}</div></div>
        <span title={h.hint}><Badge tone={h.tone}>{h.label}</Badge></span>
      </div>
      <div className="flex items-end justify-between gap-3 mt-4">
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <span className="text-xs text-muted">Last 12 months</span><span className="text-xs text-muted">Owes now</span>
          <b className="tabular-nums display">{money(st?.last12 || 0)}</b><b className={owed > 0.009 ? 'text-bad tabular-nums' : 'tabular-nums'}>{owed > 0.009 ? money(owed) : '—'}</b>
        </div>
        {st && <Spark data={st.months} className="w-28 h-10" tone={h.tone === 'ok' ? 'ok' : h.tone === 'warn' ? 'warn' : h.tone === 'bad' ? 'bad' : 'fg'} />}
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        {c.phone && <a href={`tel:${c.phone.replace(/\s/g, '')}`}><Btn>☎ {c.phone}</Btn></a>}
        {tg && <a href={tg} target="_blank" rel="noreferrer"><Btn>✈ Telegram</Btn></a>}
      </div>
    </Card>
  );
}
