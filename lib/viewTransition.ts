'use client';
/**
 * Card-to-page transitions. The clicked card is given the name "hero"; the page it opens has an element
 * with class "vt-hero", so the browser smoothly grows one into the other. Browsers without View
 * Transitions (or with reduced motion) simply open the page.
 */
type R = { push: (href: string) => void };
let done: (() => void) | null = null;

export function goWithTransition(router: R, href: string, from?: HTMLElement | null) {
  const d: any = typeof document !== 'undefined' ? document : null;
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!d?.startViewTransition || reduce) { router.push(href); return; }
  // only one element may carry the name at a time
  document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]').forEach((e) => { e.style.setProperty("view-transition-name", ''); });
  const page = document.querySelector<HTMLElement>('.vt-hero');
  if (page && from && !page.contains(from)) page.classList.add('vt-off');
  if (from) from.style.setProperty("view-transition-name", 'hero');
  try {
    const t = d.startViewTransition(() => new Promise<void>((res) => {
      if (from) from.style.setProperty("view-transition-name", '');
      done = res; router.push(href);
      // never keep the screen frozen: carry on after 700 ms even if the page is still loading
      setTimeout(() => { if (done === res) done = null; res(); }, 700);
    }));
    t.ready?.catch(() => {}); t.updateCallbackDone?.catch(() => {});
    t.finished?.catch(() => {}).finally(() => document.querySelectorAll('.vt-off').forEach((e) => e.classList.remove('vt-off')));
  } catch { router.push(href); }
}

/** Called by the app shell once the new page has rendered. */
export function pageShown() { const d = done; done = null; if (d) setTimeout(d, 0); }

/** Should a click be handled by us (plain left click), or left to the browser (new tab etc.)? */
export const plainClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
