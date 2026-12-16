'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { toast } from '@/components/Toast';
import { Denied, Empty, PageHeader } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { cls } from '@/lib/utils';
import { StockLookup, type Hit } from '@/components/StockLookup';
import { PriceLists } from '@/components/PriceLists';
import { fmtPrice, priceFinder } from '@/lib/priceLists';
import type { PriceList, PriceListItem } from '@/lib/types';

/**
 * Stock & Price: live stock from the Acacia website with one country's prices.
 * Everyone but an Admin sees only their own country's prices; a branch login sees only this page.
 */
export default function StockPage() {
  const { me, can, t } = useApp();
  const admin = me?.role === 'admin';
  const branch = !!me?.visibility?.branch_only && !admin;
  // one country each (Settings → Team), else Cambodia; a branch login with none set sees no prices
  const mine = admin ? '' : me?.visibility?.price_list || (branch ? '' : 'kh');
  const { products, collections } = useData(branch ? [] : ['products', 'collections']);
  const [lists, setLists] = useState<PriceList[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [counts, setCounts] = useState<Record<string, { n: number; at?: string }>>({});
  const [listId, setListId] = useState('');
  const [items, setItems] = useState<PriceListItem[]>([]);
  const [tab, setTab] = useState('check');

  async function load() {
    try {
      const all = await db.list<PriceList>('price_lists');
      const vis = all.filter((l) => admin || l.id === mine).sort((a, b) => (a.id === 'kh' ? -1 : b.id === 'kh' ? 1 : a.name.localeCompare(b.name)));
      setLists(vis);
      const rows = await db.list<PriceListItem>('price_list_items');
      const c: Record<string, { n: number; at?: string }> = {};
      rows.forEach((r) => { c[r.price_list_id] = { n: (c[r.price_list_id]?.n || 0) + 1 }; });
      vis.forEach((l) => { if (c[l.id]) c[l.id].at = l.updated_at; });
      setCounts(c);
      setListId((cur) => {
        if (cur && vis.some((l) => l.id === cur)) return cur;
        let saved = ''; try { saved = localStorage.getItem('pref:price-list') || ''; } catch {}
        const active = vis.filter((l) => l.active !== false);
        if (!admin) return vis.some((l) => l.id === mine) ? mine : '';
        return (active.some((l) => l.id === saved) ? saved : '') || active[0]?.id || vis[0]?.id || '';
      });
      setItemsFrom(rows);
    } catch (e: any) {
      if (/price_lists|relation|schema cache/i.test(e?.message || '')) setMissing(true); else toast(e?.message || String(e), 'bad');
      setLists([]);
    }
  }
  // all rows are read once; the chosen country's are kept
  const [allItems, setItemsFrom] = useState<PriceListItem[]>([]);
  useEffect(() => { setItems(allItems.filter((r) => r.price_list_id === listId)); }, [allItems, listId]);
  useEffect(() => { if (me) load(); }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id: string) => { setListId(id); try { localStorage.setItem('pref:price-list', id); } catch {} };

  const list = lists?.find((l) => l.id === listId) || null;
  const find = useMemo(() => priceFinder(items), [items]);
  const priceOf = (h: Hit): string | null => {
    if (!list) return null;
    if (list.source === 'products') return !h.p.id.startsWith('web-') && h.p.price ? fmtPrice(list, h.p.price, h.p.unit) : null;
    const it = find({ collection: h.col?.name, design: h.p.name, code: h.p.sku });
    return it ? fmtPrice(list, it.price, it.unit || h.p.unit) : null;
  };
  const manage = admin;
  const canUpload = (l: PriceList) => admin || (l.id === mine && (can('stock', 'create') || can('products', 'edit')));

  if (!me) return null;
  if (!can('stock')) return <Denied />;
  if (missing) return (
    <div><PageHeader title={t('stock_price')} />
      <Empty icon="box" title="One database update is needed">In Supabase → SQL Editor, run supabase/migrations/019_stock_price.sql from your GitHub repository, then reload this page.</Empty></div>
  );
  if (!admin && lists && !list) return (
    <div><PageHeader title={t('stock_price')} />
      <Empty icon="lock" title="No price list yet">Your login is not linked to a country&apos;s price list. Ask the Admin to choose your country in Settings → Team.</Empty></div>
  );

  const showLists = manage || (lists || []).some(canUpload);
  if (tab === 'lists' && showLists) return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setTab('check')} className="btn-fx h-9 px-3 rounded-lg border border-line bg-bg text-sm">← Stock &amp; Price</button>
        <h1 className="text-xl md:text-2xl font-semibold tracking-tight">{admin ? 'Price lists' : 'Our price list'}</h1>
      </div>
      <PriceLists lists={lists || []} counts={counts} manage={manage} canUpload={canUpload} onChanged={load} />
    </div>
  );
  return (
    <StockLookup products={branch ? [] : products} collections={branch ? [] : collections} priceOf={priceOf} listName={list?.name} company={list?.company} contact={list?.contact}
      barStart={<h1 className="hidden md:block shrink-0 mr-1 text-lg lg:text-xl font-semibold tracking-tight">{t('stock_price')}</h1>}
      barEnd={list && <CountryMenu lists={admin ? (lists || []).filter((l) => l.active !== false || l.id === listId) : [list]} value={list} pick={pick}
        listsLabel={showLists ? (admin ? 'Price lists' : 'Our price list') : null} openLists={() => setTab('lists')} />}
      notice={list && list.source !== 'products' && !counts[list.id]?.n
        ? <>No {list.name} prices yet. {canUpload(list) ? <button className="underline" onClick={() => setTab('lists')}>Upload the price list</button> : 'Ask the Admin to upload them.'}</>
        : null} />
  );
}

/** Flags for the countries the CRM starts with (phones show the flag instead of the name, to leave room for the search). */
const FLAGS: Record<string, string> = { kh: '🇰🇭', my: '🇲🇾', th: '🇹🇭', vn: '🇻🇳', lk: '🇱🇰', hk: '🇭🇰' };

/** The country button in the search bar: shows the currency and country; opens the country list and the price lists. */
function CountryMenu({ lists, value, pick, listsLabel, openLists }: { lists: PriceList[]; value: PriceList; pick: (id: string) => void; listsLabel: string | null; openLists: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('touchstart', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const menu = lists.length > 1 || !!listsLabel;
  const face = (
    <>
      <span className="rounded-md bg-soft text-brand px-1.5 py-0.5 text-xs md:text-sm font-semibold">{value.symbol || value.currency}</span>
      {FLAGS[value.id] && <span className="md:hidden text-base leading-none" aria-hidden="true">{FLAGS[value.id]}</span>}
      <span className={cls('max-w-[4.5rem] md:max-w-[10rem] truncate', FLAGS[value.id] && 'hidden md:inline')}>{value.name}</span>
    </>
  );
  if (!menu) return <span className="h-11 md:h-12 shrink-0 flex items-center gap-1.5 rounded-xl border border-line bg-bg px-2.5 md:px-3 text-sm md:text-base font-medium">{face}</span>;
  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Prices for ${value.name}. Change country`}
        className="h-11 md:h-12 flex items-center gap-1 md:gap-1.5 rounded-xl border border-line bg-bg px-2 md:px-3 text-sm md:text-base font-medium hover:bg-panel">
        {face}<Icon name="keyboard_arrow_down" size={18} className={cls('text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1.5 z-30 w-60 rounded-xl border border-line bg-bg p-1 shadow-xl">
          {lists.length > 1 && <div className="px-3 pt-1.5 pb-1 text-[11px] uppercase tracking-wide text-muted">Prices for</div>}
          {lists.length > 1 && lists.map((l) => (
            <button key={l.id} type="button" role="menuitemradio" aria-checked={l.id === value.id} onClick={() => { pick(l.id); setOpen(false); }}
              className={cls('w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-left hover:bg-panel', l.id === value.id && 'bg-soft text-brand font-semibold')}>
              <span className="w-9 shrink-0 text-xs font-semibold">{l.symbol || l.currency}</span><span className="flex-1 truncate">{l.name}</span><span className="text-xs text-muted">{l.currency}</span>
            </button>
          ))}
          {listsLabel && <>
            {lists.length > 1 && <div className="my-1 border-t border-line/70" />}
            <button type="button" role="menuitem" onClick={() => { setOpen(false); openLists(); }} className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-left hover:bg-panel">
              <Icon name="upload_file" size={18} className="text-muted" />{listsLabel}
            </button>
          </>}
        </div>
      )}
    </div>
  );
}
