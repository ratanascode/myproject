'use client';
import { useState } from 'react';
import type { Colour } from '@/lib/types';
import { colourImage } from '@/lib/catalog';

/** A small round picture of a colour, when the colour has one (e.g. imported from the supplier's website). */
export function Swatch({ c, size = 20, className = '' }: { c: Colour; size?: number; className?: string }) {
  if (!c.image) return null;
  return <img src={colourImage(c.image, 'Thumbnail')} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer"
    className={'inline-block shrink-0 rounded-full object-cover bg-soft align-middle ' + className} style={{ width: size, height: size }}
    onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }} />;
}

/** Colour pictures as square tiles: the name shows on hover, a click opens the big picture. */
export function ColourTiles({ colours, max = 12 }: { colours: Colour[]; max?: number }) {
  const [all, setAll] = useState(false);
  const list = all ? colours : colours.slice(0, max);
  return (
    <div className="flex flex-wrap gap-1 mt-1.5">
      {list.map((c) => c.image
        ? <a key={c.name + c.code} href={colourImage(c.image, 'Preview')} target="_blank" rel="noreferrer" title={`${c.name}${c.code ? ` (${c.code})` : ''} · click to see it larger`}
            className="block rounded-md overflow-hidden ring-1 ring-line hover:ring-2 hover:ring-fg"><Swatch c={c} size={36} className="!rounded-none" /></a>
        : <span key={c.name + c.code} title={c.name} className="w-9 h-9 rounded-md bg-soft ring-1 ring-line text-[9px] leading-tight p-0.5 overflow-hidden flex items-center justify-center text-center">{c.name}</span>)}
      {colours.length > max && <button type="button" onClick={() => setAll(!all)} className="h-9 px-2 rounded-md bg-soft text-[11px] text-muted hover:text-fg">{all ? 'less' : `+${colours.length - max}`}</button>}
    </div>
  );
}
