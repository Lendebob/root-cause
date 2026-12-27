import { tEn, type T } from '../i18n';
import { diagnose, levelExpertLinks } from './diagnose';
import { linkId, type CausalLink, type Level, type Pack } from './types';

/** Why a link is shown: its sign, its strength, or why it was taken away. */
export type RevealReason = 'sign' | 'strong' | 'misconception' | 'stray' | 'loop';

export type RevealAction = {
  kind: 'add' | 'flip' | 'remove' | 'strengthen';
  reason: RevealReason;
  link: CausalLink;
};

/** The last-resort hint: fix the first problem in the learner's model, one link at a time. */
export function nextReveal(pack: Pack, level: Level, learner: CausalLink[]): RevealAction | null {
  const d = diagnose(pack, level, learner);
  if (d.verdict === 'deep' && (!level.loop || d.loopStatus === 'ok')) return null;
  const carried = (l: CausalLink) => d.carrying.has(linkId(l.from, l.to));

  const m = d.misconceptions[0];
  if (m) return { kind: 'remove', reason: 'misconception', link: { ...m.match } };
  for (const s of d.keySteps) {
    const link = { from: s.from, to: s.to, sign: s.sign };
    if (s.status === 'wrong-sign') return { kind: 'flip', reason: 'sign', link };
    if (s.status === 'missing' || s.status === 'shortcut') return { kind: 'add', reason: 'sign', link };
  }
  const flip = d.wrongSign.find(carried);
  if (flip) return { kind: 'flip', reason: 'sign', link: { ...flip, sign: flip.sign > 0 ? -1 : 1 } };
  const stray = [...d.badShortcuts, ...d.extra].find(carried);
  if (stray) return { kind: 'remove', reason: 'stray', link: stray };
  if (d.targets.some((t) => t.got === 'mixed')) {
    const expert = new Map(levelExpertLinks(pack, level).map((l) => [linkId(l.from, l.to), l]));
    const strongest = [...d.keySteps].sort(
      (a, b) => (expert.get(linkId(b.from, b.to))?.strength ?? 2) - (expert.get(linkId(a.from, a.to))?.strength ?? 2),
    )[0];
    if (strongest) {
      return { kind: 'strengthen', reason: 'strong', link: { from: strongest.from, to: strongest.to, sign: strongest.sign, strength: 3 } };
    }
  }
  // The chain is right; what is left is the case's feedback loop.
  for (const s of d.loopSteps) {
    const link = { from: s.from, to: s.to, sign: s.sign };
    if (s.status === 'wrong-sign') return { kind: 'flip', reason: 'sign', link };
    if (s.status === 'missing' || s.status === 'shortcut') return { kind: 'add', reason: 'sign', link };
  }
  const badLoopLink = d.loopWrong[0];
  if (badLoopLink) return { kind: 'remove', reason: 'loop', link: badLoopLink };
  return null;
}

/** Identifies a reveal, so the same link is listed only once. */
export const revealKey = (a: RevealAction) => `${a.kind}:${linkId(a.link.from, a.link.to)}:${a.link.sign}`;

/** What a reveal tells the learner, in the current language. */
export function revealText(pack: Pack, a: RevealAction, t: T = tEn): string {
  const b = (id: string) => `**${pack.variables.find((v) => v.id === id)?.label ?? id}**`;
  const ends = { from: b(a.link.from), to: b(a.link.to) };
  switch (a.reason) {
    case 'sign':
      return t(a.link.sign > 0 ? 'reveal.pos' : 'reveal.neg', ends);
    case 'strong':
      return t('reveal.strong', ends);
    case 'misconception':
      return t('reveal.removed', ends);
    case 'stray':
      return t('reveal.removedStray', ends);
    case 'loop':
      return t('reveal.removedLoop', ends);
  }
}
