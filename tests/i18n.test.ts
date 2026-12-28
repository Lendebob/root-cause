import { beforeAll, describe, expect, it } from 'vitest';
import { diagnose } from '../src/engine/diagnose';
import { buildFeedback } from '../src/engine/feedback';
import { nextReveal, revealText } from '../src/engine/reveal';
import { linkId, type CausalLink, type Level, type Pack } from '../src/engine/types';
import { LANGS, loadCatalog, makeT, type MsgKey } from '../src/i18n';
import { en } from '../src/i18n/messages/en';
import { loadPackTexts, packs, packsFor, packTranslation } from '../src/packs';
import { packText } from '../src/packs/localize';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const shape = (x: unknown): unknown =>
  Array.isArray(x)
    ? x.map(shape)
    : x && typeof x === 'object'
      ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shape(v)]))
      : typeof x;

/** A handful of learner models per case: right, wrong in different ways, and each misconception alone. */
function models(pack: Pack, level: Level): CausalLink[][] {
  const expert = new Map(pack.links.map((l) => [linkId(l.from, l.to), l]));
  const key = level.keyPath.slice(0, -1).map((from, i) => expert.get(linkId(from, level.keyPath[i + 1]))!);
  const flipped = key.map((l, i) => (i === 0 ? { ...l, sign: l.sign > 0 ? -1 : 1 } : l)) as CausalLink[];
  const target = level.targets[0].var;
  const shortcut: CausalLink = { from: level.intervention.var, to: target, sign: 1 };
  const loop = level.loop
    ? level.loop.vars.map((from, i) => expert.get(linkId(from, level.loop!.vars[(i + 1) % level.loop!.vars.length]))!)
    : [];
  return [
    key,
    [...key, ...loop],
    flipped,
    [shortcut],
    [{ ...shortcut, sign: -1 }],
    key.slice(1),
    ...pack.misconceptions.map((m) => [m.match]),
    ...pack.misconceptions.map((m) => [...key, m.match]),
  ];
}

const others = LANGS.filter((l) => l.id !== 'en');

beforeAll(async () => {
  for (const { id } of others) await Promise.all([loadCatalog(id), loadPackTexts(id)]);
});

describe('translations', () => {
  it.each(others)('$id: every message keeps the English placeholders and bold marks', ({ id }) => {
    const t = makeT(id);
    for (const key of Object.keys(en) as MsgKey[]) {
      expect(placeholders(t(key)), key).toEqual(placeholders(en[key]));
      expect(t(key).split('**').length % 2, key).toBe(1);
    }
  });

  it.each(others)('$id: every subject is translated, with the same ids and structure', ({ id }) => {
    for (const pack of packs) {
      const text = packTranslation(id, pack.id);
      expect(text, pack.id).toBeDefined();
      expect(shape(text), pack.id).toEqual(shape(packText(pack)));
    }
  });

  it.each(others)('$id: feedback and revealed links never show a raw placeholder', ({ id }) => {
    const t = makeT(id);
    for (const pack of packsFor(id)) {
      for (const level of pack.levels) {
        for (const links of models(pack, level)) {
          const fb = buildFeedback(pack, level, diagnose(pack, level, links), t);
          const reveal = nextReveal(pack, level, links);
          const texts = [fb.title, fb.message, fb.question ?? '', ...fb.notes, reveal ? revealText(pack, reveal, t) : ''];
          for (const s of texts) expect(s, `${level.id}: ${s}`).not.toMatch(/\{\w+\}|undefined/);
        }
      }
    }
  });

  it('keeps the engine language-blind: a translated pack gives the same verdicts', () => {
    for (const { id } of others) {
      packsFor(id).forEach((pack, i) => {
        pack.levels.forEach((level, j) => {
          for (const links of models(pack, level)) {
            const original = packs[i];
            expect(diagnose(pack, level, links).verdict).toBe(diagnose(original, original.levels[j], links).verdict);
          }
        });
      });
    }
  });
});
