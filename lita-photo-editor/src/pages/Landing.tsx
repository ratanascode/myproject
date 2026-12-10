import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BeforeAfter, type Look } from '../components/BeforeAfter'
import { Logo } from '../components/Logo'
import { FILTER_BY_ID } from '../engine/filters'
import { sharedRenderer, ZERO_ADJUST } from '../engine/gl'
import { createCanvas, ctx2d } from '../engine/image'
import { SiteFooter } from './SiteFooter'

const LOOKS: Array<{ name: string; look: Look }> = [
  { name: 'Peach', look: { filterId: 'peach', amount: 1, adjust: { brightness: 6, warmth: 6 } } },
  { name: 'Golden', look: { filterId: 'golden', amount: 0.9 } },
  { name: 'Cinema', look: { filterId: 'cinema', amount: 1 } },
  { name: 'Film 400', look: { filterId: 'film400', amount: 1 } },
  { name: 'Noir', look: { filterId: 'noir', amount: 1 } },
]

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = reject
    i.src = src
  })
}

/** Render a sample photo through a filter once, for the static feature visuals. */
function useRendered(src: string, filters: string[], size = 360) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = filters.join(',')
  useEffect(() => {
    let alive = true
    loadImage(src).then((img) => {
      if (!alive) return
      try {
        const s = Math.min(1, size / Math.max(img.width, img.height))
        const tmp = createCanvas(img.width * s, img.height * s)
        ctx2d(tmp).drawImage(img, 0, 0, tmp.width, tmp.height)
        const r = sharedRenderer()
        r.setSource(tmp)
        const out: Record<string, string> = {}
        const copy = createCanvas(tmp.width, tmp.height)
        const c = ctx2d(copy)
        for (const id of key.split(',')) {
          r.render({ adjust: ZERO_ADJUST, filter: FILTER_BY_ID[id] ?? null, amount: 1 })
          c.clearRect(0, 0, copy.width, copy.height)
          c.drawImage(r.canvas, 0, 0)
          out[id] = copy.toDataURL('image/jpeg', 0.86)
        }
        setUrls(out)
      } catch {
        setUrls(Object.fromEntries(key.split(',').map((id) => [id, src])))
      }
    })
    return () => {
      alive = false
    }
  }, [src, key, size])
  return urls
}

function Feature({ title, body, to, visual, flip = false, tint = false }: { title: string; body: string; to: string; visual: ReactNode; flip?: boolean; tint?: boolean }) {
  return (
    <section className={tint ? 'bg-mist' : ''}>
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-5 py-16 md:grid-cols-2 md:gap-16 md:px-8 md:py-24">
        <div className={`min-w-0 ${flip ? 'md:order-2' : ''}`}>{visual}</div>
        <div className="min-w-0 max-w-[34rem]">
          <h2 className="font-display text-[32px] font-extrabold leading-[1.05] tracking-[-0.025em] md:text-[44px]">{title}</h2>
          <p className="mt-4 text-lg leading-relaxed text-ink-2">{body}</p>
          <Link to={to} className="btn-primary mt-7 px-6">
            Try now
          </Link>
        </div>
      </div>
    </section>
  )
}

function PortraitVisual() {
  const r = useRendered('/samples/portrait.jpg', ['peach'], 560)
  return (
    <div className="relative mx-auto w-full max-w-md">
      <img src={r.peach ?? '/samples/portrait.jpg'} alt="Portrait being retouched in Lita" className="aspect-square w-full rounded-[28px] object-cover" />
      <div className="relative -mt-10 mx-4 rounded-2xl bg-paper p-4 shadow-[0_8px_30px_rgb(22_26_46/0.14)] sm:absolute sm:-bottom-5 sm:right-4 sm:left-auto sm:m-0 sm:w-64">
        {[
          ['Smooth skin', 60],
          ['Brighten eyes', 35],
          ['Slim face', 20],
        ].map(([label, v]) => (
          <div key={label} className="py-1">
            <div className="flex justify-between text-xs font-medium">
              <span>{label}</span>
              <span className="tabular-nums text-ink-2">{v}</span>
            </div>
            <div className="mt-1.5 h-1 rounded-full bg-line">
              <div className="relative h-1 rounded-full bg-lita" style={{ width: `${v}%` }}>
                <span className="absolute -right-2 -top-1.5 size-4 rounded-full border-2 border-lita bg-paper" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

const STRIP = ['none', 'honey', 'lagoon', 'retro', 'silver', 'velvet']
function FiltersVisual() {
  const r = useRendered('/samples/coffee.jpg', STRIP, 320)
  return (
    <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
      {STRIP.map((id) => (
        <figure key={id}>
          <img src={r[id] ?? '/samples/coffee.jpg'} alt="" className="aspect-[4/5] w-full rounded-2xl object-cover" />
          <figcaption className="mt-1.5 text-center text-sm font-medium text-ink-2">{FILTER_BY_ID[id].name}</figcaption>
        </figure>
      ))}
    </div>
  )
}

function AiVisual() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <img src="/samples/cat.jpg" alt="Cat photo ready for AI editing" className="aspect-[4/3] w-full rounded-[28px] object-cover" />
      <div className="mt-3 flex flex-wrap gap-1.5 sm:absolute sm:-bottom-5 sm:left-4 sm:right-4 sm:mt-0">
        {['Remove background', 'Erase object', 'Extend', 'Art styles', 'Color match'].map((t) => (
          <span key={t} className="rounded-pill bg-paper px-3 py-1.5 text-xs font-semibold shadow-[0_4px_14px_rgb(22_26_46/0.12)]">
            {t}
          </span>
        ))}
      </div>
    </div>
  )
}

function CollageVisual() {
  const r = useRendered('/samples/coffee.jpg', ['golden'], 480)
  const c = useRendered('/samples/cat.jpg', ['peach'], 480)
  return (
    <div className="mx-auto grid aspect-[4/5] w-full max-w-sm grid-cols-2 grid-rows-[3fr_2fr] gap-2.5 rounded-[28px] bg-sun-soft p-3.5">
      <img src="/samples/portrait.jpg" alt="" className="col-span-2 size-full rounded-2xl object-cover" />
      <img src={r.golden ?? '/samples/coffee.jpg'} alt="" className="size-full rounded-2xl object-cover" />
      <img src={c.peach ?? '/samples/cat.jpg'} alt="" className="size-full rounded-2xl object-cover" />
    </div>
  )
}

export function Landing() {
  const [look, setLook] = useState(0)
  useEffect(() => {
    document.title = 'Lita Photo Editor — free photo editing in your browser'
  }, [])
  return (
    <div className="min-h-dvh bg-paper">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 md:px-8">
        <Logo />
        <Link to="/editor" className="btn-quiet min-h-10 px-4 text-sm">
          Open editor
        </Link>
      </header>

      <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-5 pb-16 pt-6 md:grid-cols-[1.05fr_1fr] md:gap-14 md:px-8 md:pb-24 md:pt-12">
        <div className="min-w-0">
          <h1 className="font-display text-[42px] font-extrabold leading-[1.0] tracking-[-0.035em] sm:text-[56px] lg:text-[72px]">
            Turn the photo you took into the one you meant.
          </h1>
          <p className="mt-5 max-w-[32rem] text-lg leading-relaxed text-ink-2">
            Lita is a free photo editor that works right in your browser. Retouch portraits, try 25 filters, swap backgrounds with AI and make
            collages, with no account and nothing to install.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/editor" className="btn-primary min-h-12 px-7 text-base">
              Start editing
            </Link>
            <Link to="/editor?tool=collage" className="btn-ghost min-h-12 px-5 text-base">
              Make a collage
            </Link>
          </div>
        </div>
        <div className="min-w-0">
          <BeforeAfter src="/samples/portrait.jpg" alt="Sample portrait before editing" look={LOOKS[look].look} />
          <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar" role="radiogroup" aria-label="Try a look">
            {LOOKS.map((l, i) => (
              <button key={l.name} role="radio" aria-checked={i === look} className="chip" onClick={() => setLook(i)}>
                {l.name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-ink-3">Drag the handle to compare. Tap a look to try it on.</p>
        </div>
      </section>

      <Feature
        tint
        title="Retouch faces, keep the person."
        body="Lita finds faces on its own, then smooths skin, whitens teeth, brightens eyes and slims the jawline. Every effect has its own slider, so the result still looks like you."
        to="/editor?tool=portrait"
        visual={<PortraitVisual />}
      />
      <Feature
        flip
        title="25 filters, each with a strength dial."
        body="Warm film tones, clean daylight, moody black and white. Pick a look, then pull the slider back until it feels right."
        to="/editor?tool=filters"
        visual={<FiltersVisual />}
      />
      <Feature
        tint
        title="Fix the shot you almost deleted."
        body="Remove or replace the background, brush away a stranger, extend a photo to fit a new size, or repaint it as anime, oil paint or watercolor. You can even borrow the colors of a photo you love."
        to="/editor?tool=ai"
        visual={<AiVisual />}
      />
      <Feature
        flip
        title="Put the whole day in one frame."
        body="Choose 2 to 6 photos and a layout, then tune the border, spacing and corners. Save it, or keep editing it like any other photo."
        to="/editor?tool=collage"
        visual={<CollageVisual />}
      />

      <section className="mx-auto max-w-6xl px-5 pb-20 md:px-8">
        <div className="flex flex-col items-start gap-5 rounded-[28px] bg-lita px-6 py-10 text-white md:flex-row md:items-center md:justify-between md:px-12">
          <div>
            <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em] md:text-4xl">Your next photo is one tap away.</h2>
            <p className="mt-2 text-white/80">Free, private and fast. Edits happen on your device.</p>
          </div>
          <Link to="/editor" className="btn min-h-12 bg-paper px-7 text-base text-lita-dark hover:bg-sun-soft">
            Start editing
          </Link>
        </div>
      </section>

      <SiteFooter />
    </div>
  )
}
