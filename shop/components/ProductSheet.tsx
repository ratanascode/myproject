'use client';
import { useEffect, useState } from 'react';
import type { Product } from '@/data/products';
import { useStore } from '@/lib/store';
import { tr, ui } from '@/lib/i18n';
import { money } from '@/lib/format';
import { Sheet } from './Sheet';
import { ProductImage } from './ProductImage';
import { QtyStepper } from './QtyStepper';

export function ProductSheet({ p, onClose }: { p: Product | null; onClose: () => void }) {
  const { lang, cur, qtyOf, setQty } = useStore();
  const [qty, setLocal] = useState(1);
  useEffect(() => { if (p) setLocal(qtyOf(p.id) || 1); }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return null;
  const out = p.inStock === false;
  const inCart = qtyOf(p.id) > 0;
  return (
    <Sheet open label={tr(p.name, lang)} onClose={onClose} title={tr(p.name, lang)}
      footer={
        <div className="flex items-center gap-3">
          <QtyStepper qty={qty} onChange={(q) => setLocal(Math.max(1, Math.min(999, q)))} label={tr(p.name, lang)} />
          <button className="btn-primary flex-1" disabled={out} onClick={() => { setQty(p.id, qty); onClose(); }}>
            {out ? tr(ui.outOfStock, lang) : <>{inCart ? '✓ ' : ''}{tr(ui.addToCart, lang)} · {money(p.price * qty, cur)}</>}
          </button>
        </div>
      }>
      <div className="aspect-[4/3] w-full"><ProductImage p={p} big /></div>
      <div className="space-y-2 px-5 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="text-2xl font-bold">{money(p.price, cur)}</div>
          <div className="text-sm text-stone-500">/ {tr(p.unit, lang)}</div>
        </div>
        {p.description && <p className="text-stone-600">{tr(p.description, lang)}</p>}
        {out && <p className="font-medium text-red-600">{tr(ui.outOfStock, lang)}</p>}
      </div>
    </Sheet>
  );
}
