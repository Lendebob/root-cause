import { linksReaching, normalizeLinks, simulate, type SimResult } from './simulate';
import { linkId, type CausalLink, type Effect, type ExpertLink, type Level, type Misconception, type Pack, type Sign } from './types';

/**
 * deep    right answer, right mechanism
 * shallow right answer, but a step of the mechanism is skipped (A->C instead of A->B->C)
 * lucky   right answer, wrong reason (another route, cancelling sign errors, a known misconception)
 * wrong   wrong answer
 */
export type Verdict = 'deep' | 'shallow' | 'lucky' | 'wrong';

export interface TargetResult {
  var: string;
  expected: 'up' | 'down';
  got: Effect;
  correct: boolean;
}

export type KeyStepStatus = 'ok' | 'wrong-sign' | 'shortcut' | 'missing';

export interface KeyStep {
  from: string;
  to: string;
  sign: Sign;
  status: KeyStepStatus;
}

export interface Diagnosis {
  verdict: Verdict;
  answerCorrect: boolean;
  targets: TargetResult[];
  keySteps: KeyStep[];
  /** Learner links that compress part of the key path with the right overall sign. */
  shortcuts: CausalLink[];
  /** Learner links that compress part of the key path with the wrong sign. */
  badShortcuts: CausalLink[];
  /** Learner links that exist in reality with the opposite sign. */
  wrongSign: CausalLink[];
  /** Learner links that are not in the expert model but carry the effect to a target. */
  extra: CausalLink[];
  misconceptions: Misconception[];
  /** Links that carry the intervention's effect to a target in the learner's model. */
  carrying: Set<string>;
  learnerSim: SimResult;
  expertSim: SimResult;
}

export function levelExpertLinks(pack: Pack, level: Level): ExpertLink[] {
  const vars = new Set(level.vars);
  return pack.links.filter((l) => vars.has(l.from) && vars.has(l.to));
}

export function diagnose(pack: Pack, level: Level, learnerInput: CausalLink[]): Diagnosis {
  const expert = levelExpertLinks(pack, level);
  const expertById = new Map(expert.map((l) => [linkId(l.from, l.to), l]));
  const learner = normalizeLinks(learnerInput);
  const learnerById = new Map(learner.map((l) => [linkId(l.from, l.to), l]));

  const learnerSim = simulate(learner, level.intervention);
  const expertSim = simulate(expert, level.intervention);

  const targets: TargetResult[] = level.targets.map((t) => {
    const got = learnerSim.effects[t.var] ?? 'none';
    return { var: t.var, expected: t.expect, got, correct: got === t.expect };
  });
  const answerCorrect = targets.every((t) => t.correct);

  // The key path and the sign of each of its expert links.
  const kp = level.keyPath;
  const keySigns: Sign[] = kp.slice(0, -1).map((from, i) => expertById.get(linkId(from, kp[i + 1]))?.sign ?? 1);
  const position = new Map(kp.map((v, i) => [v, i]));
  const segmentSign = (a: number, b: number): Sign => (keySigns.slice(a, b).reduce<number>((p, s) => p * s, 1) > 0 ? 1 : -1);

  const shortcuts: CausalLink[] = [];
  const badShortcuts: CausalLink[] = [];
  for (const l of learner) {
    const a = position.get(l.from);
    const b = position.get(l.to);
    if (a === undefined || b === undefined || b - a < 2) continue;
    if (expertById.has(linkId(l.from, l.to))) continue; // a real link, not a compression
    (l.sign === segmentSign(a, b) ? shortcuts : badShortcuts).push(l);
  }

  const keySteps: KeyStep[] = kp.slice(0, -1).map((from, i) => {
    const to = kp[i + 1];
    const sign = keySigns[i];
    const mine = learnerById.get(linkId(from, to));
    if (mine) return { from, to, sign, status: mine.sign === sign ? 'ok' : 'wrong-sign' };
    const covered = shortcuts.some((s) => position.get(s.from)! <= i && position.get(s.to)! >= i + 1);
    return { from, to, sign, status: covered ? 'shortcut' : 'missing' };
  });

  const carrying = linksReaching(learnerSim, level.targets.map((t) => t.var));
  const isCarrying = (l: CausalLink) => carrying.has(linkId(l.from, l.to));

  const wrongSign = learner.filter((l) => {
    const e = expertById.get(linkId(l.from, l.to));
    return e !== undefined && e.sign !== l.sign;
  });
  const extra = learner.filter(
    (l) => !expertById.has(linkId(l.from, l.to)) && isCarrying(l) && !shortcuts.includes(l) && !badShortcuts.includes(l),
  );

  const levelVars = new Set(level.vars);
  const misconceptions = pack.misconceptions.filter((m) => {
    if (!levelVars.has(m.match.from) || !levelVars.has(m.match.to)) return false;
    const mine = learnerById.get(linkId(m.match.from, m.match.to));
    if (!mine || mine.sign !== m.match.sign) return false;
    return (m.when ?? 'any') === 'any' || !answerCorrect;
  });

  let verdict: Verdict;
  if (!answerCorrect) {
    verdict = 'wrong';
  } else {
    const keyComplete = keySteps.every((s) => s.status === 'ok');
    const keyCovered = keySteps.every((s) => s.status === 'ok' || s.status === 'shortcut');
    const wrongReasonCarried = wrongSign.some(isCarrying) || badShortcuts.some(isCarrying);
    if (misconceptions.length > 0 || wrongReasonCarried || !keyCovered) verdict = 'lucky';
    else if (keyComplete) verdict = 'deep';
    else verdict = 'shallow';
  }

  return {
    verdict,
    answerCorrect,
    targets,
    keySteps,
    shortcuts,
    badShortcuts,
    wrongSign,
    extra,
    misconceptions,
    carrying,
    learnerSim,
    expertSim,
  };
}

/** The intended solution of a level: its key path with expert signs and default strength. */
export function keyPathSolution(pack: Pack, level: Level): CausalLink[] {
  const expert = new Map(pack.links.map((l) => [linkId(l.from, l.to), l]));
  return level.keyPath.slice(0, -1).map((from, i) => {
    const to = level.keyPath[i + 1];
    return { from, to, sign: expert.get(linkId(from, to))?.sign ?? 1 };
  });
}
