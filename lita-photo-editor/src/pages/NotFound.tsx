import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'

export function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper p-6 text-center">
      <div className="flex flex-col items-center gap-4">
        <Logo />
        <h1 className="font-display text-3xl font-extrabold">This page doesn’t exist</h1>
        <p className="text-ink-2">The link may be old or mistyped.</p>
        <Link to="/" className="btn-primary">
          Go to the home page
        </Link>
      </div>
    </div>
  )
}
