'use client';
import { useEffect, useMemo, useState } from 'react';
import { db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { useData } from '@/lib/useData';
import { toast } from '@/components/Toast';
import { Badge, Denied, Empty, PageHeader, Select, Tabs } from '@/components/ui';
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
  return (
    <div>
      <PageHeader title={t('stock_price')}
        subtitle={list ? `Live stock from the Acacia website, with ${list.name} prices (${list.currency})` : 'Live stock from the Acacia website'}
        actions={!admin ? (list && <Badge>{list.name} · {list.symbol || list.currency}</Badge>) : lists && lists.length > 0 && (
          <label className="flex items-center gap-2 text-sm"><span className="text-muted">Prices for</span>
            <Select value={listId} onChange={(e) => pick(e.target.value)} aria-label="Country prices">
              {lists.filter((l) => l.active !== false || l.id === listId).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.currency})</option>)}
            </Select></label>
        )} />
      {showLists && <Tabs value={tab} onChange={setTab} tabs={[{ id: 'check', label: 'Check stock' }, { id: 'lists', label: admin ? 'Price lists' : 'Our price list' }]} />}
      <div className={showLists ? 'mt-3' : ''}>
        {tab === 'check' || !showLists
          ? <>
              {list && list.source !== 'products' && !counts[list.id]?.n && <p className="mb-3 text-sm text-muted">No {list.name} prices yet. {canUpload(list) ? <button className="underline" onClick={() => setTab('lists')}>Upload the price list</button> : 'Ask the Admin to upload them.'}</p>}
              <StockLookup products={branch ? [] : products} collections={branch ? [] : collections} priceOf={priceOf} listName={list?.name} company={list?.company} contact={list?.contact} />
            </>
          : <PriceLists lists={lists || []} counts={counts} manage={manage} canUpload={canUpload} onChanged={load} />}
      </div>
    </div>
  );
}
