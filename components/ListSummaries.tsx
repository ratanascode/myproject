'use client';
import { useMemo } from 'react';
import { useApp } from '@/lib/store';
import { forecast } from '@/lib/insights';
import { addDays, cls, today } from '@/lib/utils';
import type { Order, Quotation } from '@/lib/types';

/** Quotations page: money in each stage and what is likely to be won. Click a stage to filter. */
export function PipelineStrip({ quotations, onPick }: { quotations: Quotation[]; onPick: (status: string) => void }) {
  const { money } = useApp();
  const f = useMemo(() => forecast(quotations), [quotations]);
  const label = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted' } as const;
  const shade = { draft: 'bg-chart2 text-fg', sent: 'bg-chart text-bg', accepted: 'bg-chart3 text-bg' };
  return (
    <section className="surface p-4 flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="min-w-[150px]"><div className="text-xs text-muted">Open quotations</div><div className="text-xl font-semibold tabular-nums display">{money(f.open, undefined, 'USD')}</div><div className="text-xs text-muted">likely to win {money(f.likely, undefined, 'USD')}</div></div>
      <div className="flex-1 min-w-[220px]">
        {f.open > 0 ? <div className="flex h-9 rounded-xl overflow-hidden gap-0.5">
          {f.stages.filter((s) => s.value > 0).map((s) => (
            <button key={s.stage} onClick={() => onPick(s.stage)} style={{ flexGrow: s.value }} title={`${s.count} ${label[s.stage].toLowerCase()} · ${money(s.value, undefined, 'USD')} · ${Math.round(s.p * 100)}% likely`}
              className={cls('min-w-[64px] text-[11px] px-2 truncate transition-[flex-grow] duration-700 hover:opacity-90', shade[s.stage])}>{label[s.stage]} · {s.count}</button>
          ))}
        </div> : <p className="text-sm text-muted">No open quotations right now.</p>}
      </div>
      <div className="text-xs text-muted">About {Math.round(f.rate * 100)}% of quotes are won</div>
    </section>
  );
}

/** Orders page: what to collect and deliver. Click a tile to filter. */
export function OrdersSummary({ orders, onPick }: { orders: Order[]; onPick: (filter: string) => void }) {
  const { money, settings } = useApp();
  const td = today(); const soon = settings.due_soon_days ?? 3;
  const live = orders.filter((o) => o.delivery_status !== 'cancelled');
  const bal = (o: Order) => Math.max(0, o.total - (o.paid_amount || 0));
  const owe = live.filter((o) => bal(o) > 0.009);
  const late = owe.filter((o) => o.payment_due && o.payment_due < td);
  const lateDel = live.filter((o) => ['pending', 'in_transit'].includes(o.delivery_status) && o.delivery_due && o.delivery_due < td);
  const dueSoon = live.filter((o) => o.delivery_status === 'pending' && o.delivery_due && o.delivery_due >= td && o.delivery_due <= addDays(td, soon));
  const tiles = [
    { k: 'unpaid', label: 'To collect', v: money(owe.reduce((a, o) => a + bal(o), 0), undefined, 'USD'), sub: `${owe.length} order${owe.length === 1 ? '' : 's'}`, tone: '' },
    { k: 'unpaid', label: 'Payments overdue', v: money(late.reduce((a, o) => a + bal(o), 0), undefined, 'USD'), sub: `${late.length} order${late.length === 1 ? '' : 's'}`, tone: late.length ? 'text-bad' : '' },
    { k: 'late', label: 'Deliveries late', v: String(lateDel.length), sub: lateDel.length ? 'need attention' : 'all on time', tone: lateDel.length ? 'text-bad' : '' },
    { k: 'open', label: `Due in ${soon} days`, v: String(dueSoon.length), sub: 'to deliver soon', tone: dueSoon.length ? 'text-warn' : '' },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {tiles.map((x) => (
        <button key={x.label} onClick={() => onPick(x.k)} className="surface lift p-4 text-left">
          <div className="text-xs text-muted">{x.label}</div>
          <div className={cls('text-xl font-semibold tabular-nums display mt-0.5', x.tone)}>{x.v}</div>
          <div className="text-xs text-muted">{x.sub}</div>
        </button>
      ))}
    </div>
  );
}
