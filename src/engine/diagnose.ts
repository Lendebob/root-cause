import { findLoops, type FeedbackLoop } from './loops';
import { linksReaching, normalizeLinks, simulate, type SimResult } from './simulate';
import { linkId, type CausalLink, type Effect, type ExpertLink, type Level, type Misconception, type Pack, type Sign } from './types';

/**
 * deep    right answer, right mechanism
 * shallow right answer, but a step of the mechanism is skipped (A->C instead of A->B->C)
 * lucky   right answer, wrong reason (another route, cancelling sign errors, a known misconception)
 * wrong   wrong answer
 * A case's feedback loop is a bonus on top of the verdict: see `loopStatus`.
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
  /** For a 'shortcut' step: the learner link that jumps over it. */
  via?: CausalLink;
}

/** ok: the loop is in the model. shortcut: it is, but a step is skipped. wrong: a sign in it is wrong. missing: it is not there. */
export type LoopStatus = 'ok' | 'shortcut' | 'wrong' | 'missing';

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
  /** Steps of the case's feedback loop; empty when the case has none. */
  loopSteps: KeyStep[];
  /** Learner links that compress part of the loop with the right overall sign. */
  loopShortcuts: CausalLink[];
  /** null when the case has no loop. */
  loopStatus: LoopStatus | null;
  /** Learner links that give the loop a wrong sign: wrong-sign steps and shortcuts with the wrong overall sign. */
  loopWrong: CausalLink[];
  /** The learner's own loop that shares the most variables (at least two) with the case's loop. */
  learnerLoop: FeedbackLoop | null;
  learnerSim: SimResult;
  expertSim: SimResult;
}

interface ChainCheck {
  steps: KeyStep[];
  shortcuts: CausalLink[];
  badShortcuts: CausalLink[];
}

/**
 * Compares the learner's links with a chain of expert links: the key path, or a loop (cyclic, so its
 * last variable leads back to the first). A learner link that jumps over part of the chain is a shortcut
 * if its sign equals the product of the signs it jumps over, and a bad shortcut if it does not.
 */
function checkChain(
  vars: string[],
  cyclic: boolean,
  expertById: Map<string, ExpertLink>,
  expertNet: (from: string, to: string) => Effect,
  learner: CausalLink[],
  learnerById: Map<string, CausalLink>,
): ChainCheck {
  const n = vars.length;
  const next = (i: number) => (i + 1) % n;
  const stepCount = cyclic ? n : n - 1;
  const signs: Sign[] = Array.from({ length: stepCount }, (_, i) => expertById.get(linkId(vars[i], vars[next(i)]))?.sign ?? 1);
  const index = new Map(vars.map((v, i) => [v, i]));
  /** The chain steps a link from position a to position b jumps over; empty for a single step or a backward link. */
  const jumped = (a: number, b: number): number[] => {
    const distance = cyclic ? (b - a + n) % n : b - a;
    return distance < 2 ? [] : Array.from({ length: distance }, (_, k) => (a + k) % n);
  };

  const shortcuts: { link: CausalLink; steps: number[] }[] = [];
  const badShortcuts: CausalLink[] = [];
  for (const l of learner) {
    const a = index.get(l.from);
    const b = index.get(l.to);
    if (a === undefined || b === undefined) continue;
    const steps = jumped(a, b);
    if (steps.length === 0) continue;
    const sign = steps.reduce<number>((p, i) => p * signs[i], 1) > 0 ? 1 : -1;
    // A link along a real expert link is that link, not a compression. Unless its sign is the
    // opposite one and sums up the whole chain: "more algae, less oxygen" is true overall,
    // because decomposition outweighs photosynthesis.
    const direct = expertById.get(linkId(l.from, l.to));
    if (direct && (direct.sign === l.sign || l.sign !== sign || expertNet(l.from, l.to) !== (sign > 0 ? 'up' : 'down'))) {
      continue;
    }
    if (l.sign === sign) shortcuts.push({ link: l, steps });
    else badShortcuts.push(l);
  }

  const steps = signs.map((sign, i): KeyStep => {
    const from = vars[i];
    const to = vars[next(i)];
    const mine = learnerById.get(linkId(from, to));
    if (mine) return { from, to, sign, status: mine.sign === sign ? 'ok' : 'wrong-sign' };
    const via = shortcuts.find((s) => s.steps.includes(i))?.link;
    return via ? { from, to, sign, status: 'shortcut', via } : { from, to, sign, status: 'missing' };
  });
  return { steps, shortcuts: shortcuts.map((s) => s.link), badShortcuts };
}

export function levelExpertLinks(pack: Pack, level: Level): ExpertLink[] {
  const vars = new Set(level.vars);
  return pack.links.filter((l) => vars.has(l.from) && vars.has(l.to));
}

/**
 * Whether a case needs the strength dots: only when its expert model pushes a target both ways, so
 * that which effect is stronger decides the answer. Elsewhere every arrow keeps the normal strength.
 */
export function needsStrength(pack: Pack, level: Level): boolean {
  const sim = simulate(levelExpertLinks(pack, level), level.intervention);
  return level.targets.some((t) => {
    const paths = sim.paths[t.var] ?? [];
    return paths.some((p) => p.value > 0) && paths.some((p) => p.value < 0);
  });
}

/** Stars for a run: 3 for the full solution, where a case with a feedback loop keeps its third star
 *  for the loop; one less after a revealed link; 1 for a right answer with the wrong reason. */
export function starsFor(level: Level, d: Diagnosis, revealed: boolean): number {
  if (d.verdict !== 'deep') return d.answerCorrect ? 1 : 0;
  const full = !level.loop || d.loopStatus === 'ok' ? 3 : 2;
  return Math.max(1, full - (revealed ? 1 : 0));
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

  // The expert model's net effect of one variable on another, for links that sum up a chain.
  const simFrom = new Map<string, SimResult>();
  const expertNet = (from: string, to: string): Effect => {
    let sim = simFrom.get(from);
    if (!sim) {
      sim = simulate(expert, { var: from, dir: 1 });
      simFrom.set(from, sim);
    }
    return sim.effects[to] ?? 'none';
  };

  const key = checkChain(level.keyPath, false, expertById, expertNet, learner, learnerById);
  const loop = level.loop
    ? checkChain(level.loop.vars, true, expertById, expertNet, learner, learnerById)
    : { steps: [], shortcuts: [], badShortcuts: [] };

  const carrying = linksReaching(learnerSim, level.targets.map((t) => t.var));
  const isCarrying = (l: CausalLink) => carrying.has(linkId(l.from, l.to));

  const compressions = new Set([...key.shortcuts, ...key.badShortcuts, ...loop.shortcuts, ...loop.badShortcuts]);
  const wrongSign = learner.filter((l) => {
    const e = expertById.get(linkId(l.from, l.to));
    return e !== undefined && e.sign !== l.sign && !compressions.has(l);
  });
  const extra = learner.filter((l) => !expertById.has(linkId(l.from, l.to)) && isCarrying(l) && !compressions.has(l));

  const levelVars = new Set(level.vars);
  const misconceptions = pack.misconceptions.filter((m) => {
    if (!levelVars.has(m.match.from) || !levelVars.has(m.match.to)) return false;
    const mine = learnerById.get(linkId(m.match.from, m.match.to));
    if (!mine || mine.sign !== m.match.sign) return false;
    // A 'wrong' misconception is a true link that only misleads when it leads to the wrong answer.
    return (m.when ?? 'any') === 'any' || (!answerCorrect && isCarrying(mine));
  });

  // Loops never change a qualitative answer (a simple path cannot come back to where it started),
  // so the case's loop is checked on its own: all its steps, with the right signs.
  const loopWrong = [
    ...loop.steps.filter((s) => s.status === 'wrong-sign').map((s) => learnerById.get(linkId(s.from, s.to))!),
    ...loop.badShortcuts,
  ];
  let loopStatus: LoopStatus | null = null;
  let learnerLoop: FeedbackLoop | null = null;
  if (level.loop) {
    if (loopWrong.length > 0) loopStatus = 'wrong';
    else if (loop.steps.every((s) => s.status === 'ok')) loopStatus = 'ok';
    else if (loop.steps.every((s) => s.status === 'ok' || s.status === 'shortcut')) loopStatus = 'shortcut';
    else loopStatus = 'missing';

    const wanted = new Set(level.loop.vars);
    let best = 1;
    for (const l of findLoops(learner)) {
      const shared = l.nodes.filter((v) => wanted.has(v)).length;
      if (shared > best) {
        best = shared;
        learnerLoop = l;
      }
    }
  }

  let verdict: Verdict;
  if (!answerCorrect) {
    verdict = 'wrong';
  } else {
    const keyComplete = key.steps.every((s) => s.status === 'ok');
    const keyCovered = key.steps.every((s) => s.status === 'ok' || s.status === 'shortcut');
    const wrongReasonCarried = wrongSign.some(isCarrying) || key.badShortcuts.some(isCarrying);
    // The loop never decides the verdict: a right chain solves the case, and the loop earns a bonus star.
    if (misconceptions.length > 0 || wrongReasonCarried || !keyCovered) verdict = 'lucky';
    else if (keyComplete) verdict = 'deep';
    else verdict = 'shallow';
  }

  return {
    verdict,
    answerCorrect,
    targets,
    keySteps: key.steps,
    shortcuts: key.shortcuts,
    badShortcuts: key.badShortcuts,
    wrongSign,
    extra,
    misconceptions,
    carrying,
    loopSteps: loop.steps,
    loopShortcuts: loop.shortcuts,
    loopStatus,
    loopWrong,
    learnerLoop,
    learnerSim,
    expertSim,
  };
}

/** The intended solution of a level: its key path and its loop, with expert signs and default strength. */
export function keyPathSolution(pack: Pack, level: Level): CausalLink[] {
  const expert = new Map(pack.links.map((l) => [linkId(l.from, l.to), l]));
  const kp = level.keyPath;
  const pairs: [string, string][] = kp.slice(0, -1).map((from, i) => [from, kp[i + 1]]);
  const loop = level.loop?.vars ?? [];
  loop.forEach((from, i) => pairs.push([from, loop[(i + 1) % loop.length]]));

  const byId = new Map<string, CausalLink>();
  for (const [from, to] of pairs) byId.set(linkId(from, to), { from, to, sign: expert.get(linkId(from, to))?.sign ?? 1 });
  return [...byId.values()];
}
