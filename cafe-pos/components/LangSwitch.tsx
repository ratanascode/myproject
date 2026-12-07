'use client';
import { useApp } from '@/lib/store';
import { cls } from '@/lib/utils';

export default function LangSwitch() {
  const { lang, setLang } = useApp();
  return (
    <div className="inline-flex rounded-full border border-stone-200 bg-white p-0.5 text-xs font-bold">
      {(['km', 'en'] as const).map((l) => (
        <button key={l} onClick={() => setLang(l)} className={cls('px-3 py-1.5 rounded-full', lang === l ? 'bg-ink text-white' : 'text-stone-500')}>{l === 'km' ? 'ខ្មែរ' : 'EN'}</button>
      ))}
    </div>
  );
}
