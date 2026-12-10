import { useEffect, type ReactNode } from 'react'
import { Logo } from '../components/Logo'
import { SiteFooter } from './SiteFooter'

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} — Lita Photo Editor`
    window.scrollTo(0, 0)
  }, [title])
  return (
    <div className="min-h-dvh bg-paper">
      <header className="mx-auto flex h-16 max-w-3xl items-center px-5">
        <Logo />
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-20 pt-6">
        <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em]">{title}</h1>
        <p className="mt-2 text-sm text-ink-3">Last updated December 10, 2026</p>
        <div className="mt-8 flex max-w-[68ch] flex-col gap-4 leading-relaxed text-ink-2 [&_h2]:mt-6 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink">
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

export function Privacy() {
  return (
    <LegalPage title="Privacy">
      <p>Lita is built so your photos stay with you. This page explains what happens to them.</p>
      <h2>Photos you edit</h2>
      <p>
        Cropping, adjustments, filters, text, stickers, collages, portrait retouching, background removal and color match all run inside your
        browser. Those photos are never uploaded to us. The first time you remove a background, your browser downloads the AI model from IMG.LY’s
        content network. Only the model is downloaded; your photo isn’t sent anywhere.
      </p>
      <h2>Online AI tools</h2>
      <p>
        Object removal, photo extension and AI art styles need more computing power than a phone has. When you use one of them, the photo (and the
        area you brushed, if any) is sent over an encrypted connection to our server, which passes it to our AI processing provider, fal.ai, and
        returns the result. We don’t keep these photos after the result is sent back. The provider may keep them for a short time under its own
        policy to run the service. Lita asks you before a photo first leaves your device, and marks these tools as Online.
      </p>
      <h2>Accounts and tracking</h2>
      <p>Lita has no accounts. We don’t sell personal data or use advertising trackers.</p>
      <h2>Contact</h2>
      <p>Questions about privacy? Write to the address listed on our support page.</p>
    </LegalPage>
  )
}

export function Terms() {
  return (
    <LegalPage title="Terms of use">
      <p>By using Lita you agree to these terms. If you don’t agree, please don’t use the service.</p>
      <h2>Your photos</h2>
      <p>
        You keep all rights to the photos you edit and create. Only edit photos you have the right to use, and don’t use Lita to create content that is
        illegal, harasses people, or shows someone in a way they haven’t agreed to.
      </p>
      <h2>AI results</h2>
      <p>AI tools can make mistakes. Check results before you share them, and don’t use them to mislead people about what really happened.</p>
      <h2>The service</h2>
      <p>
        Lita is provided as it is, without warranties. We may change or stop features at any time. To the extent the law allows, we aren’t liable for
        lost photos or other damages from using the service, so keep copies of photos that matter to you.
      </p>
      <h2>Changes</h2>
      <p>We may update these terms. The date at the top shows when they last changed.</p>
    </LegalPage>
  )
}
