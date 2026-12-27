import type { Edge, Node } from '@xyflow/react';
import type { Diagnosis } from '../engine/diagnose';
import type { Sign, Strength } from '../engine/types';

export type VarRole = 'intervention' | 'target' | 'normal';

/** A card's label comes from the pack at render time, so it follows the language. */
export type VarNodeData = {
  role: VarRole;
  dir?: Sign;
};

export type VarNode = Node<VarNodeData, 'variable'>;

export type LinkData = {
  sign: Sign;
  strength: Strength;
  /** A new arrow whose direction the learner has not chosen yet; it is left out of the model. */
  pending?: boolean;
};

export type LinkEdge = Edge<LinkData, 'causal'>;

/** A run keeps only the diagnosis: its words are built at render time, in the current language. */
export interface RunState {
  diag: Diagnosis;
  /** Ripple step: variables whose distance from the intervention is <= step are shown. */
  step: number;
  maxStep: number;
  done: boolean;
}
