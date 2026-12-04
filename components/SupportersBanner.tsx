'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { addDays, cls, today } from '@/lib/utils';
import type { Customer, Sale } from '@/lib/types';
import { Btn, Card, Modal, MultiSelect, Select } from './ui';
import { toast } from './Toast';

export interface SupportersConfig { mode: 'logo' | 'logo_name'; period: 'ytd' | '12m' | 'all'; count: number; exclude: string[]; title: string }
export const DEFAULT_SUPPORTERS: SupportersConfig = { mode: 'logo_name', period: 'ytd', count: 10, exclude: [], title: 'Our top supporters' };

/** Slowly scrolling strip of the best customers' logos (pauses on hover; still for people who prefer less motion). */
export function SupportersBanner({ customers, sales }: { customers: Customer[]; sales: Sale[] }) {
  const { settings, saveSettings, me, audit } = useApp();
  const cfg: SupportersConfig = { ...DEFAULT_SUPPORTERS, ...((settings as any).supporters || {}) };
  const [edit, setEdit] = useState(false);
  const top = useMemo(() => {
    const td = today();
    const from = cfg.period === 'ytd' ? `${td.slice(0, 4)}-01-01` : cfg.period === '12m' ? addDays(td, -365) : '';
    const sum = new Map<string, number>();
    sales.forEach((s) => { if (s.date >= from) sum.set(s.customer_id, (sum.get(s.customer_id) || 0) + s.amount); });
    const byId = new Map(customers.map((c) => [c.id, c]));
    return Array.from(sum).filter(([id]) => byId.has(id) && !cfg.exclude.includes(id)).sort((a, b) => b[1] - a[1]).slice(0, cfg.count).map(([id]) => byId.get(id)!);
  }, [customers, sales, cfg.period, cfg.count, cfg.exclude.join()]); // eslint-disable-line

  const item = (c: Customer, i: number, dup = false) => (
    <Link key={(dup ? 'd' : '') + c.id} href={`/customers/${c.id}`} tabIndex={dup ? -1 : undefined} aria-hidden={dup || undefined}
      className="group flex flex-col items-center gap-2 shrink-0 w-[132px] px-2" title={`#${i + 1} ${c.name}`}>
      <span className="h-16 w-28 rounded-xl bg-white border border-line/70 grid place-items-center overflow-hidden shadow-sm transition-transform group-hover:-translate-y-0.5">
        {c.logo ? <img src={c.logo} alt={dup ? '' : c.name} className="max-h-[80%] max-w-[85%] object-contain" />
          : <span className="text-lg font-semibold text-neutral-600 tracking-wide">{c.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>}
      </span>
      {cfg.mode === 'logo_name' && <span className="text-xs text-center leading-tight line-clamp-2 min-h-[2lh]">{c.name}</span>}
    </Link>
  );
  const withLogos = top.filter((c) => c.logo).length;
  const periodText = { ytd: `in ${today().slice(0, 4)}`, '12m': 'in the last 12 months', all: 'of all time' }[cfg.period];

  return (
    <Card title={<span className="flex items-baseline gap-2">{cfg.title}<span className="text-xs text-muted font-normal">top {top.length} by sales {periodText}</span></span>}
      actions={me?.role === 'admin' && <button className="text-xs underline text-muted hover:text-fg" onClick={() => setEdit(true)}>Options</button>} bodyClass="px-0 py-4">
      {top.length ? (
        <div className="marquee relative overflow-hidden" style={{ ['--dur' as any]: `${Math.max(20, top.length * 4)}s` }}>
          <div className="marquee-track flex w-max">
            {top.map((c, i) => item(c, i))}
            {top.map((c, i) => item(c, i, true))}
          </div>
        </div>
      ) : <p className="px-5 text-sm text-muted">No sales {periodText} yet.</p>}
      {withLogos < top.length && me?.role === 'admin' && (
        <p className="px-5 pt-3 text-[11px] text-muted">{top.length - withLogos} of these customers have no logo yet, so their initials show. Add logos in each customer’s details or on the Postcards page.</p>
      )}
      {edit && <SupportersOptions cfg={cfg} customers={customers} onClose={() => setEdit(false)}
        onSave={async (c) => { await saveSettings({ ...settings, supporters: c } as any); await audit('edit', 'settings', 'app', 'Supporters banner'); toast('Banner updated for everyone'); setEdit(false); }} />}
    </Card>
  );
}

function SupportersOptions({ cfg, customers, onClose, onSave }: { cfg: SupportersConfig; customers: Customer[]; onClose: () => void; onSave: (c: SupportersConfig) => void }) {
  const [c, setC] = useState(cfg);
  return (
    <Modal open onClose={onClose} title="Supporters banner" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" onClick={() => onSave(c)}>Save</Btn></>}>
      <div className="space-y-4 text-sm">
        <label className="block"><span className="text-xs text-muted">Title</span>
          <input className="mt-1 h-8 w-full rounded-lg border border-line bg-bg px-2.5 outline-none focus:border-fg" value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} /></label>
        <div><span className="text-xs text-muted">Show</span>
          <div className="mt-1 inline-flex rounded-lg border border-line overflow-hidden">
            {([['logo', 'Logo only'], ['logo_name', 'Logo + name']] as const).map(([v, l]) => (
              <button key={v} className={cls('h-8 px-3', c.mode === v ? 'bg-brand text-brandfg' : 'hover:bg-panel')} onClick={() => setC({ ...c, mode: v })}>{l}</button>
            ))}
          </div></div>
        <div className="flex flex-wrap gap-3">
          <label><span className="text-xs text-muted block">Ranked by sales</span>
            <Select value={c.period} onChange={(e) => setC({ ...c, period: e.target.value as any })}><option value="ytd">This year</option><option value="12m">Last 12 months</option><option value="all">All time</option></Select></label>
          <label><span className="text-xs text-muted block">How many</span>
            <Select value={c.count} onChange={(e) => setC({ ...c, count: +e.target.value })}>{[5, 8, 10, 12, 15, 20].map((n) => <option key={n} value={n}>{n}</option>)}</Select></label>
        </div>
        <div><span className="text-xs text-muted block mb-1">Leave out (e.g. internal accounts or customers who prefer not to be shown)</span>
          <MultiSelect label="Excluded" value={c.exclude} onChange={(v) => setC({ ...c, exclude: v })} options={customers.map((x) => ({ value: x.id, label: x.name }))} /></div>
        <p className="text-xs text-muted">Shown on the dashboard for your team only. Amounts are never shown on the banner.</p>
      </div>
    </Modal>
  );
}
