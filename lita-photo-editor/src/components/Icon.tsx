import type { ReactNode, SVGProps } from 'react'

const P: Record<string, string> = {
  crop: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14',
  adjust: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1',
  filters: '',
  portrait: '',
  ai: 'M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9zM18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
  text: 'M5 7V4.5h14V7M12 4.5v15M9 19.5h6',
  stickers: 'M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6.5L13.5 20H7a3 3 0 0 1-3-3zM13.5 20v-3.5a3 3 0 0 1 3-3H20M8.5 12.5c.9 1 2 1.5 3.2 1.4',
  collage: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 3v18M11 13h10',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  compare: 'M12 2v20M10 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h5M14 5h5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  image: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM21 15l-5-5L6 20',
  camera: 'M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  rotl: 'M3 4v5h5M3.6 9a9 9 0 1 1 2 9.4',
  rotr: 'M21 4v5h-5M20.4 9a9 9 0 1 0-2 9.4',
  fliph: 'M12 3v18M8 7l-5 5 5 5zM16 7l5 5-5 5z',
  flipv: 'M3 12h18M7 8l5-5 5 5zM7 16l5 5 5-5z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  copy: 'M10 8h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM15 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h4',
  plus: 'M12 5v14M5 12h14',
  back: 'M19 12H5M11 6l-6 6 6 6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  alignl: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  alignc: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  alignr: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  reset: 'M3 4v5h5M3.6 9a9 9 0 1 1 2 9.4',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  swap: 'M7 7h13M16 3l4 4-4 4M17 17H4M8 13l-4 4 4 4',
  brush: 'M18.4 2.6a2 2 0 0 1 2.9 2.8L12 14.7 9.3 12zM9 13.2c-2 0-3.5 1.6-3.5 3.5 0 1.3-1 2.3-2.5 2.3 1 1.4 2.8 2 4.6 2 2.7 0 4.6-2 4.6-4.6',
  eraser: 'M8 20h12M4.7 13.3l8.6-8.6a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L11 19H7.4z',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  palette: '',
  cutout: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7.5 17.5c.6-2 2.4-3.2 4.5-3.2s3.9 1.2 4.5 3.2',
  drop: 'M12 3.5s6 6.3 6 10.7a6 6 0 0 1-12 0c0-4.4 6-10.7 6-10.7zM9 14.5a3 3 0 0 0 3 3',
  info: 'M12 8h.01M11 12h1v5h1',
  alert: 'M12 8v5M12 16.5h.01',
}

const EXTRA: Record<string, ReactNode> = {
  adjust: (
    <>
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  filters: (
    <>
      <circle cx="12" cy="8.5" r="5" />
      <circle cx="8.5" cy="14.5" r="5" />
      <circle cx="15.5" cy="14.5" r="5" />
    </>
  ),
  portrait: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 10h.01M15 10h.01M8.5 14.5c1.9 2 5.1 2 7 0" />
    </>
  ),
  image: <circle cx="9" cy="9.5" r="1.8" />,
  camera: <circle cx="12" cy="13" r="3.5" />,
  palette: (
    <>
      <path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-1 2-2 0-1.3-1-1.6-1-2.7 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z" />
      <circle cx="7.5" cy="11" r="1" />
      <circle cx="10.5" cy="7" r="1" />
      <circle cx="15.5" cy="7.5" r="1" />
    </>
  ),
  info: <circle cx="12" cy="12" r="9" />,
  alert: <circle cx="12" cy="12" r="9" />,
}

export type IconName = keyof typeof P

export function Icon({ name, size = 22, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {P[name] ? <path d={P[name]} /> : null}
      {EXTRA[name]}
    </svg>
  )
}
