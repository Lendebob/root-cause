import { useEffect, type RefObject } from 'react';

// After a move to another page, the page's heading takes the focus, so a screen reader announces the
// new page and the next Tab starts from it, and the tab's title follows the heading. On the first
// load the focus stays where the browser puts it.
let moves = 0;
let handled = 0;

/** Called by route.ts on every change of address. */
export function noteNavigation(): void {
  moves++;
}

export const pageTitle = (title?: string) => (title ? `${title} · Root Cause` : 'Root Cause');

/** For a page's h1 (give it tabIndex={-1}). */
export function usePageHeading(ref: RefObject<HTMLElement | null>, title?: string): void {
  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);
  useEffect(() => {
    if (moves > handled && ref.current) {
      handled = moves;
      ref.current.focus({ preventScroll: true });
    }
  });
}
