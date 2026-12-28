import { notifyChange } from './store';

// Stars per case. Kept on the device and, for a signed-in learner, in their profile (profileSync.ts).
const KEY = 'rootcause.progress.v1';

export type Progress = Record<string, number>;

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Progress) : {};
  } catch {
    return {};
  }
}

/**
 * Records stars for a case, keeping the best, and returns the progress now stored. Reads the store
 * afresh, since a profile can have changed it since the page opened.
 */
export function awardStars(id: string, stars: number): Progress {
  const now = loadProgress();
  if ((now[id] ?? 0) >= stars) return now;
  const next = { ...now, [id]: stars };
  saveProgress(next);
  return next;
}

export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage can be unavailable (private mode); progress then lasts for the session only.
  }
  notifyChange();
}
