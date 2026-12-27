import { createContext, useContext } from 'react';
import type { Effect } from '../engine/types';

export interface LevelCtx {
  /** The effect badge a variable shows right now (null: nothing yet). */
  effectShown: (id: string) => Effect | null;
  isLinkActive: (id: string) => boolean;
  isFocusNode: (id: string) => boolean;
  isFocusLink: (id: string) => boolean;
  hasReverse: (from: string, to: string) => boolean;
  flipSign: (id: string) => void;
  cycleStrength: (id: string) => void;
  removeLink: (id: string) => void;
}

export const LevelContext = createContext<LevelCtx | null>(null);

export function useLevelCtx(): LevelCtx {
  const ctx = useContext(LevelContext);
  if (!ctx) throw new Error('LevelContext is missing');
  return ctx;
}
