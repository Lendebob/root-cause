import { useEffect, useRef, useSyncExternalStore } from 'react';

// What a teacher's editor keeps when they leave it: the fields typed so far, on this device until
// they publish, and an AI draft still being written, which is put into the form when they return.
// Keys name the editor: task:new/<section>, task:<id>, section:new, section:<id>.

const PREFIX = 'rootcause.draft.v1.';

export interface Kept<T> {
  fields: T;
  /** When it was last kept, in milliseconds. */
  at: number;
}

export function loadDraft<T>(key: string): Kept<T> | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as Kept<T> | null;
    return raw && typeof raw === 'object' && raw.fields && typeof raw.at === 'number' ? raw : null;
  } catch {
    return null;
  }
}

export function saveDraft<T>(key: string, fields: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ fields, at: Date.now() }));
  } catch {
    // Without storage (private mode, full) the form still works; it is just not kept.
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // Nothing kept, nothing to clear.
  }
}

/** Forgets every kept draft: on sign-out the device keeps nothing of the teacher's. */
export function clearDrafts(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {
    // As above.
  }
}

/**
 * Keeps `value` under `key` while it differs from `base` (what was loaded or last published), a
 * moment after each change and once more when the editor closes, so a quick switch loses nothing.
 */
export function useKeepDraft<T>(key: string, value: T, base: T): void {
  const latest = useRef({ key, value, base });
  useEffect(() => {
    latest.current = { key, value, base };
    const timer = window.setTimeout(() => keep(key, value, base), 400);
    return () => window.clearTimeout(timer);
  }, [key, value, base]);
  useEffect(() => () => keep(latest.current.key, latest.current.value, latest.current.base), []);
}

function keep<T>(key: string, value: T, base: T) {
  if (JSON.stringify(value) === JSON.stringify(base)) clearDraft(key);
  else saveDraft(key, value);
}

// ---- AI drafts that outlive the page that asked for them ----

export type JobState = 'busy' | 'done' | { error: string };

export interface Job {
  state: JobState;
  /** The parsed draft, until the editor has put it into the form. */
  result?: unknown;
}

const jobs = new Map<string, Job>();
const ideas = new Map<string, string>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

/** The AI job of one editor, read again whenever it changes. */
export function useJob(key: string): Job | undefined {
  return useSyncExternalStore(subscribe, () => jobs.get(key));
}

/** The idea typed for the AI in one editor, kept while the site is open. */
export const ideaOf = (key: string) => ideas.get(key) ?? '';
export const keepIdea = (key: string, idea: string) => void ideas.set(key, idea);

// A new section's topic goes on to its first task, so the teacher describes it once.
const starts = new Set<string>();

/** Gives another editor an idea; with `start`, that editor's AI begins as soon as it opens. */
export function handOff(key: string, idea: string, start: boolean): void {
  ideas.set(key, idea);
  if (start) starts.add(key);
  else starts.delete(key);
}

/** Whether this editor was asked to start its AI on opening. */
export const wantsStart = (key: string): boolean => starts.has(key);

/** The same, and forgets the wish: true once, then false. */
export const takeStart = (key: string): boolean => starts.delete(key);

/**
 * Asks the AI for an editor's draft. The request goes on when the editor closes; the draft waits
 * here until the editor, open again, takes it. Errors are kept as their code.
 */
export function runJob(key: string, work: () => Promise<unknown>, codeOf: (e: unknown) => string): void {
  if (jobs.get(key)?.state === 'busy') return;
  jobs.set(key, { state: 'busy' });
  notify();
  work().then(
    (result) => {
      jobs.set(key, { state: 'done', result });
      notify();
    },
    (e: unknown) => {
      jobs.set(key, { state: { error: codeOf(e) } });
      notify();
    },
  );
}

/** The finished draft, once: later calls get nothing, so it is never put into the form twice. */
export function takeResult(key: string): unknown {
  const job = jobs.get(key);
  if (!job || job.state !== 'done' || job.result === undefined) return undefined;
  jobs.set(key, { state: 'done' });
  notify();
  return job.result;
}
