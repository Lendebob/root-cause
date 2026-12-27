import { tEn, type MsgKey, type T } from '../i18n';
import { needsStrength, type Diagnosis, type Verdict } from './diagnose';
import { linkId, type Effect, type Level, type Misconception, type Pack } from './types';

// Feedback is built from templates that only know variable names, so every new pack gets verdicts
// and Socratic questions for free; a pack's misconception library adds the subject-specific
// explanations. Text uses **bold** markers for variable names. All wording comes from the message
// catalog `t`, so feedback is available in every language the UI has.

/** The bonus star of a solved case with a feedback loop. */
export interface Bonus {
  found: boolean;
  message: string;
  question?: string;
}

export interface Feedback {
  verdict: Verdict;
  title: string;
  message: string;
  question?: string;
  focusNodes: string[];
  focusLinks: string[];
  notes: string[];
  /** Only for a solved case that has a feedback loop. */
  bonus?: Bonus;
}

export const EFFECT_WORD: Record<Effect, MsgKey> = { up: 'eff.up', down: 'eff.down', mixed: 'eff.mixed', none: 'eff.none' };

export function buildFeedback(pack: Pack, level: Level, d: Diagnosis, t: T = tEn): Feedback {
  const label = (id: string) => pack.variables.find((v) => v.id === id)?.label ?? id;
  const b = (id: string) => `**${label(id)}**`;
  const ends = (l: { from: string; to: string }) => ({ from: b(l.from), to: b(l.to) });
  const arrow = (ids: string[]) => ids.map(b).join(' → ');
  const join = (...sentences: (string | false | undefined)[]) => sentences.filter(Boolean).join(t('sep.sentence'));
  const idOf = (l: { from: string; to: string }) => linkId(l.from, l.to);
  const carried = (l: { from: string; to: string }) => d.carrying.has(idOf(l));
  // Misconceptions are looked up in this pack, so their text follows the current language.
  const local = (m: Misconception) => pack.misconceptions.find((x) => x.id === m.id) ?? m;

  const misconception = d.misconceptions[0] && local(d.misconceptions[0]);
  // The first misconception gets the main message; other links outside the expert model get a note,
  // named after the misconception they match, if any.
  const notes = d.extra
    .filter((l) => !misconception || idOf(l) !== idOf(misconception.match))
    .map((l) => {
      const m = d.misconceptions.find((x) => idOf(x.match) === idOf(l));
      return m ? t('fb.note.misconception', { ...ends(l), name: local(m).name }) : t('fb.note.extra', ends(l));
    });
  const intervention = level.intervention.var;
  const mainTarget = level.keyPath[level.keyPath.length - 1];
  const loop = level.loop;
  const base = { focusNodes: [] as string[], focusLinks: [] as string[], notes };

  // The learner's sign is the wrong one, so reality is the opposite sign.
  const otherWay = (l: { from: string; to: string; sign: number }) =>
    t(l.sign > 0 ? 'fb.lucky.wrongNeg' : 'fb.lucky.wrongPos', ends(l));

  if (d.verdict === 'deep') {
    const found = d.loopStatus === 'ok';
    const loopText =
      loop && found && t(loop.kind === 'R' ? 'fb.deep.loopR' : 'fb.deep.loopB', { loop: arrow([...loop.vars, loop.vars[0]]) });
    const deep = {
      ...base,
      verdict: 'deep' as const,
      title: t('fb.deep.title'),
      message: join(t('fb.deep.message', { chain: arrow(level.keyPath) }), loopText),
    };
    if (!loop) return deep;
    if (found) return { ...deep, bonus: { found, message: t('fb.bonus.found') } };
    // The chain solves the case; the loop is left for the bonus star, with a pointer at what to fix.
    const wrongLink = d.loopWrong[0];
    if (wrongLink) {
      return {
        ...deep,
        focusLinks: d.loopWrong.map(idOf),
        bonus: { found, message: join(otherWay(wrongLink), t('fb.lucky.loopSign')), question: t('fb.q.sign', ends(wrongLink)) },
      };
    }
    const skipped = d.loopSteps.find((x) => x.status === 'shortcut')?.via;
    if (skipped) {
      return {
        ...deep,
        focusLinks: [idOf(skipped)],
        bonus: { found, message: t('fb.bonus.shortcut', ends(skipped)), question: t('fb.shallow.question', ends(skipped)) },
      };
    }
    const gap = d.loopSteps.find((x) => x.status === 'missing');
    return {
      ...deep,
      bonus: {
        found,
        message: t(loop.kind === 'B' ? 'fb.bonus.messageB' : 'fb.bonus.messageR'),
        question: loop.question ?? (gap ? t('fb.q.change', { x: b(gap.from) }) : undefined),
      },
    };
  }

  if (d.verdict === 'shallow') {
    // Shallow means a key step is covered by a link that jumps over it.
    const s = d.keySteps.find((x) => x.status === 'shortcut')?.via;
    return {
      ...base,
      verdict: 'shallow',
      title: t('fb.shallow.title'),
      message: s ? t('fb.shallow.message', ends(s)) : t('fb.followArrows', { x: b(intervention) }),
      question: s ? t('fb.shallow.question', ends(s)) : undefined,
      focusNodes: s ? [s.from, s.to] : [],
      focusLinks: s ? [idOf(s)] : [],
    };
  }

  if (d.verdict === 'lucky') {
    const title = t('fb.lucky.title');
    if (misconception) {
      return {
        ...base,
        verdict: 'lucky',
        title,
        message: misconception.feedback,
        question: misconception.question,
        focusLinks: [idOf(misconception.match)],
      };
    }
    const wrong = [...d.wrongSign, ...d.badShortcuts].filter(carried);
    if (wrong.length > 0) {
      return {
        ...base,
        verdict: 'lucky',
        title,
        message: join(otherWay(wrong[0]), wrong.length > 1 && t('fb.lucky.cancel')),
        question: t('fb.q.sign', ends(wrong[0])),
        focusLinks: wrong.map(idOf),
      };
    }
    const gap = d.keySteps.find((s) => s.status === 'missing');
    return {
      ...base,
      verdict: 'lucky',
      title,
      message: t('fb.lucky.route', { from: b(intervention), to: b(mainTarget) }),
      question: gap ? t('fb.q.direct', { x: b(gap.from) }) : undefined,
      focusNodes: gap ? [gap.from] : [],
    };
  }

  // Wrong answer: one problem at a time, the most telling first.
  const target = d.targets.find((x) => !x.correct)!;
  const said = t('fb.wrong.said', { target: b(target.var), got: t(EFFECT_WORD[target.got]), expected: t(EFFECT_WORD[target.expected]) });
  const wrong = { verdict: 'wrong' as const, title: t('fb.wrong.title'), focusNodes: [] as string[], focusLinks: [] as string[], notes: [] as string[] };
  const unreached = t('fb.none.message', { from: b(intervention), to: b(target.var) });

  if (misconception) {
    return {
      ...wrong,
      message: join(said, misconception.feedback),
      question: misconception.question,
      focusNodes: [target.var],
      focusLinks: [idOf(misconception.match)],
      notes: target.got === 'none' ? [unreached] : [],
    };
  }

  if (target.got === 'mixed') {
    const paths = d.learnerSim.paths[target.var] ?? [];
    const via = (positive: boolean) => {
      const p = paths.find((x) => (positive ? x.value > 0 : x.value < 0));
      return p && p.nodes.length > 2 ? p.nodes[1] : undefined;
    };
    const up = via(true);
    const down = via(false);
    return {
      ...wrong,
      title: t('fb.mixed.title'),
      message: join(
        t('fb.mixed.message', { target: b(target.var) }),
        up && down && t('fb.mixed.routes', { up: b(up), down: b(down) }),
        t('fb.mixed.reality', { expected: t(EFFECT_WORD[target.expected]) }),
      ),
      // Without the strength dots a pull both ways can only come from a path that is not real.
      question: t(needsStrength(pack, level) ? 'fb.mixed.question' : 'fb.mixed.questionPaths'),
      focusNodes: [target.var],
    };
  }

  if (target.got === 'none') {
    return {
      ...wrong,
      title: t('fb.none.title'),
      message: unreached,
      question: t('fb.q.first', { x: b(intervention) }),
      focusNodes: [intervention],
    };
  }

  const flipped = d.keySteps.find((s) => s.status === 'wrong-sign');
  if (flipped) {
    return {
      ...wrong,
      message: join(said, t('fb.checkLink', ends(flipped))),
      question: t('fb.q.sign', ends(flipped)),
      focusLinks: [idOf(flipped)],
    };
  }

  // A link that jumps over steps with the wrong overall sign: the jump itself is the problem.
  const bad = d.badShortcuts.find(carried);
  if (bad) {
    return {
      ...wrong,
      message: join(said, t('fb.badShortcut', ends(bad))),
      question: t('fb.q.first', { x: b(bad.from) }),
      focusLinks: [idOf(bad)],
    };
  }

  const missing = d.keySteps.find((s) => s.status === 'missing');
  if (missing) {
    return {
      ...wrong,
      message: join(said, t('fb.missingStep', { x: b(missing.from) })),
      question: t('fb.q.change', { x: b(missing.from) }),
      focusNodes: [missing.from],
    };
  }

  const culprit = [...d.wrongSign, ...d.badShortcuts, ...d.extra].find(carried);
  return {
    ...wrong,
    message: culprit
      ? join(said, t('fb.culprit', { ...ends(culprit), target: b(target.var) }))
      : join(said, t('fb.followArrows', { x: b(intervention) })),
    question: culprit ? t('fb.q.culprit', ends(culprit)) : undefined,
    focusNodes: [target.var],
    focusLinks: culprit ? [idOf(culprit)] : [],
  };
}
