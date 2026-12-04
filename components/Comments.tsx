'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cache, db } from '@/lib/db';
import { useApp } from '@/lib/store';
import { cls } from '@/lib/utils';
import { Avatar } from './Avatar';
import { Btn, Card } from './ui';
import { toast } from './Toast';
import { ago } from './Widgets';
import type { Comment, Profile } from '@/lib/types';

/** Team notes on a customer or quotation. Type @ to mention someone; they get a notification. */
export function Comments({ entity, id, profiles, title = 'Team comments' }: { entity: Comment['entity']; id: string; profiles: Profile[]; title?: string }) {
  const { me } = useApp();
  const [all, setAll] = useState<Comment[]>(() => cache.get('comments') || []);
  const [missing, setMissing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ q: string; at: number; i: number } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const caretTo = useRef<number | null>(null);
  useLayoutEffect(() => { if (caretTo.current !== null && ta.current) { ta.current.focus(); ta.current.setSelectionRange(caretTo.current, caretTo.current); caretTo.current = null; } }, [text]);
  useEffect(() => {
    db.all<Comment>('comments', 20_000).then(setAll).catch((e) => { if (/comments/.test(e?.message || '')) setMissing(true); });
    return cache.subscribe((t) => { if (t === 'comments') { const r = cache.get('comments'); if (r) setAll(r); else db.all<Comment>('comments').then(setAll).catch(() => {}); } });
  }, []);
  const list = useMemo(() => all.filter((c) => c.entity === entity && c.entity_id === id).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)), [all, entity, id]);
  const people = profiles.filter((p) => p.active !== false && p.id !== me?.id);
  const matches = menu ? people.filter((p) => p.name.toLowerCase().includes(menu.q.toLowerCase())).slice(0, 6) : [];

  const onType = (v: string, caret: number) => {
    setText(v);
    const m = v.slice(0, caret).match(/(^|\s)@([^\s@]{0,20})$/);
    setMenu(m ? { q: m[2], at: caret - m[2].length - 1, i: 0 } : null);
  };
  const pick = (p: Profile) => {
    if (!menu) return;
    const first = p.name.split(/[\s(]/)[0];
    const caret = ta.current?.selectionStart ?? text.length;
    const v = text.slice(0, menu.at) + '@' + first + ' ' + text.slice(caret);
    caretTo.current = menu.at + first.length + 2;
    setText(v); setMenu(null);
  };
  async function send() {
    const body = text.trim(); if (!body || !me) return;
    const mentions = profiles.filter((p) => new RegExp(`@${escape(p.name.split(/[\s(]/)[0])}\\b`, 'i').test(body)).map((p) => p.id);
    setBusy(true);
    try {
      await db.insert('comments', { entity, entity_id: id, body, mentions, by: me.id, by_name: me.name });
      setText('');
      if (mentions.length) toast(`Sent · ${mentions.length === 1 ? profiles.find((p) => p.id === mentions[0])?.name.split(/[\s(]/)[0] + ' will' : mentions.length + ' people will'} get a notification`);
    } catch (e: any) {
      toast(/comments/.test(e?.message || '') ? 'Comments need update 008. Ask the admin to run supabase/migrations/008_live_team.sql.' : 'Could not send: ' + (e?.message || e), 'bad');
    } finally { setBusy(false); }
  }
  async function remove(c: Comment) { await db.remove('comments', c.id).catch((e) => toast('Could not delete: ' + e.message, 'bad')); }

  return (
    <Card title={<span className="flex items-center gap-2">💬 {title}{list.length > 0 && <span className="text-muted font-normal text-xs">{list.length}</span>}</span>}>
      {missing ? <p className="text-sm text-muted">Comments need a small database update. Ask the admin to run <code className="text-xs">008_live_team.sql</code>.</p> : <>
        {list.length ? <ul className="space-y-3 mb-3 max-h-[360px] overflow-y-auto pr-1">{list.map((c) => (
          <li key={c.id} className="feed-in flex gap-2.5 text-sm group">
            <Avatar p={profiles.find((p) => p.id === c.by) || { name: c.by_name }} size={28} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2"><b className="font-medium">{c.by_name}</b><span className="text-[11px] text-muted">{ago(c.created_at)}</span>
                {(c.by === me?.id || me?.role === 'admin') && <button className="ml-auto text-[11px] text-muted hover:text-bad opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => remove(c)}>Delete</button>}</div>
              <p className="whitespace-pre-wrap break-words">{highlight(c.body, profiles)}</p>
            </div>
          </li>))}</ul> : <p className="text-sm text-muted mb-3">No comments yet. Leave a note for the team, and type @ to mention someone.</p>}
        <div className="relative">
          <textarea ref={ta} rows={2} value={text} placeholder="Write a comment… type @ to mention" aria-label="Write a comment"
            className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm resize-y focus:outline-none focus:border-fg"
            onChange={(e) => onType(e.target.value, e.target.selectionStart)}
            onKeyDown={(e) => {
              if (menu && matches.length) {
                if (e.key === 'ArrowDown') { e.preventDefault(); setMenu({ ...menu, i: (menu.i + 1) % matches.length }); return; }
                if (e.key === 'ArrowUp') { e.preventDefault(); setMenu({ ...menu, i: (menu.i - 1 + matches.length) % matches.length }); return; }
                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(matches[menu.i]); return; }
                if (e.key === 'Escape') { setMenu(null); return; }
              }
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send();
            }} />
          {menu && matches.length > 0 && (
            <ul className="peek-in absolute left-2 bottom-full mb-1 z-20 w-56 rounded-xl border border-line bg-bg shadow-xl p-1" role="listbox">
              {matches.map((p, i) => <li key={p.id} role="option" aria-selected={i === menu.i}>
                <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(p); }} className={cls('w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-left', i === menu.i ? 'bg-panel' : 'hover:bg-panel')}><Avatar p={p} size={22} />{p.name}</button>
              </li>)}
            </ul>)}
          <div className="flex items-center justify-between mt-2"><span className="text-[11px] text-muted hidden sm:block">Ctrl + Enter to send</span><Btn variant="primary" className="ml-auto" disabled={busy || !text.trim()} onClick={send}>Send</Btn></div>
        </div>
      </>}
    </Card>
  );
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function highlight(body: string, profiles: Profile[]) {
  const names = profiles.map((p) => p.name.split(/[\s(]/)[0]).filter(Boolean).map(escape);
  if (!names.length) return body;
  const re = new RegExp(`(@(?:${names.join('|')}))\\b`, 'gi');
  return body.split(re).map((part, i) => (i % 2 ? <span key={i} className="rounded bg-fg/10 px-1 font-medium">{part}</span> : part));
}
