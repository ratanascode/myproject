'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { fsSupported, getLink, onLinkChange, permission, type LiveLink } from '@/lib/liveLinkStore';
import { Btn } from './ui';
import { toast } from './Toast';
import { cls } from '@/lib/utils';

/** The sync itself (with the Excel reader) loads only when it is needed. */
const runSync = async (...a: Parameters<typeof import('@/lib/liveLink').runSync>) => (await import('@/lib/liveLink')).runSync(...a);

export const ago = (iso?: string) => {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - +new Date(iso)) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString();
};
export const say = (r: { added: number; removed: number; matched: number; newCustomers?: number; fromQuotes?: number }) => {
  const q = r.fromQuotes || 0, other = r.matched;
  return [r.added && `${r.added} added`, r.removed && `${r.removed} removed`, q && `${q} from converted quotation${q === 1 ? '' : 's'} matched (counted once)`, other > 0 && `${other} already in the CRM linked`, r.newCustomers && `${r.newCustomers} new customer${r.newCustomers === 1 ? '' : 's'}`].filter(Boolean).join(', ') || 'no changes';
};

export function useLiveLink() {
  const [link, setLink] = useState<LiveLink | null | undefined>(undefined);
  useEffect(() => { if (!fsSupported()) { setLink(null); return; } const load = () => getLink().then(setLink); load(); return onLinkChange(load); }, []);
  return link;
}

/** Runs on every page: looks at the linked file every few seconds and syncs after each save. */
export function LiveLinkWatcher() {
  const { can, rates } = useApp();
  const link = useLiveLink();
  const [needOk, setNeedOk] = useState(false);
  const active = !!link && !link.paused && can('import', 'create');
  useEffect(() => {
    if (!active) return;
    let busy = false, stop = false;
    const tick = async () => {
      if (busy || stop) return; busy = true;
      try {
        const l = await getLink();
        if (!l || l.paused) return;
        if ((await permission(l.handle)) !== 'granted') { setNeedOk(true); return; }
        setNeedOk(false);
        const r = await runSync(rates);
        if (r?.changed && r.link.last) toast(`Sales updated from ${r.link.name}: ${say(r.link.last)}`, 'ok', { life: 7000 });
      } catch { /* try again on the next look */ } finally { busy = false; }
    };
    tick();
    const t = setInterval(tick, 4000);
    const vis = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', vis);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [active, rates]);
  if (!link || !can('import', 'create')) return null;
  const bar = (children: React.ReactNode, tone: 'info' | 'warn' = 'info') => (
    <div className={cls('no-print surface !rounded-xl px-4 py-2.5 mb-4 flex flex-wrap items-center gap-2 text-sm', tone === 'warn' && 'ring-1 ring-warn/50')}>{children}</div>
  );
  if (link.paused) return null;
  if (needOk) return bar(<><span className="flex-1">Sales Excel link: allow the CRM to read <b>{link.name}</b> again (the browser asks once per visit).</span>
    <Btn variant="primary" onClick={async () => { if ((await permission(link.handle, true)) === 'granted') { setNeedOk(false); const r = await runSync(rates); if (r?.changed && r.link.last) toast(`Sales updated from ${r.link.name}: ${say(r.link.last)}`); } }}>Allow</Btn></>);
  if (link.pending) return bar(<><span className="flex-1"><b>{link.name}</b> changed a lot: <b>{link.pending.removed}</b> sales would be removed from the CRM ({link.pending.added} added). Nothing has changed yet.</span>
    <Link href="/import?tab=live"><Btn>Review</Btn></Link>
    <Btn variant="primary" onClick={async () => { const r = await runSync(rates, { force: true, always: true }); if (r?.link.last) toast(`Sales updated from ${r.link.name}: ${say(r.link.last)}`); }}>Sync anyway</Btn></>, 'warn');
  if (link.error) return bar(<><span className="flex-1 text-warn">Sales Excel link: {link.error}</span><Link href="/import?tab=live"><Btn>Fix it</Btn></Link></>, 'warn');
  if (link.saveError) return bar(<><span className="flex-1 text-warn">Sales Excel link: {link.saveError}</span><Link href="/import?tab=live"><Btn>See details</Btn></Link></>, 'warn');
  if (link.copies) return bar(<><span className="flex-1"><b>{link.copies.toLocaleString()}</b> sales look like copies of rows in <b>{link.name}</b>, from an upload made before the link. They are counted twice in your totals.</span>
    <Link href="/import?tab=live#copies"><Btn variant="primary">Review and remove</Btn></Link></>, 'warn');
  return null;
}

/** Small status for the Sales records page. */
export function LiveLinkChip() {
  const link = useLiveLink();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  if (link === undefined) return null;
  return (
    <Link href="/import?tab=live" title={link ? `Linked to ${link.name}` : 'Keep sales in step with your Excel file'}>
      <Btn>{link ? <><span className={cls('inline-block h-2 w-2 rounded-full mr-2', link.paused || link.error || link.saveError || link.pending || link.copies ? 'bg-warn' : 'bg-ok')} />{link.paused ? 'Excel link paused' : `Excel synced ${ago(link.lastSync)}`}</> : 'Link my Excel file'}</Btn>
    </Link>
  );
}

