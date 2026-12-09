'use client';
import { useEffect, useState } from 'react';
import { Btn } from './ui';

/** Short, useful tips shown while logging in. They change on their own (every 4.5 s), not with the loading. */
export const LOGIN_TIPS: { title: string; text: string }[] = [
  { title: 'Find anything fast', text: 'Press Ctrl K (⌘ K on a Mac) to jump to any customer, quotation or page.' },
  { title: 'Quick quotations', text: 'Quotations → Quick quote: pick a customer, tap fabrics and a discount, and the A4 quotation is made for you.' },
  { title: 'Your Excel, always up to date', text: 'Link your sales Excel once on Sales records. While the CRM is open, it updates itself whenever you save the file.' },
  { title: 'Totals that don’t match?', text: 'Under the Dashboard numbers, “See where it comes from” shows every sale that isn’t from your Excel file.' },
  { title: 'Make it yours', text: 'Customize puts the things you use most at the top of Home and the menu.' },
  { title: 'Duplicate customers', text: 'Customers → Review duplicates merges them, with all their sales, quotations and samples.' },
  { title: 'Samples come back', text: 'Give a sample book from a customer’s page and the CRM reminds you when it should be returned.' },
  { title: 'Dollars or riel', text: 'Switch between $ USD and ៛ KHR in the Dashboard filter bar.' },
  { title: 'Say thank you', text: 'Customer Postcards make a thank-you card with each customer’s year in numbers, ready to print or send.' },
];

export type LoginStep = { label: string; state: 'todo' | 'doing' | 'done' };

/**
 * Full-screen view shown the moment "Log in" is pressed: a spinner, the steps as they finish,
 * and a rotating tip. On a problem (or after 10 s) it shows what went wrong with Try again / Back.
 */
export function LoginLoading({ steps, error, slow, company, logo, onRetry, onBack }: {
  steps: LoginStep[]; error?: string | null; slow?: boolean; company?: string; logo?: string;
  onRetry: () => void; onBack: () => void;
}) {
  const [tip, setTip] = useState(() => Math.floor(Math.random() * LOGIN_TIPS.length));
  useEffect(() => {
    if (error) return;
    const t = setInterval(() => setTip((i) => (i + 1) % LOGIN_TIPS.length), 4500);
    return () => clearInterval(t);
  }, [error]);
  const done = steps.filter((s) => s.state === 'done').length;

  return (
    <div className="fixed inset-0 z-[100] bg-canvas lavender-ground grid place-items-center p-6 page-enter" role="dialog" aria-modal="true" aria-label={error ? 'Could not log in' : 'Logging in'}>
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-3 mb-8">
          {logo && <img src={logo} alt="" className="h-10 max-w-[80px] object-contain rounded-lg bg-white p-1.5" />}
          {company && <div className="text-lg font-semibold tracking-tight display">{company}</div>}
        </div>

        {error ? (
          <div className="surface p-6 text-center" role="alert">
            <div className="mx-auto mb-4 h-12 w-12 rounded-full bg-bad/10 text-bad grid place-items-center text-xl" aria-hidden="true">!</div>
            <h1 className="text-base font-semibold">Couldn’t finish logging in</h1>
            <p className="text-sm text-muted mt-1.5 leading-relaxed">{error}</p>
            <div className="mt-5 flex justify-center gap-2">
              <Btn onClick={onBack}>Back to login</Btn>
              <Btn variant="primary" onClick={onRetry} autoFocus>Try again</Btn>
            </div>
          </div>
        ) : (
          <div className="surface p-6" role="status" aria-live="polite">
            <div className="flex items-center gap-4">
              <span className="login-spinner shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-sm font-semibold">{steps.find((s) => s.state === 'doing')?.label || 'Opening your workspace…'}</div>
                <div className="text-xs text-muted mt-0.5">{slow ? 'Still working: a slow connection can take a few more seconds.' : `Step ${Math.min(done + 1, steps.length)} of ${steps.length}`}</div>
              </div>
            </div>
            {/* progress: one segment per step */}
            <div className="mt-4 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0,1fr))` }} aria-hidden="true">
              {steps.map((s, i) => <span key={i} className="h-1 rounded-full bg-line overflow-hidden"><span className={`block h-full rounded-full bg-brand origin-left transition-transform duration-300 ${s.state === 'done' ? 'scale-x-100' : s.state === 'doing' ? 'login-seg' : 'scale-x-0'}`} /></span>)}
            </div>
            <ul className="mt-4 space-y-1.5 text-xs">
              {steps.map((s) => (
                <li key={s.label} className={`flex items-center gap-2 ${s.state === 'todo' ? 'text-muted/70' : s.state === 'doing' ? 'text-fg' : 'text-muted'}`}>
                  <span className={`h-4 w-4 grid place-items-center rounded-full text-[10px] ${s.state === 'done' ? 'bg-ok/15 text-ok' : s.state === 'doing' ? 'bg-brand/15 text-brand' : 'bg-panel'}`} aria-hidden="true">{s.state === 'done' ? '✓' : s.state === 'doing' ? '•' : ''}</span>
                  {s.label.replace('…', '')}<span className="sr-only">{s.state === 'done' ? ' (done)' : s.state === 'doing' ? ' (in progress)' : ''}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!error && (
          <div className="mt-6 text-center min-h-[84px]" aria-live="off">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-brand">Tip</div>
            <div key={tip} className="tip-in mt-1.5">
              <div className="text-sm font-medium">{LOGIN_TIPS[tip].title}</div>
              <p className="text-sm text-muted mt-0.5 leading-relaxed">{LOGIN_TIPS[tip].text}</p>
            </div>
            <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
              {LOGIN_TIPS.map((_, i) => <span key={i} className={`h-1.5 w-1.5 rounded-full transition-transform duration-300 ${i === tip ? 'bg-brand scale-125' : 'bg-line'}`} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
