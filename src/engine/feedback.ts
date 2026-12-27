import type { Diagnosis, Verdict } from './diagnose';
import { linkId, type CausalLink, type Effect, type Level, type LoopKind, type Pack, type Sign } from './types';

// Feedback is built from templates that only know variable labels, so every new pack gets
// verdicts and Socratic questions for free; a pack's misconception library adds the
// subject-specific explanations. Text uses **bold** markers for variable names.

export interface Feedback {
  verdict: Verdict;
  title: string;
  message: string;
  question?: string;
  focusNodes: string[];
  focusLinks: string[];
  notes: string[];
}

export const effectWord = (e: Effect): string =>
  e === 'up' ? 'rises' : e === 'down' ? 'falls' : e === 'mixed' ? 'is pulled both ways' : 'does not change';

const linkVerb = (sign: Sign) => (sign > 0 ? 'increases' : 'decreases');

export const loopKindWord = (kind: LoopKind) => (kind === 'R' ? 'reinforcing' : 'balancing');

export function buildFeedback(pack: Pack, level: Level, d: Diagnosis): Feedback {
  const label = (id: string) => pack.variables.find((v) => v.id === id)?.label ?? id;
  const b = (id: string) => `**${label(id)}**`;
  const idOf = (l: { from: string; to: string }) => linkId(l.from, l.to);
  const misconception = d.misconceptions[0];
  // The first misconception gets the main message; other links outside the expert model get a note,
  // named after the misconception they match, if any.
  const notes = d.extra
    .filter((l) => !misconception || idOf(l) !== idOf(misconception.match))
    .map((l) => {
      const m = d.misconceptions.find((x) => idOf(x.match) === idOf(l));
      return m
        ? `${b(l.from)} → ${b(l.to)} is another common mix-up: “${m.name}”.`
        : `${b(l.from)} → ${b(l.to)} is not part of the expert model for this case.`;
    });
  const intervention = level.intervention.var;
  const mainTarget = level.keyPath[level.keyPath.length - 1];
  const loop = level.loop;

  if (d.verdict === 'deep') {
    const loopText = loop
      ? ` And you found the ${loopKindWord(loop.kind)} loop: ${[...loop.vars, loop.vars[0]].map(b).join(' → ')}.`
      : '';
    return {
      verdict: 'deep',
      title: 'Right answer, right reason',
      message: `Your model explains the mechanism: ${level.keyPath.map(b).join(' → ')}.${loopText}`,
      focusNodes: [],
      focusLinks: [],
      notes,
    };
  }

  if (d.verdict === 'shallow') {
    const skipped = d.keySteps.find((s) => s.status === 'shortcut') ?? d.loopSteps.find((s) => s.status === 'shortcut');
    const s = skipped?.via;
    if (s) {
      return {
        verdict: 'shallow',
        title: 'Right answer. But what happens in between?',
        message: `You linked ${b(s.from)} straight to ${b(s.to)}. That is true overall, but it skips the mechanism, and the mechanism is what lets you predict the next case.`,
        question: `How exactly does ${b(s.from)} change ${b(s.to)}? What sits between them?`,
        focusNodes: [s.from, s.to],
        focusLinks: [idOf(s)],
        notes,
      };
    }
    // Nothing is skipped, so the case's feedback loop is what is missing.
    const gap = d.loopSteps.find((x) => x.status === 'missing');
    const comesBack = loop?.kind === 'B' ? 'holds itself back' : 'makes itself bigger';
    return {
      verdict: 'shallow',
      title: "Right answer. But the story doesn't stop there",
      message: `Your chain from ${b(intervention)} to ${b(mainTarget)} is right. But in this case the change doesn't stop: it comes back around and ${comesBack}. Find the feedback loop.`,
      question: loop?.question ?? (gap ? `What does ${b(gap.from)} change?` : undefined),
      focusNodes: gap ? [gap.from] : [],
      focusLinks: [],
      notes,
    };
  }

  if (d.verdict === 'lucky') {
    if (misconception) {
      return {
        verdict: 'lucky',
        title: 'Right answer, wrong reason',
        message: misconception.feedback,
        question: misconception.question,
        focusNodes: [],
        focusLinks: [idOf(misconception.match)],
        notes,
      };
    }
    const wrong: CausalLink[] = [...d.wrongSign, ...d.badShortcuts].filter((l) => d.carrying.has(idOf(l)));
    if (wrong.length > 0) {
      const w = wrong[0];
      const cancel =
        wrong.length > 1
          ? ' Two wrong links can cancel each other out, and a multiple-choice test would never notice.'
          : '';
      return {
        verdict: 'lucky',
        title: 'Right answer, wrong reason',
        message: `Your prediction is right, but in reality ${b(w.from)} does not ${linkVerb(w.sign)} ${b(w.to)}.${cancel}`,
        question: `Does more ${b(w.from)} mean more or less ${b(w.to)}?`,
        focusNodes: [],
        focusLinks: wrong.map(idOf),
        notes,
      };
    }
    const keyCovered = d.keySteps.every((s) => s.status === 'ok' || s.status === 'shortcut');
    if (keyCovered && d.loopWrong.length > 0) {
      const w = d.loopWrong[0];
      return {
        verdict: 'lucky',
        title: 'Right answer, wrong reason',
        message: `Your prediction is right, but in reality ${b(w.from)} does not ${linkVerb(w.sign)} ${b(w.to)}. In a feedback loop one sign decides everything: whether a change comes back bigger or dies away.`,
        question: `Does more ${b(w.from)} mean more or less ${b(w.to)}?`,
        focusNodes: [],
        focusLinks: d.loopWrong.map(idOf),
        notes,
      };
    }
    const gap = d.keySteps.find((s) => s.status === 'missing');
    return {
      verdict: 'lucky',
      title: 'Right answer, wrong reason',
      message: `Your prediction is right, but your model gets there by a route that is not how it happens. Trace your chain from ${b(intervention)} to ${b(mainTarget)}: is every step a real mechanism?`,
      question: gap ? `What does ${b(gap.from)} directly change?` : undefined,
      focusNodes: gap ? [gap.from] : [],
      focusLinks: [],
      notes,
    };
  }

  // Wrong answer.
  const t = d.targets.find((x) => !x.correct)!;
  const said = `Your model says ${b(t.var)} ${effectWord(t.got)}. In reality it ${effectWord(t.expected)}.`;

  if (misconception) {
    return {
      verdict: 'wrong',
      title: 'Not quite',
      message: `${said} ${misconception.feedback}`,
      question: misconception.question,
      focusNodes: [t.var],
      focusLinks: [idOf(misconception.match)],
      notes: [],
    };
  }

  if (t.got === 'mixed') {
    const paths = d.learnerSim.paths[t.var] ?? [];
    const via = (positive: boolean) => {
      const p = paths.find((x) => (positive ? x.value > 0 : x.value < 0));
      return p && p.nodes.length > 2 ? p.nodes[1] : undefined;
    };
    const up = via(true);
    const down = via(false);
    const routes = up && down ? ` One path through ${b(up)} pushes it up, another through ${b(down)} pushes it down.` : '';
    return {
      verdict: 'wrong',
      title: 'Two effects are pulling against each other',
      message: `In your model ${b(t.var)} is pulled both ways with equal force.${routes} In reality it ${effectWord(t.expected)}.`,
      question: 'Which effect is stronger in reality? Click the dots on a link to make it weak or strong.',
      focusNodes: [t.var],
      focusLinks: [],
      notes: [],
    };
  }

  if (t.got === 'none') {
    return {
      verdict: 'wrong',
      title: 'Your model does not reach the target yet',
      message: `Nothing in your model connects ${b(intervention)} to ${b(t.var)}.`,
      question: `What does ${b(intervention)} change first?`,
      focusNodes: [intervention],
      focusLinks: [],
      notes: [],
    };
  }

  const step = d.keySteps.find((s) => s.status === 'wrong-sign' || s.status === 'missing');
  if (step?.status === 'wrong-sign') {
    return {
      verdict: 'wrong',
      title: 'Not quite',
      message: `${said} Check the link ${b(step.from)} → ${b(step.to)}.`,
      question: `Does more ${b(step.from)} mean more or less ${b(step.to)}?`,
      focusNodes: [],
      focusLinks: [idOf(step)],
      notes: [],
    };
  }
  if (step?.status === 'missing') {
    return {
      verdict: 'wrong',
      title: 'Not quite',
      message: `${said} Something is missing in your chain. Look closely at what happens after ${b(step.from)}.`,
      question: `What does ${b(step.from)} change?`,
      focusNodes: [step.from],
      focusLinks: [],
      notes: [],
    };
  }

  const culprit = [...d.wrongSign, ...d.badShortcuts, ...d.extra].find((l) => d.carrying.has(idOf(l)));
  return {
    verdict: 'wrong',
    title: 'Not quite',
    message: culprit
      ? `${said} Your main chain is right, but ${b(culprit.from)} → ${b(culprit.to)} pushes ${b(t.var)} the wrong way.`
      : `${said} Follow your arrows from ${b(intervention)} and check each sign.`,
    question: culprit ? `Is ${b(culprit.from)} → ${b(culprit.to)} real, and in which direction?` : undefined,
    focusNodes: [t.var],
    focusLinks: culprit ? [idOf(culprit)] : [],
    notes: [],
  };
}
