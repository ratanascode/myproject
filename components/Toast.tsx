'use client';
import { useEffect, useState } from 'react';
import { cls } from '@/lib/utils';

type Tone = 'ok' | 'bad' | 'info';
interface T { id: number; text: string; tone: Tone; leaving?: boolean; action?: { label: string; onClick: () => void }; life?: number }
let push: ((t: T) => void) | null = null;
let n = 0;

/** Show a small message in the corner, e.g. toast('Saved') or toast('Import failed: …', 'bad'). */
const COLUMN_MIGRATION: Record<string, string> = { launched: '012_collections.sql', colours: '012_collections.sql', price_own: '012_collections.sql', collection_id: '012_collections.sql', accepted_at: '008_live_team.sql', accepted_by: '008_live_team.sql', contact_person: '004_customer_contact.sql', logo: '005_customer_logo.sql', avatar: '007_staff_photos.sql' };
const MIGRATION: Record<string, string> = { price_lists: '019_stock_price.sql', price_list_items: '019_stock_price.sql', payments: '017_monthly_reports.sql', expense_claims: '017_monthly_reports.sql', customer_merges: '016_customer_merges.sql', collections: '012_collections.sql', samples: '013_fabric_samples.sql', sample_stock: '013_fabric_samples.sql', comments: '008_live_team.sql', documents: '002_documents_layouts.sql', layouts: '002_documents_layouts.sql' };

export function toast(text: string, tone: Tone = 'ok', opts?: { action?: { label: string; onClick: () => void }; life?: number }) {
  // a missing table means a database update (supabase/migrations) has not been run yet
  const m = text.match(/table '?public\.(\w+)'? (in the schema cache|does not exist)/i) || text.match(/relation "public\.(\w+)" does not exist/i);
  const col = text.match(/Could not find the '(\w+)' column of '(\w+)'/i);
  if (col && COLUMN_MIGRATION[col[1]]) text = `This needs a small database update. In Supabase → SQL Editor, run supabase/migrations/${COLUMN_MIGRATION[col[1]]} from your GitHub repository, then try again.`;
  if (m) text = `This feature needs a database update. In Supabase → SQL Editor, run supabase/migrations/${MIGRATION[m[1]] || 'the newest file'} from your GitHub repository, then reload this page.`;
  if (push) push({ id: ++n, text, tone, action: opts?.action, life: opts?.life });
}

export function Toaster() {
  const [list, setList] = useState<T[]>([]);
  useEffect(() => {
    push = (t) => {
      setList((l) => [...l, t]);
      const life = t.life ?? (t.action ? 6000 : t.tone === 'bad' ? 6000 : 3000);
      setTimeout(() => setList((l) => l.map((x) => (x.id === t.id ? { ...x, leaving: true } : x))), life);
      setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), life + 260);
    };
    return () => { push = null; };
  }, []);
  return (
    <div className="no-print fixed z-[60] right-4 bottom-[calc(var(--bottom-nav,64px)+1rem)] md:bottom-5 flex flex-col items-end gap-2 pointer-events-none" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} role={t.tone === 'bad' ? 'alert' : 'status'}
          className={cls('pointer-events-auto max-w-sm rounded-xl px-4 py-2.5 text-sm shadow-xl flex items-start gap-2', t.leaving ? 'toast-out' : 'toast-in',
            t.tone === 'bad' ? 'bg-bad text-white' : 'bg-fg text-bg')}>
          <span aria-hidden="true">{t.tone === 'bad' ? '!' : t.tone === 'info' ? 'i' : '✓'}</span>
          <span className="flex-1">{t.text}</span>
          {t.action && <button className="ml-2 font-semibold underline underline-offset-2 shrink-0" onClick={() => { t.action!.onClick(); setList((l) => l.filter((x) => x.id !== t.id)); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
