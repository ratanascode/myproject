'use client';
import { useApp } from '@/lib/store';
import { cls } from '@/lib/utils';
import { Card } from './ui';

function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { v: T; label: string; hint?: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap w-fit justify-self-start rounded-xl border border-line bg-bg p-1 gap-1">
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)} title={o.hint}
          className={cls('btn-fx h-9 px-3.5 rounded-lg text-sm transition-colors', value === o.v ? 'bg-brand text-brandfg shadow-sm' : 'hover:bg-panel')}>{o.label}</button>
      ))}
    </div>
  );
}

/** Personal display choices: light/dark, money in $ or ៛, language. Saved on this device. Quick switch: Ctrl+K. */
export function DisplaySettings() {
  const { theme, setTheme, currency, setCurrency, lang, setLang, money } = useApp();
  return (
    <Card title="Display">
      <div className="grid gap-5 sm:grid-cols-[160px_minmax(0,1fr)] items-center text-sm">
        <span className="text-muted">Mode</span>
        <Seg label="Light or dark" value={theme} onChange={setTheme} options={[{ v: 'light', label: '☀ Light' }, { v: 'dark', label: '☾ Dark' }]} />
        <span className="text-muted">Show money in</span>
        <div className="space-y-1.5">
          <Seg label="Currency" value={currency} onChange={setCurrency} options={[{ v: 'USD', label: 'US dollars' }, { v: 'KHR', label: 'Riel ៛' }, { v: 'BOTH', label: 'Both' }]} />
          <p className="text-xs text-muted">Example: {money(1250)}</p>
        </div>
        <span className="text-muted">Language</span>
        <Seg label="Language" value={lang} onChange={setLang} options={[{ v: 'en', label: 'English' }, { v: 'km', label: 'ខ្មែរ' }]} />
      </div>
      <p className="text-[11px] text-muted mt-4">These are your own choices on this device. Tip: press Ctrl + K and type “dark” or “riel” to switch quickly from any page.</p>
    </Card>
  );
}
