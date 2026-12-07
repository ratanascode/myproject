'use client';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { supabase } from '@/lib/db';
import Icon from '@/components/Icon';
import Khqr from '@/components/Khqr';
import { Btn, Card, Field, inputCls } from '@/components/ui';
import { dailyReportText } from '@/lib/telegram';
import { readPhoto, today } from '@/lib/utils';

export default function Settings() {
  const { shop, updateShop, t, demo, resetDemo, data, me } = useApp();
  const [f, setF] = useState<any>({ name: shop!.name, ...shop!.settings, khqr: { ...(shop!.settings.khqr || {}) }, telegram: { ...(shop!.settings.telegram || {}) } });
  const [saved, setSaved] = useState(false);
  const [tgMsg, setTgMsg] = useState('');
  const [members, setMembers] = useState<any[]>([]);
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const setIn = (g: string, k: string, v: any) => setF((x: any) => ({ ...x, [g]: { ...x[g], [k]: v } }));

  useEffect(() => { if (!demo) supabase!.from('members').select('*').eq('shop_id', shop!.id).then(({ data }) => setMembers(data || [])); }, [demo, shop]);

  const save = async () => {
    const { name, ...settings } = f;
    settings.rate = Number(settings.rate) || 4100;
    settings.late_grace_min = Number(settings.late_grace_min) || 0;
    await updateShop({ name, settings });
    setSaved(true); setTimeout(() => setSaved(false), 2000);
  };

  const sendTg = async () => {
    setTgMsg('Sending…');
    const text = dailyReportText(f.name, today(), data.orders, data.expenses, data.ingredients);
    const r = await fetch('/api/telegram', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: f.telegram.token, chat_id: f.telegram.chat_id, text }) }).then((r) => r.json()).catch((e) => ({ ok: false, error: String(e) }));
    setTgMsg(r.ok ? '✅ Sent! Check Telegram.' : '❌ ' + r.error);
  };

  const Section = ({ title, children, sub }: { title: string; sub?: string; children: React.ReactNode }) => (
    <Card className="p-5"><h2 className="font-bold text-lg">{title}</h2>{sub && <p className="text-sm text-stone-500 mb-4">{sub}</p>}<div className="grid sm:grid-cols-2 gap-4 mt-3">{children}</div></Card>
  );

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">{t('Settings')}</h1><Btn onClick={save}><Icon name="check" size={18} />{saved ? 'Saved ✓' : t('Save')}</Btn></div>

      {Section({ title: 'Shop', children: <>
        <Field label={t('Shop name')}><input className={inputCls} value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label={t('Shop name') + ' (ខ្មែរ)'}><input className={inputCls} value={f.name_km || ''} onChange={(e) => set('name_km', e.target.value)} /></Field>
        <Field label={t('Address')}><input className={inputCls} value={f.address || ''} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label={t('Phone')}><input className={inputCls} value={f.phone || ''} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Logo">
          <div className="flex items-center gap-3">{f.logo ? <img src={f.logo} className="w-12 h-12 rounded-xl object-cover" alt="" /> : <div className="w-12 h-12 rounded-xl bg-stone-100 grid place-items-center">☕</div>}<label className="text-orange-600 font-semibold cursor-pointer text-sm">Choose…<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const fl = e.target.files?.[0]; if (fl) set('logo', await readPhoto(fl, 256)); }} /></label>{f.logo && <button className="text-sm text-stone-400" onClick={() => set('logo', '')}>{t('Delete')}</button>}</div>
        </Field>
        <Field label="Welcome message (Mini App)" hint="Customers see this when they scan the QR"><input className={inputCls} value={f.welcome || ''} onChange={(e) => set('welcome', e.target.value)} placeholder="Browse our fabric library while you wait" /></Field>
        <Field label="Receipt footer"><input className={inputCls} value={f.receipt_footer || ''} onChange={(e) => set('receipt_footer', e.target.value)} /></Field>
      </> })}

      {Section({ title: 'Money & payments', sub: 'Take dollars, riel or both. Customers can pay by scanning your KHQR (works with ABA, ACLEDA, Wing and every Bakong bank app).', children: <>
        <Field label={t('Exchange rate') + ' (1$ = ? ៛)'}><input type="number" className={inputCls} value={f.rate || 4100} onChange={(e) => set('rate', e.target.value)} /></Field>
        <div />
        <Field label="Bakong account ID" hint="In your bank app → KHQR / Receive, e.g. yourname@aclb or yourname@abaa"><input className={inputCls} value={f.khqr.bakong_id || ''} onChange={(e) => setIn('khqr', 'bakong_id', e.target.value)} /></Field>
        <Field label="Name on KHQR"><input className={inputCls} value={f.khqr.merchant_name || ''} onChange={(e) => setIn('khqr', 'merchant_name', e.target.value)} placeholder={f.name} /></Field>
        <Field label="City"><input className={inputCls} value={f.khqr.city || ''} onChange={(e) => setIn('khqr', 'city', e.target.value)} placeholder="Phnom Penh" /></Field>
        <Field label="…or upload your bank's QR picture" hint="Used when no Bakong ID is set (customer types the amount)">
          <div className="flex items-center gap-3">{f.khqr.image && <img src={f.khqr.image} className="w-12 h-12 object-contain" alt="" />}<label className="text-orange-600 font-semibold cursor-pointer text-sm">Choose…<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const fl = e.target.files?.[0]; if (fl) setIn('khqr', 'image', await readPhoto(fl, 600)); }} /></label>{f.khqr.image && <button className="text-sm text-stone-400" onClick={() => setIn('khqr', 'image', '')}>{t('Delete')}</button>}</div>
        </Field>
        <div className="sm:col-span-2"><p className="text-sm text-stone-500 mb-2">Preview ($1.00). Scan it with your own bank app to check the name before using it with customers.</p><Khqr amount={1} settings={f} shopName={f.name} /></div>
      </> })}

      {Section({ title: 'Daily report on Telegram', sub: 'Every evening at 8 pm, get income, expenses and low stock on Telegram. 1) In Telegram, talk to @BotFather → /newbot and copy the token. 2) Send any message to your new bot (or add it to a group). 3) Get the chat ID from @userinfobot (for a group, it starts with -).', children: <>
        <Field label="Bot token"><input className={inputCls} value={f.telegram.token || ''} onChange={(e) => setIn('telegram', 'token', e.target.value.trim())} placeholder="123456:ABC-..." /></Field>
        <Field label="Chat ID"><input className={inputCls} value={f.telegram.chat_id || ''} onChange={(e) => setIn('telegram', 'chat_id', e.target.value.trim())} /></Field>
        <label className="flex items-center gap-2"><input type="checkbox" className="w-5 h-5 accent-orange-500" checked={!!f.telegram.enabled} onChange={(e) => setIn('telegram', 'enabled', e.target.checked)} /> Send automatically every evening {demo && <span className="text-xs text-stone-400">(needs the cloud)</span>}</label>
        <div className="flex items-center gap-3"><Btn kind="ghost" onClick={sendTg} disabled={!f.telegram.token || !f.telegram.chat_id}><Icon name="send" size={18} />{t('Send report now')}</Btn><span className="text-sm">{tgMsg}</span></div>
      </> })}

      {Section({ title: 'Staff', children: <>
        <Field label="Late after (minutes of grace)"><input type="number" className={inputCls} value={f.late_grace_min ?? 5} onChange={(e) => set('late_grace_min', e.target.value)} /></Field>
      </> })}

      {!demo && (
        <Card className="p-5">
          <h2 className="font-bold text-lg">Team</h2>
          <p className="text-sm text-stone-500">Staff create their own account, then join with this shop code. New members start as Cashier (POS, orders, tables, stock, attendance, day closing).</p>
          <div className="mt-3 text-3xl font-extrabold tracking-[.3em]">{shop!.join_code}</div>
          <div className="mt-4 divide-y divide-stone-100">
            {members.map((m) => (
              <div key={m.user_id} className="flex items-center gap-3 py-2.5">
                <div className="flex-1 font-semibold">{m.name || m.user_id.slice(0, 8)}</div>
                {me?.role === 'owner' && m.role !== 'owner' ? (
                  <>
                    <select className={inputCls + ' w-auto py-1.5'} value={m.role} onChange={async (e) => { await supabase!.from('members').update({ role: e.target.value }).match({ shop_id: shop!.id, user_id: m.user_id }); setMembers(members.map((x) => (x.user_id === m.user_id ? { ...x, role: e.target.value } : x))); }}>
                      <option value="cashier">Cashier</option><option value="manager">Manager</option>
                    </select>
                    <button className="p-2 text-stone-400 hover:text-red-600" onClick={async () => { if (!confirm('Remove ' + m.name + '?')) return; await supabase!.from('members').delete().match({ shop_id: shop!.id, user_id: m.user_id }); setMembers(members.filter((x) => x.user_id !== m.user_id)); }}><Icon name="trash" size={18} /></button>
                  </>
                ) : <span className="text-sm capitalize text-stone-500">{m.role}</span>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {demo && (
        <Card className="p-5">
          <h2 className="font-bold text-lg">Demo</h2>
          <p className="text-sm text-stone-500">You are in the live demo. Data is kept only in this browser.</p>
          <Btn kind="danger" className="mt-3" onClick={() => confirm('Start the demo over with fresh sample data?') && resetDemo()}><Icon name="refresh" size={18} />Reset demo data</Btn>
        </Card>
      )}
    </div>
  );
}
