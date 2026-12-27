import { diagnose, levelExpertLinks } from './diagnose';
import { linkId, type CausalLink, type Level, type Pack } from './types';

export type RevealAction = {
  kind: 'add' | 'flip' | 'remove' | 'strengthen';
  link: CausalLink;
  text: string;
};

/** The last-resort hint: fix the first problem in the learner's model, one link at a time. */
export function nextReveal(pack: Pack, level: Level, learner: CausalLink[]): RevealAction | null {
  const d = diagnose(pack, level, learner);
  if (d.verdict === 'deep') return null;
  const label = (id: string) => `**${pack.variables.find((v) => v.id === id)?.label ?? id}**`;
  const says = (l: CausalLink) => `${label(l.from)} ${l.sign > 0 ? 'increases' : 'decreases'} ${label(l.to)}.`;
  const carried = (l: CausalLink) => d.carrying.has(linkId(l.from, l.to));

  const m = d.misconceptions[0];
  if (m) {
    return { kind: 'remove', link: { ...m.match }, text: `${label(m.match.from)} → ${label(m.match.to)} is not how it works here, so it was removed.` };
  }
  for (const s of d.keySteps) {
    const link = { from: s.from, to: s.to, sign: s.sign };
    if (s.status === 'wrong-sign') return { kind: 'flip', link, text: says(link) };
    if (s.status === 'missing' || s.status === 'shortcut') return { kind: 'add', link, text: says(link) };
  }
  const flip = d.wrongSign.find(carried);
  if (flip) {
    const link = { ...flip, sign: flip.sign > 0 ? (-1 as const) : (1 as const) };
    return { kind: 'flip', link, text: says(link) };
  }
  const stray = [...d.badShortcuts, ...d.extra].find(carried);
  if (stray) {
    return { kind: 'remove', link: stray, text: `${label(stray.from)} → ${label(stray.to)} is not part of this mechanism, so it was removed.` };
  }
  if (d.targets.some((t) => t.got === 'mixed')) {
    const expert = new Map(levelExpertLinks(pack, level).map((l) => [linkId(l.from, l.to), l]));
    const strongest = [...d.keySteps].sort(
      (a, b) => (expert.get(linkId(b.from, b.to))?.strength ?? 2) - (expert.get(linkId(a.from, a.to))?.strength ?? 2),
    )[0];
    if (strongest) {
      const link: CausalLink = { from: strongest.from, to: strongest.to, sign: strongest.sign, strength: 3 };
      return { kind: 'strengthen', link, text: `${label(link.from)} → ${label(link.to)} is a strong effect.` };
    }
  }
  // The chain is right; what is left is the case's feedback loop.
  for (const s of d.loopSteps) {
    const link = { from: s.from, to: s.to, sign: s.sign };
    if (s.status === 'wrong-sign') return { kind: 'flip', link, text: says(link) };
    if (s.status === 'missing' || s.status === 'shortcut') return { kind: 'add', link, text: says(link) };
  }
  const badLoopLink = d.loopWrong[0];
  if (badLoopLink) {
    return {
      kind: 'remove',
      link: badLoopLink,
      text: `${label(badLoopLink.from)} → ${label(badLoopLink.to)} is not how this loop works, so it was removed.`,
    };
  }
  return null;
}
