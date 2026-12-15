'use client';
import { useApp, Skin } from '@/lib/store';
import { TEXT_SIZES, useTextScale } from './TextZoom';
import { cls } from '@/lib/utils';
import { Btn, Card } from './ui';
import { toast } from './Toast';

const SKINS: { id: Skin; name: string; hint: string; c: { ground: string; card: string; ink: string; bar: string; soft: string } }[] = [
  { id: 'lavender', name: 'Lavender', hint: 'Soft lavender, white cards, violet charts', c: { ground: '#eeedf8', card: '#ffffff', ink: '#23213a', bar: '#7c6cf2', soft: '#ece9fe' } },
  { id: 'mono', name: 'Monochrome', hint: 'Black and white, with room photos', c: { ground: '#e9e9e9', card: '#ffffff', ink: '#111111', bar: '#111111', soft: '#ececec' } },
];

/** A tiny drawing of the theme: ground, a card, a ring and bars. */
function SkinTile({ s, on, onClick }: { s: typeof SKINS[number]; on: boolean; onClick: () => void }) {
  const c = s.c;
  return (
    <button onClick={onClick} aria-pressed={on} className={cls('btn-fx text-left rounded-xl overflow-hidden border-2 bg-bg w-full', on ? 'border-brand' : 'border-line')}>
      <svg viewBox="0 0 160 84" className="block w-full" aria-hidden="true">
        <rect width="160" height="84" fill={c.ground} />
        <rect x="10" y="10" width="86" height="64" rx="10" fill={c.card} />
        <rect x="18" y="20" width="36" height="5" rx="2.5" fill={c.ink} opacity=".75" />
        <rect x="18" y="31" width="22" height="9" rx="4.5" fill={c.soft} />
        {[18, 30, 42, 54, 66, 78].map((x, i) => <rect key={x} x={x} y={66 - [14, 8, 22, 17, 26, 12][i]} width="7" height={[14, 8, 22, 17, 26, 12][i]} rx="2" fill={c.bar} opacity={i % 2 ? 0.55 : 1} />)}
        <rect x="104" y="10" width="46" height="64" rx="10" fill={c.card} />
        <circle cx="127" cy="42" r="14" fill="none" stroke={c.soft} strokeWidth="6" />
        <circle cx="127" cy="42" r="14" fill="none" stroke={c.bar} strokeWidth="6" strokeDasharray="88" strokeDashoffset="30" strokeLinecap="round" transform="rotate(-90 127 42)" />
      </svg>
      <span className="block px-3 py-2"><span className="block text-sm font-medium">{s.name}{on && ' ✓'}</span><span className="block text-xs text-muted">{s.hint}</span></span>
    </button>
  );
}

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
  const { theme, setTheme, currency, setCurrency, lang, setLang, money, skin, mySkin, setSkin, me, settings, saveSettings, audit } = useApp();
  const [textScale, setTextScale] = useTextScale();
  const companySkin: Skin = settings.skin === 'mono' ? 'mono' : 'lavender'; // same rule as the app itself (store.tsx)
  const nameOf = (k: Skin) => SKINS.find((x) => x.id === k)!.name;
  return (
    <Card title="Display">
      <div className="grid gap-5 sm:grid-cols-[160px_minmax(0,1fr)] items-center text-sm">
        <span className="text-muted self-start pt-2">Theme</span>
        <div>
          <div className="grid grid-cols-2 gap-3 max-w-md">{SKINS.map((k) => <SkinTile key={k.id} s={k} on={skin === k.id} onClick={() => setSkin(k.id)} />)}</div>
          <p className="text-xs text-muted mt-2">
            {mySkin ? <>Your own choice. The company default is {nameOf(companySkin)}. <button className="underline" onClick={() => setSkin(null)}>Use the company default</button></> : <>You’re using the company default ({nameOf(companySkin)}).</>}
          </p>
          {me?.role === 'admin' && skin !== companySkin && (
            <Btn className="mt-2" onClick={async () => { await saveSettings({ ...settings, skin }); await audit('edit', 'settings', 'app', `Default theme: ${skin}`); toast(`${nameOf(skin)} is now the default for everyone`); }}>Make {nameOf(skin)} the default for everyone</Btn>
          )}
        </div>
        <span className="text-muted">Mode</span>
        <Seg label="Light or dark" value={theme} onChange={setTheme} options={[{ v: 'light', label: '☀ Light' }, { v: 'dark', label: '☾ Dark' }]} />
        <span className="text-muted">Show money in</span>
        <div className="space-y-1.5">
          <Seg label="Currency" value={currency} onChange={setCurrency} options={[{ v: 'USD', label: 'US dollars' }, { v: 'KHR', label: 'Riel ៛' }, { v: 'BOTH', label: 'Both' }]} />
          <p className="text-xs text-muted">Example: {money(1250)}</p>
        </div>
        <span className="text-muted">Language</span>
        <Seg label="Language" value={lang} onChange={setLang} options={[{ v: 'en', label: 'English' }, { v: 'km', label: 'ខ្មែរ' }]} />
        <span className="text-muted">Text size</span>
        <div className="space-y-1.5">
          <Seg label="Text size" value={String(textScale)} onChange={(v) => setTextScale(+v)} options={TEXT_SIZES.map((z) => ({ v: String(z), label: z === 1 ? 'Normal' : `${Math.round(z * 100)}%` }))} />
          <p className="text-xs text-muted">On a phone or iPad you can also pinch with two fingers to make the text bigger or smaller. Saved on this device.</p>
        </div>
      </div>
      <p className="text-[11px] text-muted mt-4">These are your own choices on this device. Tip: press Ctrl + K and type “dark” or “riel” to switch quickly from any page.</p>
    </Card>
  );
}
