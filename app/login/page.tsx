'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { LoginLoading, type LoginStep } from '@/components/LoginLoading';
import { useApp } from '@/lib/store';
import { DEMO, cache, db, supabase } from '@/lib/db';
import { verifyTotp } from '@/lib/totp';
import { Btn, Input, Field } from '@/components/ui';
import { Toggles } from '@/components/Toggles';
import { loginSlides, smallOf } from '@/lib/slides';
import { Slider } from '@/components/Slider';
import { Copyright } from '@/components/Copyright';
import type { Profile } from '@/lib/types';

/** How long login + the essential data may take before we say so and offer Try again. */
const LIMIT_MS = 10_000;
/** Data the first screens use. Loaded alongside login, but not waited for: one slow table can't hold up the login. */
const WARM_TABLES = ['sales', 'customers', 'quotations', 'orders', 'profiles', 'products', 'targets', 'tasks', 'activities', 'documents', 'comments'];
const STEPS = ['Signing in…', 'Loading your profile…', 'Opening your workspace…'];
/** A problem with what was typed (wrong password, bad code): back to the form with the message, not the retry screen. */
class FormError extends Error {}
const looksLikeFormError = (m: string) => /invalid|credential|password|not active|disabled|code|not confirmed|email/i.test(m);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Login() {
  const { ready, me, t, settings, primeSession } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState(DEMO ? 'admin@demo.com' : '');
  const [password, setPassword] = useState(DEMO ? 'demo1234' : '');
  const [step, setStep] = useState<'pw' | 'mfa'>('pw');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<Profile | null>(null);
  const [factorId, setFactorId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // the full-screen loading view: 'loading' from the moment Log in is pressed, 'error' after a failure or 10 s
  const [phase, setPhase] = useState<'form' | 'loading' | 'error'>('form');
  const [stepAt, setStepAt] = useState(0);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const attempt = useRef(0);          // each try has a number; answers from an older try are ignored
  const signedIn = useRef(false);
  const lastMode = useRef<'pw' | 'mfa'>('pw');
  const steps: LoginStep[] = STEPS.map((label, i) => ({ label, state: i < stepAt ? 'done' : i === stepAt ? 'doing' : 'todo' }));

  useEffect(() => { if (ready && me) router.replace('/'); }, [ready, me, router]);

  /** Start a login try. The loading view shows at once (no waiting for the network); the work runs after. */
  function begin(mode: 'pw' | 'mfa') {
    lastMode.current = mode;
    setErr(''); setLoadErr(null); setSlow(false); setStepAt(0); setBusy(true); setPhase('loading');
    const id = ++attempt.current;
    const alive = () => attempt.current === id;
    const slowTimer = setTimeout(() => { if (alive()) setSlow(true); }, 5000);
    const limit = setTimeout(() => {
      if (!alive()) return;
      attempt.current++;          // a late answer from this try is ignored
      setBusy(false); setPhase('error');
      setLoadErr('This is taking longer than 10 seconds. Check your internet connection, then try again.');
    }, LIMIT_MS);
    run(mode, alive).finally(() => { clearTimeout(slowTimer); clearTimeout(limit); });
  }

  /** Who is logging in: password, then the profile. Returns null when a two-step code is needed next. */
  async function authenticate(alive: () => boolean): Promise<Profile | null> {
    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw (looksLikeFormError(error.message) ? new FormError(error.message) : error);
      signedIn.current = true;
      if (alive()) setStepAt(1);
      const p = await db.get<Profile>('profiles', data.user.id);
      if (!p || p.active === false) throw new FormError('Account is not active. Ask the Admin.');
      const aal = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal.data?.nextLevel === 'aal2' && aal.data.currentLevel !== 'aal2') {
        const f = await supabase.auth.mfa.listFactors();
        setFactorId(f.data?.totp?.[0]?.id || ''); setPending(p); return null;
      }
      return p;
    }
    const users = await db.list<Profile>('profiles');
    const p = users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim() && u.password === password);
    if (!p) throw new FormError('Wrong email or password.');
    if (p.active === false) throw new FormError('Account is disabled.');
    if (alive()) setStepAt(1);
    if (p.mfa_secret) { setPending(p); return null; }
    return p;
  }

  async function run(mode: 'pw' | 'mfa', alive: () => boolean) {
    try {
      let p: Profile | null;
      if (mode === 'pw') {
        p = await authenticate(alive);
        if (!alive()) return;
        if (!p) { setStep('mfa'); setBusy(false); setPhase('form'); return; }   // ask for the code
      } else {
        if (supabase) { const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code }); if (error) throw new FormError(error.message); }
        else if (!(await verifyTotp(pending!.mfa_secret!, code))) throw new FormError('Invalid code. Try again.');
        p = pending!;
        if (alive()) setStepAt(1);
      }
      if (!alive()) return;
      setStepAt(2);
      // Everything at once: the essentials (company settings, exchange rates) are waited for; the first
      // screens' data warms the cache alongside (allSettled: a slow or failing table doesn't block the login).
      cache.clear();
      const warm = Promise.allSettled(WARM_TABLES.map((tb) => db.all(tb)));
      const [settingsRows, rates] = await Promise.all([db.list<any>('settings', { id: 'app' }), db.list<any>('exchange_rates')]);
      if (!alive()) return;
      await Promise.race([warm, sleep(1200)]);   // a head start for the dashboard, never longer than 1.2 s
      if (!alive()) return;
      setStepAt(3);
      attempt.current++;                          // done: the timers stop counting
      if (!supabase) localStorage.setItem('crm:session', p.id);
      db.insert('audit_log', { user_id: p.id, user_name: p.name, action: 'login', entity: 'session', at: new Date().toISOString() }).catch(() => {});
      try { sessionStorage.setItem('crm:justLoggedIn', '1'); } catch {}
      primeSession(p, { settings: settingsRows[0]?.value, rates });
      router.replace('/');
    } catch (e: any) {
      if (!alive()) return;
      const msg = e?.message || String(e);
      setBusy(false);
      if (e instanceof FormError) { setErr(msg); setPhase('form'); return; }
      setLoadErr(`${/fetch|network|load failed/i.test(msg) ? 'The CRM could not be reached' : 'Something went wrong'} (${msg}). Check your internet connection, then try again.`);
      setPhase('error');
    }
  }

  /** Leave the loading/error view: stop the try, sign out a half-finished login. */
  function back() {
    attempt.current++; setBusy(false); setPhase('form');
    if (supabase && signedIn.current) { signedIn.current = false; supabase.auth.signOut({ scope: 'local' }).catch(() => {}); setStep('pw'); }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (phase !== 'form' || busy) return;
    begin(step);
  }

  const slides = loginSlides(settings);
  const logo = (settings.company as any)?.logo as string | undefined;
  const slideNodes = slides.map((x, k) => (
    <figure key={x.id} className="relative h-full w-full m-0 overflow-hidden bg-neutral-800">
      <picture>
        {smallOf(x.image) && <source media="(max-width: 1023px)" srcSet={smallOf(x.image)!} />}
        <img src={x.image} alt="" className="slide-kenburns absolute inset-0 h-full w-full object-cover" loading={k ? 'lazy' : 'eager'} />
      </picture>
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/10" />
      <figcaption className="absolute left-6 right-6 bottom-12 lg:left-10 lg:right-10 lg:bottom-14 text-white">
        <div className="text-2xl lg:text-4xl font-semibold tracking-tight display drop-shadow-sm text-balance">{x.title}</div>
        {x.text && <div className="text-sm lg:text-base opacity-90 mt-1 max-w-md">{x.text}</div>}
      </figcaption>
    </figure>
  ));

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.2fr_1fr] bg-canvas">
      {phase !== 'form' && <LoginLoading steps={steps} error={phase === 'error' ? loadErr : null} slow={slow} company={settings.company.name} logo={logo}
        onRetry={() => begin(lastMode.current)} onBack={back} />}
      {/* slides: a band on top on phones, the left half on computers */}
      <div className="relative h-[44vh] min-h-[260px] lg:h-screen lg:sticky lg:top-0 overflow-hidden">
        <Slider slides={slideNodes} label="Our collections" dark className="h-full" interval={5500} />
        <div className="absolute left-5 top-5 lg:left-10 lg:top-8 z-[3] flex items-center gap-3 text-white pointer-events-none">
          {logo && <img src={logo} alt="" className="h-10 max-w-[90px] object-contain rounded-lg bg-white/90 p-1.5" />}
          <div className="min-w-0"><div className="font-semibold tracking-tight display drop-shadow">{settings.company.name}</div>
            {settings.company.tagline && <div className="text-xs opacity-80 hidden sm:block">{settings.company.tagline}</div>}</div>
        </div>
      </div>
      <div className="relative -mt-6 lg:mt-0 rounded-t-3xl lg:rounded-none bg-canvas flex flex-col px-4 pt-8 pb-5 lg:px-10 lg:pt-10 lg:pb-6">
      <div className="flex-1 grid place-items-center">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="text-2xl font-semibold tracking-tight text-balance display">Welcome back</div>
          <div className="text-sm text-muted mt-1">Log in to {settings.company.name || t('app_name')}</div>
        </div>
        <form onSubmit={submit} className="surface p-6 space-y-4">
          {step === 'pw' ? (
            <>
              <Field label={t('email')}><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
              <Field label={t('password')}><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
            </>
          ) : (
            <Field label="6-digit code from your authenticator app">
              <Input inputMode="numeric" autoFocus maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="tracking-[0.4em] text-center text-lg h-10" />
            </Field>
          )}
          {err && <p className="text-sm text-bad">{err}</p>}
          <Btn variant="primary" className="w-full h-9" disabled={busy || phase !== 'form'} aria-busy={busy}>{busy ? 'Logging in…' : step === 'pw' ? t('login') : 'Verify'}</Btn>
          {step === 'mfa' && <button type="button" className="text-xs underline text-muted w-full" onClick={() => { setStep('pw'); setCode(''); }}>Back</button>}
        </form>
        {DEMO && (
          <div className="text-xs text-muted border border-dashed border-line rounded-xl p-3 space-y-1 bg-bg/90">
            <div className="font-medium text-fg">Demo mode (no Supabase configured)</div>
            <div>Admin: <button className="underline" onClick={() => { setEmail('admin@demo.com'); setPassword('demo1234'); }}>admin@demo.com</button> / demo1234</div>
            <div>Sales Executive: <button className="underline" onClick={() => { setEmail('sales@demo.com'); setPassword('demo1234'); }}>sales@demo.com</button> / demo1234</div>
          </div>
        )}
        <Toggles compact />
      </div>
      </div>
      <Copyright className="text-center pt-8" />
      </div>
    </div>
  );
}
