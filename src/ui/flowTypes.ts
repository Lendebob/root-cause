import type { Edge, Node } from '@xyflow/react';
import type { Diagnosis } from '../engine/diagnose';
import type { Feedback } from '../engine/feedback';
import type { Sign, Strength } from '../engine/types';

export type VarRole = 'intervention' | 'target' | 'normal';

export type VarNodeData = {
  label: string;
  desc?: string;
  role: VarRole;
  dir?: Sign;
};

export type VarNode = Node<VarNodeData, 'variable'>;

export type LinkData = {
  sign: Sign;
  strength: Strength;
};

export type LinkEdge = Edge<LinkData, 'causal'>;

export interface RunState {
  diag: Diagnosis;
  feedback: Feedback;
  /** Ripple step: variables whose distance from the intervention is <= step are shown. */
  step: number;
  maxStep: number;
  done: boolean;
}
