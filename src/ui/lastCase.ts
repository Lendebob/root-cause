import { notifyChange } from './store';

// The case opened last, ours or a teacher's, so the Case tab can take a learner back to it.
const KEY = 'rootcause.last.v1';
const HREF = /^#\/(play\/[A-Za-z0-9_-]{1,40}\/\d{1,2}|task\/[A-Za-z0-9_-]{1,40})$/;

export const isCaseHref = (x: unknown): x is string => typeof x === 'string' && HREF.test(x);

export function lastCaseHref(): string | null {
  try {
    const x = localStorage.getItem(KEY);
    return isCaseHref(x) ? x : null;
  } catch {
    return null;
  }
}

export function saveLastCase(href: string): void {
  if (!isCaseHref(href) || href === lastCaseHref()) return;
  try {
    localStorage.setItem(KEY, href);
  } catch {
    // Without storage the Case tab opens the first case.
  }
  notifyChange();
}

export function clearLastCase(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
  notifyChange();
}
