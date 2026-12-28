import { useSyncExternalStore } from 'react';

// Listeners for changes to what a learner has done (stars, runs, the last case), so a signed-in
// profile can follow them and open pages can show them. Kept apart from the stores themselves to
// avoid import cycles.
type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;

export function onChange(f: Listener): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function notifyChange(): void {
  version++;
  for (const f of listeners) f();
}

/** A number that moves whenever stars, runs or the last case change: a dependency for re-reading them. */
export function useStoreVersion(): number {
  return useSyncExternalStore(onChange, () => version);
}
