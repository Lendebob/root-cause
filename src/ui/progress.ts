// Progress stays in the browser: no accounts, no server, nothing about the learner leaves the device.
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

export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage can be unavailable (private mode); progress then lasts for the session only.
  }
}
