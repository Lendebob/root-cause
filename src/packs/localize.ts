import { linkId, type Pack } from '../engine/types';

/**
 * All the words of a pack, keyed by the ids the engine uses. A translation is one PackText per pack
 * and language; ids, signs and structure stay in the pack itself, so a translation can't break a case.
 */
export interface PackText {
  title: string;
  subject: string;
  audience: string;
  intro: string;
  variables: Record<string, { label: string; desc?: string }>;
  /** Expert link explanations, by link id ("from->to"). */
  links: Record<string, string>;
  levels: Record<string, { title: string; brief: string; question: string; hints: string[]; loopQuestion?: string }>;
  misconceptions: Record<string, { name: string; feedback: string; question?: string }>;
}

/** The words of a pack in its own language: the shape every translation must have. */
export function packText(pack: Pack): PackText {
  return {
    title: pack.title,
    subject: pack.subject,
    audience: pack.audience,
    intro: pack.intro,
    variables: Object.fromEntries(pack.variables.map((v) => [v.id, v.desc === undefined ? { label: v.label } : { label: v.label, desc: v.desc }])),
    links: Object.fromEntries(pack.links.map((l) => [linkId(l.from, l.to), l.why])),
    levels: Object.fromEntries(
      pack.levels.map((l) => [
        l.id,
        {
          title: l.title,
          brief: l.brief,
          question: l.question,
          hints: l.hints,
          ...(l.loop?.question === undefined ? {} : { loopQuestion: l.loop.question }),
        },
      ]),
    ),
    misconceptions: Object.fromEntries(
      pack.misconceptions.map((m) => [
        m.id,
        m.question === undefined ? { name: m.name, feedback: m.feedback } : { name: m.name, feedback: m.feedback, question: m.question },
      ]),
    ),
  };
}

/** The pack with its words replaced by a translation; anything the translation lacks stays in English. */
export function localizePack(pack: Pack, text: PackText | undefined): Pack {
  if (!text) return pack;
  return {
    ...pack,
    title: text.title ?? pack.title,
    subject: text.subject ?? pack.subject,
    audience: text.audience ?? pack.audience,
    intro: text.intro ?? pack.intro,
    variables: pack.variables.map((v) => ({ ...v, ...text.variables?.[v.id] })),
    links: pack.links.map((l) => ({ ...l, why: text.links?.[linkId(l.from, l.to)] ?? l.why })),
    levels: pack.levels.map((l) => {
      const x = text.levels?.[l.id];
      if (!x) return l;
      return {
        ...l,
        title: x.title,
        brief: x.brief,
        question: x.question,
        hints: x.hints,
        loop: l.loop && { ...l.loop, question: x.loopQuestion ?? l.loop.question },
      };
    }),
    misconceptions: pack.misconceptions.map((m) => ({ ...m, ...text.misconceptions?.[m.id] })),
  };
}
