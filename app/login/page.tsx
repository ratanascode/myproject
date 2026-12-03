'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { DEMO, db, supabase } from '@/lib/db';
import { verifyTotp } from '@/lib/totp';
import { Btn, Input, Field } from '@/components/ui';
import { Toggles } from '@/components/Shell';
import type { Profile } from '@/lib/types';

export default function Login() {
  const { ready, me, setMe, t } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState(DEMO ? 'admin@demo.com' : '');
  const [password, setPassword] = useState(DEMO ? 'demo1234' : '');
  const [step, setStep] = useState<'pw' | 'mfa'>('pw');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<Profile | null>(null);
  const [factorId, setFactorId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (ready && me) router.replace('/'); }, [ready, me, router]);

  async function finish(p: Profile) {
    if (!supabase) localStorage.setItem('crm:session', p.id);
    await db.insert('audit_log', { user_id: p.id, user_name: p.name, action: 'login', entity: 'session', at: new Date().toISOString() });
    setMe(p);
    router.replace('/');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (step === 'pw') {
        if (supabase) {
          const { data, error } = await supabase.auth.signInWithPassword({ email, password });
          if (error) throw error;
          const p = await db.get<Profile>('profiles', data.user.id);
          if (!p || p.active === false) throw new Error('Account is not active. Ask the Admin.');
          const aal = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (aal.data?.nextLevel === 'aal2' && aal.data.currentLevel !== 'aal2') {
            const f = await supabase.auth.mfa.listFactors();
            setFactorId(f.data?.totp?.[0]?.id || ''); setPending(p); setStep('mfa'); return;
          }
          await finish(p);
        } else {
          const users = await db.list<Profile>('profiles');
          const p = users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim() && u.password === password);
          if (!p) throw new Error('Wrong email or password.');
          if (p.active === false) throw new Error('Account is disabled.');
          if (p.mfa_secret) { setPending(p); setStep('mfa'); return; }
          await finish(p);
        }
      } else {
        if (supabase) {
          const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
          if (error) throw error;
        } else if (!(await verifyTotp(pending!.mfa_secret!, code))) throw new Error('Invalid code. Try again.');
        await finish(pending!);
      }
    } catch (e: any) { setErr(e.message || String(e)); } finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="text-2xl font-semibold tracking-tight">{t('app_name')}</div>
          <div className="text-sm text-muted mt-1">Distribution & trading · Cambodia</div>
        </div>
        <form onSubmit={submit} className="rounded-lg border border-line p-5 space-y-4">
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
          <Btn variant="primary" className="w-full h-9" disabled={busy}>{busy ? '…' : step === 'pw' ? t('login') : 'Verify'}</Btn>
          {step === 'mfa' && <button type="button" className="text-xs underline text-muted w-full" onClick={() => { setStep('pw'); setCode(''); }}>Back</button>}
        </form>
        {DEMO && (
          <div className="text-xs text-muted border border-dashed border-line rounded-lg p-3 space-y-1">
            <div className="font-medium text-fg">Demo mode (no Supabase configured)</div>
            <div>Admin: <button className="underline" onClick={() => { setEmail('admin@demo.com'); setPassword('demo1234'); }}>admin@demo.com</button> / demo1234</div>
            <div>Sales Executive: <button className="underline" onClick={() => { setEmail('sales@demo.com'); setPassword('demo1234'); }}>sales@demo.com</button> / demo1234</div>
          </div>
        )}
        <Toggles compact />
      </div>
    </div>
  );
}
