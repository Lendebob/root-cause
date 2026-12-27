import { createContext, useContext } from 'react';
import type { Effect } from '../engine/types';

export interface LevelCtx {
  labelOf: (id: string) => string;
  descOf: (id: string) => string | undefined;
  /** The effect badge a variable shows right now (null: nothing yet). */
  effectShown: (id: string) => Effect | null;
  isLinkActive: (id: string) => boolean;
  isFocusNode: (id: string) => boolean;
  isFocusLink: (id: string) => boolean;
  /** Only cases where two effects compete show the strength dots. */
  showStrength: boolean;
  /** Asks again which way a new arrow works. */
  askSign: (id: string) => void;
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
