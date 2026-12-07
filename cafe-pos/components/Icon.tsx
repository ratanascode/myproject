const P: Record<string, string> = {
  dashboard: 'M4 13a8 8 0 0 1 16 0M12 13l4-4M3 17h18',
  pos: 'M6 3h12v18H6zM9 7h6M9 11h1M12 11h1M15 11h0M9 14h1M12 14h1M9 17h1M12 17h1M15 14v3',
  orders: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  tag: 'M3 12V4h8l10 10-8 8L3 12zM7.5 7.5h.01',
  cup: 'M6 8h10l-1 12H7L6 8zM5 8h12M9 4c0 1 1 1 1 2M13 4c0 1 1 1 1 2',
  table: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z',
  box: 'M12 3l8 4v10l-8 4-8-4V7l8-4zM4 7l8 4 8-4M12 11v10',
  staff: 'M4 4h16v16H4zM12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM7 18c1-3 3-4 5-4s4 1 5 4',
  clock: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5M17 14v3l2 1M17 22a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  wallet: 'M3 7h16v12H3zM3 7l12-3v3M15 13h4',
  chart: 'M4 20V14M9 20V10M14 20V6M19 20V3',
  safe: 'M4 4h16v16H4zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 9V7M12 17v-2M9 12H7M17 12h-2',
  phone: 'M7 2h10v20H7zM11 18h2',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L6 7.5 4 7l-1 3 2 1v2l-2 1 1 3 2-.5 1.5 1.5-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3-2-1v-2z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5L20 7',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5', print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', edit: 'M4 20h4L19 9l-4-4L4 16v4z',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  money: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6', piggy: 'M5 11a7 6 0 0 1 13-2h2v4l-2 1-1 3h-3v-2h-4v2H7l-1-3c-1-1-1-2-1-3zM15 10h.01',
  alert: 'M12 3l10 18H2L12 3zM12 10v5M12 18h.01', menu: 'M4 6h16M4 12h16M4 18h16', download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2zM10 21h4', send: 'M3 11l18-8-8 18-2-8-8-2z', back: 'M15 6l-6 6 6 6', refresh: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6',
};

export default function Icon({ name, size = 20, className = '' }: { name: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={P[name] || P.box} />
    </svg>
  );
}
