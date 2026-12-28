// Domain-agnostic data model. Nothing here knows about lakes, climate or markets:
// a subject is only data (a Pack), the engine only sees signed, weighted causal graphs.

/** +1: more of the cause means more of the effect. -1: more of the cause means less of the effect. */
export type Sign = 1 | -1;

/** 1 weak, 2 normal, 3 strong. Used to settle competing effects. */
export type Strength = 1 | 2 | 3;

export const DEFAULT_STRENGTH: Strength = 2;

export interface CausalLink {
  from: string;
  to: string;
  sign: Sign;
  strength?: Strength;
}

/** Expert links carry the explanation shown after a case is solved. */
export interface ExpertLink extends CausalLink {
  why: string;
}

export interface Variable {
  id: string;
  label: string;
  desc?: string;
}

export interface Intervention {
  var: string;
  dir: Sign;
}

/** What happens to a variable after the intervention. */
export type Effect = 'up' | 'down' | 'mixed' | 'none';

export interface Target {
  var: string;
  expect: 'up' | 'down';
}

/** R: reinforcing, a change comes back bigger. B: balancing, a change comes back smaller. */
export type LoopKind = 'R' | 'B';

/**
 * A feedback loop that is part of a case's mechanism, as variables in causal order:
 * each one changes the next, and the last one changes the first again.
 */
export interface LevelLoop {
  vars: string[];
  kind: LoopKind;
  /** Socratic question shown while the loop is still missing. */
  question?: string;
}

export interface Level {
  id: string;
  title: string;
  brief: string;
  question: string;
  /** Variables available in this case. The first-class ones are placed on the board at start. */
  vars: string[];
  intervention: Intervention;
  targets: Target[];
  /** The mechanism the learner must find, from the intervention to the main target. */
  keyPath: string[];
  /** A feedback loop the learner must also find. Loops never change a qualitative answer, so this is checked separately. */
  loop?: LevelLoop;
  hints: string[];
  /** What a teacher's task draws on. Built-in cases use their pack's sources. */
  materials?: Source[];
}

/**
 * A known wrong idea, recognised by a link pattern in the learner's model.
 * `when: 'wrong'` is for links that are true in reality but become a misconception
 * only when they carry the effect to a wrong prediction (for example "algae make oxygen").
 */
export interface Misconception {
  id: string;
  name: string;
  match: { from: string; to: string; sign: Sign };
  when?: 'any' | 'wrong';
  feedback: string;
  question?: string;
}

export interface Source {
  title: string;
  url?: string;
  license?: string;
}

export interface Pack {
  id: string;
  mechanic: 'causal';
  title: string;
  /** The school subject the pack belongs to, such as "history"; a subject can hold several packs. */
  discipline: string;
  subject: string;
  audience: string;
  intro: string;
  accent?: string;
  sources: Source[];
  /** Books and links a teacher added to their own section; written by users, so linked with care. */
  materials?: Source[];
  variables: Variable[];
  links: ExpertLink[];
  levels: Level[];
  misconceptions: Misconception[];
}

export const linkId = (from: string, to: string) => `${from}->${to}`;
