'use client';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { tr, ui } from '@/lib/i18n';
import { money } from '@/lib/format';
import { PHONE_RE, totals, type OrderInput } from '@/lib/order';
import { shop } from '@/shop.config';
import { Sheet } from './Sheet';
import { ProductImage } from './ProductImage';
import { QtyStepper } from './QtyStepper';

type Step = 'cart' | 'details' | 'done';
type Form = { name: string; phone: string; telegram: string; method: 'pickup' | 'delivery'; area: string; address: string; payment: 'cod' | 'transfer'; note: string };
const FORM_KEY = 'tgshop.customer';

export function Cart({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang, cur, cart, setQty, clear } = useStore();
  const [step, setStep] = useState<Step>('cart');
  const [form, setForm] = useState<Form>({ name: '', phone: '', telegram: '', method: 'delivery', area: shop.deliveryAreas[0]?.id ?? '', address: '', payment: 'cod', note: '' });
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locState, setLocState] = useState<'' | 'busy' | 'ok' | 'fail'>('');
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [done, setDone] = useState<{ orderNo: string; total: number; demo?: boolean } | null>(null);

  // Remember returning customers' details (on this device only)
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(FORM_KEY) || 'null'); if (s) setForm((f) => ({ ...f, ...s, note: '' })); } catch {}
  }, []);
  useEffect(() => { if (open && step === 'done' && !done) setStep('cart'); }, [open, step, done]);

  const t = useMemo(() => totals(cart, form.method, form.area), [cart, form.method, form.area]);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };

  const close = () => {
    onClose();
    if (step === 'done') { setStep('cart'); setDone(null); }
  };

  const shareLocation = () => {
    if (!navigator.geolocation) return setLocState('fail');
    setLocState('busy');
    navigator.geolocation.getCurrentPosition(
      (p) => { setLoc({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }); setLocState('ok'); },
      () => setLocState('fail'),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const submit = async () => {
    const e: typeof errors = {};
    if (!form.name.trim()) e.name = tr(ui.required, lang);
    if (!PHONE_RE.test(form.phone.trim())) e.phone = tr(ui.badPhone, lang);
    if (form.method === 'delivery' && !form.address.trim()) e.address = tr(ui.required, lang);
    setErrors(e);
    if (Object.keys(e).length) {
      document.getElementById(`f-${Object.keys(e)[0]}`)?.focus();
      return;
    }
    const order: OrderInput = {
      name: form.name.trim(), phone: form.phone.trim(), telegram: form.telegram.trim() || undefined,
      method: form.method, area: form.method === 'delivery' ? form.area : undefined,
      address: form.method === 'delivery' ? form.address.trim() : undefined,
      location: form.method === 'delivery' && loc ? loc : undefined,
      payment: form.payment, note: form.note.trim() || undefined, lang,
      items: t.lines.map((l) => ({ id: l.id, qty: l.qty })),
    };
    setSending(true); setSendError('');
    try {
      const res = await fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'failed');
      const { note, ...keep } = form;
      localStorage.setItem(FORM_KEY, JSON.stringify(keep));
      setDone(data); setStep('done'); clear(); setLoc(null); setLocState(''); set('note', '');
    } catch (err: any) {
      setSendError(err?.message && err.message !== 'failed' ? `${tr(ui.errorSend, lang)} (${err.message})` : tr(ui.errorSend, lang));
    } finally { setSending(false); }
  };

  const tgLink = `https://t.me/${shop.telegramUsername}`;
  const title = step === 'cart' ? tr(ui.cart, lang) : step === 'details' ? tr(ui.yourDetails, lang) : '';

  let footer: React.ReactNode = null;
  if (step === 'cart' && t.lines.length) {
    footer = (
      <button className="btn-primary w-full py-3 text-base" onClick={() => setStep('details')}>
        {tr(ui.checkout, lang)} · {money(t.subtotal, cur)}
      </button>
    );
  } else if (step === 'details') {
    footer = (
      <div className="space-y-2.5">
        {sendError && <p role="alert" className="text-sm font-medium text-red-600">{sendError}</p>}
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => setStep('cart')}>{tr(ui.back, lang)}</button>
          <button className="btn-primary flex-1 py-3 text-base" onClick={submit} disabled={sending || !t.lines.length}>
            {sending ? tr(ui.sending, lang) : <>{tr(ui.placeOrder, lang)} · {money(t.total, cur)}</>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <Sheet open={open} onClose={close} label={tr(ui.cart, lang)} title={
      step === 'details' ? (
        <span className="flex items-center gap-2">
          <button onClick={() => setStep('cart')} className="-ml-2 grid h-8 w-8 place-items-center rounded-full hover:bg-stone-100" aria-label={tr(ui.back, lang)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
          </button>{title}
        </span>
      ) : title
    } footer={footer}>
      {step === 'cart' && (
        t.lines.length === 0 ? (
          <div className="px-6 py-14 text-center text-stone-500">
            <div className="mb-3 text-5xl">🛒</div>{tr(ui.emptyCart, lang)}
          </div>
        ) : (
          <div>
            <ul className="divide-y divide-stone-100">
              {t.lines.map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl"><ProductImage p={l.product} className="[&>span]:text-3xl" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{tr(l.product.name, lang)}</div>
                    <div className="text-xs text-stone-500">{money(l.product.price, cur)} / {tr(l.product.unit, lang)}</div>
                    <div className="mt-0.5 text-sm font-semibold">{money(l.product.price * l.qty, cur)}</div>
                  </div>
                  <QtyStepper size="sm" qty={l.qty} onChange={(q) => setQty(l.id, q)} label={tr(l.product.name, lang)} />
                </li>
              ))}
            </ul>
            {shop.freeDeliveryFrom > 0 && (
              <p className="mx-5 mb-4 rounded-xl bg-brand-soft/60 px-3.5 py-2.5 text-sm text-brand-dark">
                🚚 {tr(ui.freeFrom, lang)} {money(shop.freeDeliveryFrom, cur)}
              </p>
            )}
          </div>
        )
      )}

      {step === 'details' && (
        <div className="space-y-5 px-5 py-4">
          <Field id="name" label={tr(ui.name, lang)} error={errors.name}>
            <input id="f-name" className="input" autoComplete="name" value={form.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!errors.name} maxLength={80} />
          </Field>
          <Field id="phone" label={tr(ui.phone, lang)} error={errors.phone}>
            <input id="f-phone" className="input" type="tel" inputMode="tel" autoComplete="tel" placeholder="012 345 678" value={form.phone} onChange={(e) => set('phone', e.target.value)} aria-invalid={!!errors.phone} maxLength={20} />
          </Field>
          <Field id="telegram" label={tr(ui.telegram, lang)}>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400">@</span>
              <input id="f-telegram" className="input pl-8" autoCapitalize="none" value={form.telegram} onChange={(e) => set('telegram', e.target.value.replace(/^@/, ''))} maxLength={40} />
            </div>
          </Field>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{tr(ui.howToGet, lang)}</legend>
            <div className="grid grid-cols-2 gap-2">
              <Choice checked={form.method === 'delivery'} onClick={() => set('method', 'delivery')} icon="🚚" label={tr(ui.deliver, lang)} />
              <Choice checked={form.method === 'pickup'} onClick={() => set('method', 'pickup')} icon="🏪" label={tr(ui.pickup, lang)} />
            </div>
          </fieldset>

          {form.method === 'delivery' && (
            <div className="space-y-4 rounded-2xl bg-stone-50 p-4">
              <Field id="area" label={tr(ui.area, lang)}>
                <select id="f-area" className="input" value={form.area} onChange={(e) => set('area', e.target.value)}>
                  {shop.deliveryAreas.map((a) => (
                    <option key={a.id} value={a.id}>{tr(a.name, lang)} — {money(a.fee, cur)}</option>
                  ))}
                </select>
              </Field>
              <Field id="address" label={tr(ui.address, lang)} error={errors.address}>
                <textarea id="f-address" className="input min-h-[76px]" placeholder={tr(ui.addressHint, lang)} value={form.address} onChange={(e) => set('address', e.target.value)} aria-invalid={!!errors.address} maxLength={300} />
              </Field>
              <button type="button" onClick={shareLocation} disabled={locState === 'busy'}
                className={`btn w-full border ${locState === 'ok' ? 'border-brand bg-brand-soft/50 text-brand-dark' : 'border-stone-300 bg-white hover:bg-stone-100'}`}>
                📍 {locState === 'ok' ? tr(ui.locationAdded, lang) : locState === 'busy' ? '…' : tr(ui.useLocation, lang)}
              </button>
              {locState === 'fail' && <p className="text-sm text-red-600">{tr(ui.locationFailed, lang)}</p>}
            </div>
          )}

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{tr(ui.payment, lang)}</legend>
            <div className="grid grid-cols-2 gap-2">
              <Choice checked={form.payment === 'cod'} onClick={() => set('payment', 'cod')} icon="💵" label={tr(ui.cod, lang)} />
              <Choice checked={form.payment === 'transfer'} onClick={() => set('payment', 'transfer')} icon="🏦" label={tr(ui.transfer, lang)} />
            </div>
            {form.payment === 'transfer' && <p className="mt-2 text-sm text-stone-600">{tr(shop.bankInfo, lang)}</p>}
          </fieldset>

          <Field id="note" label={tr(ui.note, lang)}>
            <textarea id="f-note" className="input min-h-[64px]" value={form.note} onChange={(e) => set('note', e.target.value)} maxLength={500} />
          </Field>

          <dl className="space-y-1.5 rounded-2xl border border-stone-200 p-4 text-sm">
            <Row k={`${tr(ui.subtotal, lang)} (${t.lines.reduce((s, l) => s + l.qty, 0)} ${tr(ui.items, lang)})`} v={money(t.subtotal, cur)} />
            {form.method === 'delivery' && <Row k={tr(ui.delivery, lang)} v={t.delivery === 0 ? tr(ui.free, lang) : money(t.delivery, cur)} />}
            <div className="border-t border-stone-200 pt-1.5"><Row k={tr(ui.total, lang)} v={money(t.total, cur)} bold /></div>
            {cur === 'USD' && <div className="text-right text-xs text-stone-500">≈ {money(t.total, 'KHR')}</div>}
          </dl>
        </div>
      )}

      {step === 'done' && done && (
        <div className="px-6 pb-8 pt-6 text-center">
          <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-brand-soft text-3xl">✓</div>
          <h2 className="text-xl font-bold">{tr(ui.thanks, lang)}</h2>
          <p className="mt-1 text-stone-500">{tr(ui.orderNo, lang)}</p>
          <p className="mt-0.5 font-mono text-2xl font-bold tracking-wide">#{done.orderNo}</p>
          <p className="mt-1 font-semibold">{money(done.total, cur)}</p>
          <p className="mx-auto mt-4 max-w-xs text-stone-600">{tr(ui.weWillConfirm, lang)}</p>
          {done.demo && <p className="mx-auto mt-4 max-w-sm rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">{tr(ui.demoNote, lang)}</p>}
          <div className="mt-6 flex flex-col gap-2">
            <a href={tgLink} target="_blank" rel="noopener noreferrer" className="btn w-full bg-tg py-3 text-white hover:brightness-95">
              <TgIcon /> {tr(ui.chatWithUs, lang)}
            </a>
            <button className="btn-ghost w-full" onClick={close}>{tr(ui.continueShopping, lang)}</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={`f-${id}`} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children}
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}

function Choice({ checked, onClick, icon, label }: { checked: boolean; onClick: () => void; icon: string; label: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onClick}
      className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-medium transition ${checked ? 'border-brand bg-brand-soft/50 text-brand-dark ring-1 ring-brand' : 'border-stone-300 bg-white hover:bg-stone-50'}`}>
      <span className="text-xl">{icon}</span><span className="leading-tight">{label}</span>
    </button>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${bold ? 'text-base font-bold' : 'text-stone-600'}`}>
      <dt>{k}</dt><dd className="tabular-nums">{v}</dd>
    </div>
  );
}

export function TgIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M21.9 4.6 18.8 19.3c-.2 1-.8 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.3.3-.5.5-1 .5l.3-4.7 8.6-7.8c.4-.3-.1-.5-.6-.2L6.9 13.3 2.4 11.9c-1-.3-1-1 .2-1.5L20.5 3.5c.8-.3 1.6.2 1.4 1.1z" />
    </svg>
  );
}
