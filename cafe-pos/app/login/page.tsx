'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/lib/store';
import { CLOUD_CONFIGURED, supabase } from '@/lib/db';
import { Btn, Field, Logo, inputCls } from '@/components/ui';
import LangSwitch from '@/components/LangSwitch';

export default function Login() {
  const { phase, startDemo, refresh, t, signOut, email } = useApp();
  const router = useRouter();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [f, setF] = useState({ email: '', password: '', name: '', shop: '', code: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  useEffect(() => { if (phase === 'ready') router.replace('/'); }, [phase, router]);

  async function auth(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg('');
    const r = mode === 'in'
      ? await supabase!.auth.signInWithPassword({ email: f.email, password: f.password })
      : await supabase!.auth.signUp({ email: f.email, password: f.password, options: { data: { name: f.name }, emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (r.error) return setMsg(r.error.message);
    if (mode === 'up' && !r.data.session) setMsg('Check your email to confirm your account, then sign in.');
  }

  async function createShop(join: boolean) {
    setBusy(true); setMsg('');
    const name = f.name || email?.split('@')[0] || 'Owner';
    const r = join ? await supabase!.rpc('join_shop', { code: f.code, member_name: name }) : await supabase!.rpc('create_shop', { shop_name: f.shop || 'My Café', owner_name: name });
    setBusy(false);
    if (r.error) return setMsg(r.error.message);
    refresh();
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between p-10 bg-gradient-to-br from-plum-900 via-plum-800 to-plum-700 text-white">
        <Logo light />
        <div>
          <h1 className="text-4xl font-extrabold leading-tight">Coffee for everyone.<br /><span className="text-orange-300">A fabric library to explore.</span></h1>
          <p className="mt-3 text-white/70 max-w-md">The café in front of the Acacia Cambodia showroom: sit down, enjoy a coffee and learn about fabrics.</p>
          <ul className="mt-6 space-y-2 text-white/80">
            {['Touch-friendly POS for phone & tablet', 'Dollars, riel and KHQR — change worked out', 'Customers scan a QR and order from their phone', 'Staff check-in by QR, stock alerts, day closing', 'Daily report on Telegram'].map((x) => <li key={x}>✓ {x}</li>)}
          </ul>
        </div>
        <p className="text-white/50 text-sm">© Acacia Cambodia · Café POS</p>
      </div>

      <div className="flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="flex items-center justify-between mb-8"><div className="lg:hidden"><Logo /></div><div className="ml-auto"><LangSwitch /></div></div>

          {phase === 'no-shop' ? (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold">Set up your café</h2>
              <Field label={t('Your name')}><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
              <Field label={t('Shop name')}><input className={inputCls} value={f.shop} onChange={set('shop')} placeholder="My Café" /></Field>
              <Btn className="w-full" disabled={busy} onClick={() => createShop(false)}>Create my café</Btn>
              <div className="text-center text-sm text-stone-400">— or join a café as staff —</div>
              <Field label="Shop code" hint="Ask the owner: Settings → Team"><input className={inputCls + ' uppercase'} value={f.code} onChange={set('code')} /></Field>
              <Btn kind="ghost" className="w-full" disabled={busy || !f.code} onClick={() => createShop(true)}>Join café</Btn>
              {msg && <p className="text-sm text-red-600">{msg}</p>}
              <button className="text-sm text-stone-500 underline" onClick={signOut}>{t('Sign out')}</button>
            </div>
          ) : (
            <>
              <h2 className="text-2xl font-bold">{mode === 'in' ? 'Welcome back' : 'Start free'}</h2>
              <p className="text-stone-500 mb-6">{mode === 'in' ? 'Sign in to Acacia Cambodia Cafe.' : 'Your data is kept safely in the cloud.'}</p>
              {CLOUD_CONFIGURED ? (
                <form onSubmit={auth} className="space-y-3">
                  {mode === 'up' && <Field label={t('Your name')}><input className={inputCls} value={f.name} onChange={set('name')} required /></Field>}
                  <Field label={t('Email')}><input type="email" className={inputCls} value={f.email} onChange={set('email')} required /></Field>
                  <Field label={t('Password')}><input type="password" minLength={6} className={inputCls} value={f.password} onChange={set('password')} required /></Field>
                  {msg && <p className="text-sm text-red-600">{msg}</p>}
                  <Btn className="w-full" disabled={busy}>{mode === 'in' ? t('Sign in') : t('Create account')}</Btn>
                  <p className="text-sm text-center text-stone-500">
                    {mode === 'in' ? 'New here? ' : 'Have an account? '}
                    <button type="button" className="text-orange-600 font-semibold" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? t('Create account') : t('Sign in')}</button>
                  </p>
                </form>
              ) : (
                <div className="rounded-2xl bg-amber-50 text-amber-800 text-sm p-4">
                  Cloud is not connected yet, so everything stays in this browser. To use the free cloud, add your Supabase keys (see README).
                </div>
              )}
              <div className="my-6 flex items-center gap-3 text-stone-300 text-xs"><div className="h-px bg-stone-200 flex-1" />or<div className="h-px bg-stone-200 flex-1" /></div>
              <Btn kind="dark" className="w-full" onClick={startDemo}>👀 {t('Live demo')} — sample café</Btn>
              <p className="text-xs text-stone-400 mt-2 text-center">Demo data is kept only in this browser.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
