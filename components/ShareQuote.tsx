'use client';
import { useEffect, useState } from 'react';
import { db, uid } from '@/lib/db';
import { useApp } from '@/lib/store';
import { addDays, today } from '@/lib/utils';
import { Btn, Modal } from './ui';
import { toast } from './Toast';
import type { Quotation } from '@/lib/types';

/** Make a private link the customer can open to see the quotation, accept it and download it. */
export function ShareQuoteModal({ q, customerName, phone, telegram, onClose, beforeShare }: { q: Quotation; customerName?: string; phone?: string; telegram?: string; onClose: () => void; beforeShare: () => Promise<unknown> }) {
  const { settings, audit } = useApp();
  const [link, setLink] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      try {
        await beforeShare();
        const token = (uid() + uid()).replace(/-/g, '').slice(0, 32);
        const expires = addDays(q.valid_until && q.valid_until > today() ? q.valid_until : today(), 60);
        await db.insert('share_links', { token, kind: 'quote', payload: { quotation_id: q.id }, expires_at: expires + 'T23:59:59Z' });
        await audit('export', 'quotation', q.id, `${q.number}: customer link`);
        setLink(`${location.origin}/q/${token}`);
      } catch (e: any) { setErr(e?.message || String(e)); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const msg = `${customerName ? `Dear ${customerName},\n` : ''}Here is our quotation ${q.number}. You can view it, download it and accept it online:\n${link}\n\n${settings.company?.name || ''}`;
  const tg = telegram ? (telegram.startsWith('@') ? `https://t.me/${telegram.slice(1)}` : '') : '';
  return (
    <Modal open onClose={onClose} title="Send to customer" footer={<Btn onClick={onClose}>Done</Btn>}>
      {err ? <p className="text-sm text-bad">{/share_links|policy|row-level/i.test(err) ? 'The customer link needs update 008. Ask the admin to run supabase/migrations/008_live_team.sql.' : err}</p> : !link ? <p className="text-sm text-muted">Making a private link…</p> : <div className="space-y-3">
        <p className="text-sm text-muted">Anyone with this link can see this quotation (and nothing else). They can press <b>Accept</b>, and you’ll get a notification. It stops working 60 days after the quotation expires.</p>
        <div className="flex gap-2"><input readOnly value={link} className="flex-1 min-w-0 h-9 rounded-lg border border-line bg-panel px-3 text-sm" onFocus={(e) => e.target.select()} aria-label="Customer link" />
          <Btn variant="primary" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copied'), () => toast('Select the link to copy it', 'bad'))}>Copy</Btn></div>
        <div className="flex flex-wrap gap-2">
          <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(msg.replace(link, '').trim())}`} target="_blank" rel="noreferrer"><Btn>✈ Telegram</Btn></a>
          {tg && <a href={tg} target="_blank" rel="noreferrer"><Btn>Open chat with {telegram}</Btn></a>}
          {phone && <a href={`sms:${phone.replace(/\s/g, '')}?body=${encodeURIComponent(msg)}`}><Btn>SMS</Btn></a>}
          <a href={link} target="_blank" rel="noreferrer"><Btn variant="ghost">Preview ↗</Btn></a>
        </div>
      </div>}
    </Modal>
  );
}
