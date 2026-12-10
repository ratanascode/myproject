import { Link } from 'react-router-dom'

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#2D4BFF" />
      <path d="M22 16v26h20" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="44" cy="20" r="6" fill="#FFC233" />
    </svg>
  )
}

export function Logo({ to = '/', compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2 rounded-lg" aria-label="Lita Photo Editor home">
      <LogoMark size={compact ? 28 : 32} />
      {!compact && <span className="font-display text-[22px] font-extrabold tracking-[-0.02em] text-ink">Lita</span>}
    </Link>
  )
}
