import { linkId, type Sign, type Strength } from '../engine/types';
import { SECTION_LIMITS as L, type SectionLink, type SectionVariable } from './section';

// The AI helper's model for a new section, cut to what the editor accepts before it touches the
// form. Cards get the editor's own ids (v1, v2, ...); arrows that point nowhere, repeat or loop on
// one card are dropped. Whether the result is good enough to publish is checkSection's call.

export interface SectionDraft {
  title: string;
  about: string;
  variables: SectionVariable[];
  links: SectionLink[];
}

const clip = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');

export function parseSectionDraft(raw: unknown): SectionDraft | null {
  const d = raw as { title?: unknown; about?: unknown; cards?: unknown; arrows?: unknown } | null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.cards) || !Array.isArray(d.arrows)) return null;

  const ids = new Map<string, string>();
  const variables: SectionVariable[] = [];
  const seen = new Set<string>();
  for (const c of d.cards as Record<string, unknown>[]) {
    if (variables.length >= L.vars[1] || !c || typeof c !== 'object') continue;
    const label = clip(c.label, L.label[1]);
    const key = label.toLocaleLowerCase();
    if ([...label].length < L.label[0] || seen.has(key) || typeof c.id !== 'string' || ids.has(c.id)) continue;
    seen.add(key);
    const id = `v${variables.length + 1}`;
    ids.set(c.id, id);
    variables.push({ id, label, desc: clip(c.note, L.desc) });
  }
  if (variables.length < L.vars[0]) return null;

  const links: SectionLink[] = [];
  const pairs = new Set<string>();
  for (const a of d.arrows as Record<string, unknown>[]) {
    if (links.length >= L.links[1] || !a || typeof a !== 'object') continue;
    const from = ids.get(String(a.from));
    const to = ids.get(String(a.to));
    if (!from || !to || from === to || pairs.has(linkId(from, to))) continue;
    const why = clip(a.why, L.why[1]);
    if ([...why].length < L.why[0]) continue;
    pairs.add(linkId(from, to));
    const sign: Sign = a.effect === 'less' ? -1 : 1;
    const strength = ([1, 2, 3].includes(Number(a.strength)) ? Number(a.strength) : 2) as Strength;
    links.push({ from, to, sign, strength, why });
  }
  if (links.length === 0) return null;
  return { title: clip(d.title, L.title[1]), about: clip(d.about, L.about[1]), variables, links };
}
