/** Lita's own sticker set: simple SVG art with a white die-cut edge and soft shadow. */

const C = {
  sun: '#FFC233',
  coral: '#FF6B5A',
  pink: '#FF8FB8',
  blue: '#2D4BFF',
  mint: '#3DD6A3',
  lilac: '#A98BFF',
  ink: '#161A2E',
  white: '#FFFFFF',
}

function starPath(cx: number, cy: number, R: number, r: number, n: number) {
  const pts: string[] = []
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 ? r : R
    const a = -Math.PI / 2 + (i * Math.PI) / n
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(1)} ${(cy + rad * Math.sin(a)).toFixed(1)}`)
  }
  return `M${pts.join(' L')} Z`
}

function petals(cx: number, cy: number, n: number, dist: number, r: number, fill: string) {
  let s = ''
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n
    s += `<circle cx="${(cx + dist * Math.cos(a)).toFixed(1)}" cy="${(cy + dist * Math.sin(a)).toFixed(1)}" r="${r}" fill="${fill}"/>`
  }
  return s
}

const ART: Array<{ id: string; label: string; art: string }> = [
  {
    id: 'heart',
    label: 'Heart',
    art: `<path d="M100 170C42 128 20 98 20 67 20 41 39 24 62 24c17 0 30 9 38 23 8-14 21-23 38-23 23 0 42 17 42 43 0 31-22 61-80 103z" fill="${C.coral}"/><path d="M58 50c-12 2-20 12-20 24" stroke="${C.white}" stroke-width="9" stroke-linecap="round" fill="none" opacity=".7"/>`,
  },
  { id: 'star', label: 'Star', art: `<path d="${starPath(100, 106, 84, 38, 5)}" fill="${C.sun}" stroke="${C.sun}" stroke-width="10" stroke-linejoin="round"/>` },
  {
    id: 'sparkle',
    label: 'Sparkle',
    art: `<path d="M100 16c8 56 28 76 84 84-56 8-76 28-84 84-8-56-28-76-84-84 56-8 76-28 84-84z" fill="${C.sun}"/><path d="M152 26c3 17 8 22 24 24-16 3-21 8-24 24-3-16-8-21-24-24 16-2 21-7 24-24z" fill="${C.lilac}"/>`,
  },
  {
    id: 'sun',
    label: 'Sun',
    art: `<path d="${starPath(100, 100, 90, 60, 12)}" fill="${C.sun}" stroke="${C.sun}" stroke-width="6" stroke-linejoin="round"/><circle cx="100" cy="100" r="50" fill="#FFD966"/><circle cx="84" cy="94" r="6" fill="${C.ink}"/><circle cx="116" cy="94" r="6" fill="${C.ink}"/><path d="M80 114c10 12 30 12 40 0" stroke="${C.ink}" stroke-width="7" stroke-linecap="round" fill="none"/>`,
  },
  {
    id: 'cloud',
    label: 'Cloud',
    art: `<path d="M56 150c-28 0-40-22-32-40 6-16 22-21 36-18 2-28 26-45 52-39 18 4 30 18 32 32 24-4 42 12 40 36-2 20-18 29-36 29z" fill="${C.white}" stroke="#BFD0FF" stroke-width="6" stroke-linejoin="round"/>`,
  },
  {
    id: 'rainbow',
    label: 'Rainbow',
    art: `<g fill="none" stroke-width="15"><path d="M24 150a76 76 0 0 1 152 0" stroke="${C.coral}"/><path d="M39 150a61 61 0 0 1 122 0" stroke="${C.sun}"/><path d="M54 150a46 46 0 0 1 92 0" stroke="${C.mint}"/><path d="M69 150a31 31 0 0 1 62 0" stroke="${C.blue}"/></g><g fill="${C.white}"><circle cx="30" cy="152" r="16"/><circle cx="50" cy="156" r="13"/><circle cx="170" cy="152" r="16"/><circle cx="150" cy="156" r="13"/></g>`,
  },
  {
    id: 'crown',
    label: 'Crown',
    art: `<path d="M32 150 22 62l44 38 34-60 34 60 44-38-10 88z" fill="${C.sun}" stroke="${C.sun}" stroke-width="8" stroke-linejoin="round"/><rect x="32" y="140" width="136" height="18" rx="6" fill="#F0A800"/><circle cx="100" cy="112" r="11" fill="${C.coral}"/><circle cx="62" cy="122" r="8" fill="${C.blue}"/><circle cx="138" cy="122" r="8" fill="${C.mint}"/>`,
  },
  {
    id: 'flower',
    label: 'Flower',
    art: `${petals(100, 100, 6, 46, 36, C.pink)}<circle cx="100" cy="100" r="30" fill="${C.sun}"/><circle cx="92" cy="92" r="7" fill="#FFE39A"/>`,
  },
  { id: 'bolt', label: 'Bolt', art: `<path d="M120 14 44 112h52l-16 74 78-104h-54z" fill="${C.sun}" stroke="${C.sun}" stroke-width="8" stroke-linejoin="round"/>` },
  {
    id: 'notes',
    label: 'Music',
    art: `<path d="M80 46 172 26v26L80 72z" fill="${C.blue}"/><rect x="80" y="46" width="12" height="104" fill="${C.blue}"/><rect x="160" y="28" width="12" height="104" fill="${C.blue}"/><ellipse cx="64" cy="150" rx="28" ry="21" transform="rotate(-20 64 150)" fill="${C.blue}"/><ellipse cx="144" cy="132" rx="28" ry="21" transform="rotate(-20 144 132)" fill="${C.blue}"/>`,
  },
  {
    id: 'wow',
    label: 'Wow',
    art: `<path d="M30 44h140a16 16 0 0 1 16 16v66a16 16 0 0 1-16 16H92l-34 30 6-30H30a16 16 0 0 1-16-16V60a16 16 0 0 1 16-16z" fill="${C.sun}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/><text x="100" y="114" text-anchor="middle" font-family="Arial Black, Impact, sans-serif" font-weight="900" font-size="50" fill="${C.ink}">WOW!</text>`,
  },
  {
    id: 'hi',
    label: 'Hi',
    art: `<path d="M100 26c44 0 76 28 76 64s-32 64-76 64c-10 0-20-1-29-4l-37 18 10-32c-12-12-20-28-20-46 0-36 32-64 76-64z" fill="${C.pink}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/><text x="100" y="112" text-anchor="middle" font-family="Arial Black, Impact, sans-serif" font-weight="900" font-size="58" fill="${C.white}" stroke="${C.ink}" stroke-width="4" paint-order="stroke">Hi!</text>`,
  },
  {
    id: 'smile',
    label: 'Smile',
    art: `<circle cx="100" cy="100" r="80" fill="${C.sun}"/><ellipse cx="74" cy="84" rx="9" ry="14" fill="${C.ink}"/><ellipse cx="126" cy="84" rx="9" ry="14" fill="${C.ink}"/><path d="M60 114c18 30 62 30 80 0" stroke="${C.ink}" stroke-width="10" stroke-linecap="round" fill="none"/><circle cx="56" cy="118" r="10" fill="${C.coral}" opacity=".45"/><circle cx="144" cy="118" r="10" fill="${C.coral}" opacity=".45"/>`,
  },
  {
    id: 'flame',
    label: 'Flame',
    art: `<path d="M100 186c-44 0-66-30-62-66 4-32 28-48 32-80 20 16 28 34 26 52 12-12 16-28 14-42 36 26 56 58 52 86-4 30-28 50-62 50z" fill="${C.coral}"/><path d="M102 180c-22 0-34-14-32-32 2-16 14-24 18-40 12 10 16 20 14 30 8-6 12-14 12-22 16 14 24 30 22 42-2 14-14 22-34 22z" fill="${C.sun}"/>`,
  },
  {
    id: 'shades',
    label: 'Shades',
    art: `<rect x="14" y="70" width="172" height="14" rx="7" fill="${C.ink}"/><path d="M24 80h70v20c0 18-14 32-32 32h-6c-18 0-32-14-32-32z" fill="${C.ink}"/><path d="M106 80h70v20c0 18-14 32-32 32h-6c-18 0-32-14-32-32z" fill="${C.ink}"/><path d="M40 92l16-8M122 92l16-8" stroke="${C.white}" stroke-width="6" stroke-linecap="round" opacity=".8"/>`,
  },
  {
    id: 'bow',
    label: 'Bow',
    art: `<path d="M94 108 72 168l18-6 12 16 8-66z" fill="#E0638F"/><path d="M106 108l22 60-18-6-12 16-8-66z" fill="#E0638F"/><path d="M100 100C70 58 28 52 24 80s8 52 76 20z" fill="${C.pink}"/><path d="M100 100c30-42 72-48 76-20s-8 52-76 20z" fill="${C.pink}"/><circle cx="100" cy="100" r="16" fill="#E0638F"/>`,
  },
  {
    id: 'butterfly',
    label: 'Butterfly',
    art: `<ellipse cx="62" cy="74" rx="44" ry="40" fill="${C.lilac}"/><ellipse cx="138" cy="74" rx="44" ry="40" fill="${C.lilac}"/><ellipse cx="70" cy="136" rx="30" ry="28" fill="${C.pink}"/><ellipse cx="130" cy="136" rx="30" ry="28" fill="${C.pink}"/><circle cx="60" cy="72" r="14" fill="${C.white}" opacity=".6"/><circle cx="140" cy="72" r="14" fill="${C.white}" opacity=".6"/><rect x="92" y="54" width="16" height="104" rx="8" fill="${C.ink}"/><path d="M96 56 82 28M104 56l14-28" stroke="${C.ink}" stroke-width="5" stroke-linecap="round"/>`,
  },
  {
    id: 'arrow',
    label: 'Arrow',
    art: `<path d="M30 160c20-70 70-100 124-104" stroke="${C.blue}" stroke-width="14" stroke-linecap="round" fill="none"/><path d="M136 30l38 26-34 30" stroke="${C.blue}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  },
  {
    id: 'love',
    label: 'Love',
    art: `<rect x="16" y="58" width="168" height="84" rx="42" fill="${C.coral}"/><text x="100" y="118" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="700" font-size="52" fill="${C.white}">love</text>`,
  },
  {
    id: 'camera',
    label: 'Camera',
    art: `<rect x="20" y="58" width="160" height="110" rx="22" fill="${C.blue}"/><path d="M68 58l12-22h40l12 22z" fill="${C.blue}"/><circle cx="100" cy="114" r="38" fill="${C.white}"/><circle cx="100" cy="114" r="26" fill="${C.ink}"/><circle cx="90" cy="104" r="7" fill="${C.white}"/><circle cx="154" cy="80" r="7" fill="${C.sun}"/>`,
  },
]

const FILTER = `<filter id="die" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feMorphology in="SourceAlpha" operator="dilate" radius="7" result="d"/><feFlood flood-color="#fff"/><feComposite in2="d" operator="in" result="w"/><feGaussianBlur in="d" stdDeviation="4"/><feOffset dy="3" result="b"/><feFlood flood-color="#161A2E" flood-opacity=".25"/><feComposite in2="b" operator="in" result="sh"/><feMerge><feMergeNode in="sh"/><feMergeNode in="w"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`

export const STICKERS = ART.map((s) => ({
  id: s.id,
  label: s.label,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 200 200"><defs>${FILTER}</defs><g filter="url(#die)">${s.art}</g></svg>`,
}))

export const STICKER_BY_ID = Object.fromEntries(STICKERS.map((s) => [s.id, s]))

export const stickerUrl = (id: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(STICKER_BY_ID[id]?.svg ?? '')}`

const cache = new Map<string, Promise<HTMLImageElement>>()
export function loadSticker(id: string): Promise<HTMLImageElement> {
  let p = cache.get(id)
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = stickerUrl(id)
    })
    cache.set(id, p)
  }
  return p
}

export const EMOJI = [
  '😍', '😂', '🥰', '😎', '🤩', '😜', '🥳', '😇', '🤗', '😴', '🙈', '👀',
  '❤️', '💖', '💯', '✨', '🔥', '⭐', '🌈', '☀️', '🌙', '⚡', '💫', '🎉',
  '🌸', '🌷', '🌻', '🍀', '🍓', '🍑', '🍦', '☕', '🍰', '🎂', '🎈', '🎁',
  '🐱', '🐶', '🐰', '🦋', '🐣', '🦄', '👑', '💄', '🕶️', '📸', '🎧', '✌️',
]
export const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'
