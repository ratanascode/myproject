'use client';
import { useMemo, useState } from 'react';
import { categories, products, type Product } from '@/data/products';
import { shop } from '@/shop.config';
import { useStore } from '@/lib/store';
import { tr, ui } from '@/lib/i18n';
import { money } from '@/lib/format';
import { ProductImage } from '@/components/ProductImage';
import { ProductSheet } from '@/components/ProductSheet';
import { QtyStepper } from '@/components/QtyStepper';
import { Cart, TgIcon } from '@/components/Cart';
import { totals } from '@/lib/order';

export default function ShopPage() {
  const { lang, setLang, cur, setCur, cart, count, qtyOf, setQty, add } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [view, setView] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return products.filter((p) => (cat === 'all' || p.category === cat) &&
      (!s || [p.name.en, p.name.km, p.unit.en, p.description?.en ?? ''].some((x) => x.toLowerCase().includes(s))));
  }, [q, cat]);
  const subtotal = totals(cart, 'pickup').subtotal;

  return (
    <div className="min-h-dvh pb-28">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-lg font-bold text-white">
            {shop.name.en.trim().charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold leading-tight">{tr(shop.name, lang)}</h1>
            <p className="truncate text-xs text-stone-500">{tr(shop.tagline, lang)}</p>
          </div>
          <Toggle value={lang} options={[['en', 'EN'], ['km', 'ខ្មែរ']]} onChange={(v) => setLang(v as 'en' | 'km')} label="Language" />
          <Toggle value={cur} options={[['USD', '$'], ['KHR', '៛']]} onChange={(v) => setCur(v as 'USD' | 'KHR')} label="Currency" />
          <button onClick={() => setCartOpen(true)} className="relative hidden h-10 items-center gap-2 rounded-xl bg-stone-900 px-3.5 font-semibold text-white sm:inline-flex">
            🛒 {tr(ui.cart, lang)}
            {count > 0 && <span className="rounded-full bg-white px-1.5 text-xs font-bold text-stone-900">{count}</span>}
          </button>
        </div>
        <div className="mx-auto max-w-6xl space-y-2.5 px-4 pb-3">
          <div className="relative">
            <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" className="input pl-10" placeholder={tr(ui.search, lang)} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr(ui.search, lang)} />
          </div>
          <nav className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" aria-label="Categories">
            {[{ id: 'all', name: ui.all }, ...categories].map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id}
                className={`chip ${cat === c.id ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'}`}>
                {tr(c.name, lang)}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-4">
        {list.length === 0 ? (
          <p className="py-16 text-center text-stone-500">{tr(ui.noResults, lang)}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((p) => {
              const n = qtyOf(p.id);
              const out = p.inStock === false;
              return (
                <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
                  <button onClick={() => setView(p)} className="relative aspect-square w-full text-left" aria-label={tr(p.name, lang)}>
                    <ProductImage p={p} className={out ? 'opacity-50 grayscale' : ''} />
                    {out && <span className="absolute left-2 top-2 rounded-full bg-stone-900/80 px-2 py-0.5 text-xs font-semibold text-white">{tr(ui.outOfStock, lang)}</span>}
                    {n > 0 && <span className="absolute right-2 top-2 grid h-7 min-w-7 place-items-center rounded-full bg-brand px-1.5 text-sm font-bold text-white">{n}</span>}
                  </button>
                  <div className="flex flex-1 flex-col p-3">
                    <button onClick={() => setView(p)} className="text-left">
                      <h2 className="line-clamp-2 text-[15px] font-semibold leading-snug">{tr(p.name, lang)}</h2>
                      <p className="mt-0.5 text-xs text-stone-500">{tr(p.unit, lang)}</p>
                    </button>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
                      <span className="font-bold">{money(p.price, cur)}</span>
                      {out ? null : n > 0 ? (
                        <QtyStepper size="sm" qty={n} onChange={(v) => setQty(p.id, v)} label={tr(p.name, lang)} />
                      ) : (
                        <button onClick={() => add(p.id)} className="rounded-full bg-brand px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark active:scale-95">
                          + {tr(ui.add, lang)}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <footer className="mt-10 flex flex-col items-center gap-3 border-t border-stone-200 pt-6 text-center text-sm text-stone-500">
          <a href={`https://t.me/${shop.telegramUsername}`} target="_blank" rel="noopener noreferrer" className="btn bg-tg text-white hover:brightness-95">
            <TgIcon /> {tr(ui.chatWithUs, lang)}
          </a>
          <a href={`tel:${shop.phone.replace(/\s/g, '')}`} className="hover:underline">📞 {shop.phone}</a>
        </footer>
      </main>

      {count > 0 && !cartOpen && !view && (
        <div className="anim-up fixed inset-x-0 bottom-0 z-20 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden">
          <button onClick={() => setCartOpen(true)} className="flex w-full items-center gap-3 rounded-2xl bg-stone-900 px-4 py-3.5 text-white shadow-xl">
            <span className="grid h-7 min-w-7 place-items-center rounded-full bg-white px-1.5 text-sm font-bold text-stone-900">{count}</span>
            <span className="flex-1 text-left font-semibold">{tr(ui.viewCart, lang)}</span>
            <span className="font-bold">{money(subtotal, cur)}</span>
          </button>
        </div>
      )}

      <ProductSheet p={view} onClose={() => setView(null)} />
      <Cart open={cartOpen} onClose={() => setCartOpen(false)} />
    </div>
  );
}

function Toggle({ value, options, onChange, label }: { value: string; options: [string, string][]; onChange: (v: string) => void; label: string }) {
  return (
    <div className="flex shrink-0 rounded-lg bg-stone-100 p-0.5" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`rounded-md px-2 py-1 text-xs font-semibold transition ${value === v ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'}`}>{l}</button>
      ))}
    </div>
  );
}
