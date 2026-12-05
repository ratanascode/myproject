'use client';
import { useState } from 'react';
import { useApp } from '@/lib/store';
import { DEFAULT_RULES, planRules, Rule, RULE_INFO, rulesOf, runRules } from '@/lib/rules';
import { Btn, Card, Input } from './ui';
import { toast } from './Toast';
import { celebrate } from './Celebrate';

/** Settings → Automations: turn the follow-up rules on or off and change the number of days. */
export function AutomationSettings() {
  const { settings, saveSettings, me, audit } = useApp();
  const [rules, setRules] = useState<Rule[]>(rulesOf(settings));
  const [preview, setPreview] = useState<{ title: string; customer_id: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (id: Rule['id'], p: Partial<Rule>) => setRules(rules.map((r) => (r.id === id ? { ...r, ...p } : r)));
  async function save() {
    await saveSettings({ ...settings, rules } as any);
    await audit('edit', 'settings', 'app', 'automatic follow-up rules');
    toast('Rules saved');
  }
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
      <Card title="Automatic follow-ups">
        <p className="text-sm text-muted mb-4">Each rule adds a follow-up task for the right sales person, so nothing is forgotten. Rules run once a day when someone opens the app, and never add the same task twice.</p>
        <ul className="space-y-2.5">
          {rules.map((r) => (
            <li key={r.id} className="rounded-xl border border-line p-3.5 flex items-start gap-3">
              <label className="relative inline-flex shrink-0 mt-0.5 cursor-pointer" title={r.on ? 'On' : 'Off'}>
                <input type="checkbox" className="peer sr-only" checked={r.on} onChange={(e) => set(r.id, { on: e.target.checked })} aria-label={RULE_INFO[r.id].when(r.days)} />
                <span className="w-9 h-5 rounded-full bg-line peer-checked:bg-fg transition-colors" />
                <span className="absolute left-0.5 top-0.5 w-4 h-4 rounded-full bg-bg shadow transition-transform peer-checked:translate-x-4" />
              </label>
              <div className="min-w-0 flex-1 text-sm">
                <div><span className="text-muted">When</span> {RULE_INFO[r.id].when(r.days)}</div>
                <div className="mt-0.5"><span className="text-muted">then</span> ⚡ {RULE_INFO[r.id].then}</div>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-muted shrink-0">Days<Input type="number" min={1} max={365} className="!w-16 !h-8" value={r.days} onChange={(e) => set(r.id, { days: Math.max(1, Math.min(365, +e.target.value || 1)) })} /></label>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2 mt-4">
          <Btn variant="primary" onClick={save}>Save rules</Btn>
          <Btn disabled={busy} onClick={async () => { setBusy(true); try { setPreview(await planRules(me!, { ...settings, rules })); } finally { setBusy(false); } }}>Preview today’s follow-ups</Btn>
          <Btn variant="ghost" onClick={() => setRules(DEFAULT_RULES)}>Reset</Btn>
        </div>
      </Card>
      <Card title="Preview">
        {preview === null ? <p className="text-sm text-muted">Press “Preview” to see which follow-ups the rules would add right now.</p>
          : preview.length ? <>
            <ul className="space-y-1 text-sm max-h-72 overflow-y-auto mb-3">{preview.map((p, i) => <li key={i} className="truncate">{p.title}</li>)}</ul>
            <Btn variant="primary" onClick={async () => { await save(); const n = await runRules(me!, { ...settings, rules }, true); setPreview([]); if (n) toast(`${n} follow-ups added`); }}>Add these {preview.length} now</Btn>
          </> : <p className="text-sm text-muted">✓ Nothing to add. Everything is followed up.</p>}
      </Card>
    </div>
  );
}

/** Personal: celebrations on or off. */
export function FeelSettings() {
  const { me, savePrefs } = useApp();
  const on = me?.prefs?.celebrate !== false;
  return (
    <Card title="Celebrations">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={on} onChange={(e) => savePrefs({ celebrate: e.target.checked })} /> Confetti when a deal is won, an invoice is paid in full or a target is reached</label>
        <Btn className="h-8" onClick={() => { if (!on) toast('Celebrations are off'); else celebrate({ title: '🎉 Deal won!', sub: 'This is what it looks like', big: true }); }}>Try it</Btn>
      </div>
    </Card>
  );
}
