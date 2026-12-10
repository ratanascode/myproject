import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between md:px-8">
        <div className="flex flex-col gap-2">
          <Logo />
          <p className="text-sm text-ink-2">A free photo editor that runs in your browser.</p>
        </div>
        <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium" aria-label="Legal">
          <Link to="/privacy" className="py-2 hover:text-lita">
            Privacy
          </Link>
          <Link to="/terms" className="py-2 hover:text-lita">
            Terms
          </Link>
          <span className="text-ink-3">© {new Date().getFullYear()} Lita</span>
        </nav>
      </div>
    </footer>
  )
}
