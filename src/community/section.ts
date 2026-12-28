import { linkId, type Pack, type Sign, type Strength } from '../engine/types';
import { isLang, type Lang } from '../i18n';
import { DISCIPLINES, isDiscipline, type DisciplineId } from '../packs/disciplines';
import { spamProblems } from './spam';
import { cleanMaterials, goodUrl, LIMITS, type Material, type Problem, type Status } from './task';

// A section written by a teacher: a theme in one of the subjects, with its own model of causes,
// drawn on the board. Tasks are then written on that model exactly as on the built-in sections.
// Pure data: Firestore lives in cloud.ts, and firestore.rules repeats these limits.

/** Lengths, in characters, and list sizes. The rules allow about three times the lengths. */
export const SECTION_LIMITS = {
  title: [4, 80],
  about: [30, 700],
  aboutZh: 12,
  vars: [2, 12],
  label: [2, 60],
  desc: 200,
  links: [1, 24],
  why: [3, 300],
  name: 40,
} as const;

export interface SectionVariable {
  /** Made by the editor ("v1", "v2", ...), never typed; tasks refer to variables by it. */
  id: string;
  label: string;
  desc: string;
}

export interface SectionLink {
  from: string;
  to: string;
  sign: Sign;
  strength: Strength;
  /** Shown after a learner solves a task, next to the arrow. */
  why: string;
}

/** What the teacher writes. */
export interface SectionFields {
  discipline: DisciplineId;
  lang: Lang;
  status: Status;
  ownerName: string;
  title: string;
  about: string;
  variables: SectionVariable[];
  links: SectionLink[];
  /** Books and links for the whole section, shown on its page and with each of its tasks. */
  materials: Material[];
}

export interface CloudSection extends SectionFields {
  id: string;
  ownerUid: string;
  /** Milliseconds since 1970. */
  updatedAt: number;
}

export function emptySection(lang: Lang, discipline: DisciplineId = DISCIPLINES[0]): SectionFields {
  return {
    discipline,
    lang,
    status: 'public',
    ownerName: '',
    title: '',
    about: '',
    variables: [
      { id: 'v1', label: '', desc: '' },
      { id: 'v2', label: '', desc: '' },
    ],
    links: [],
    materials: [],
  };
}

/** The next free variable id. Ids are never reused, so a removed variable can't capture a task. */
export function nextVarId(vars: SectionVariable[]): string {
  const used = vars.map((v) => Number(/^v(\d+)$/.exec(v.id)?.[1] ?? 0));
  return `v${Math.max(0, ...used) + 1}`;
}

/** The section as a pack, so the game, the task editor and the checks work on it unchanged. */
export function sectionPack(s: CloudSection | (SectionFields & { id: string }), accent?: string): Pack {
  return {
    id: s.id,
    mechanic: 'causal',
    title: s.title.trim(),
    discipline: s.discipline,
    subject: '',
    audience: '',
    intro: s.about.trim(),
    accent,
    sources: [],
    materials: cleanMaterials(s.materials).map((m) => (m.url ? { title: m.title, url: m.url } : { title: m.title })),
    variables: s.variables.map((v) => (v.desc.trim() ? { id: v.id, label: v.label.trim(), desc: v.desc.trim() } : { id: v.id, label: v.label.trim() })),
    links: s.links.map((l) => ({ from: l.from, to: l.to, sign: l.sign, strength: l.strength, why: l.why.trim() })),
    levels: [],
    misconceptions: [],
  };
}

/** Everything wrong with a section, in words a teacher can act on. */
export function checkSection(f: SectionFields): Problem[] {
  const problems: Problem[] = [];
  const add = (key: Problem['key'], params?: Problem['params']) => problems.push(params ? { key, params } : { key });
  const len = (s: string) => [...s.trim()].length;
  const L = SECTION_LIMITS;

  if (!isDiscipline(f.discipline) || !isLang(f.lang)) add('model.check.subject');
  if (len(f.title) < L.title[0] || len(f.title) > L.title[1]) add('model.check.title', { min: L.title[0], max: L.title[1] });
  const aboutMin = f.lang === 'zh' ? L.aboutZh : L.about[0];
  if (len(f.about) < aboutMin || len(f.about) > L.about[1]) add('model.check.about', { min: aboutMin, max: L.about[1] });
  if (len(f.ownerName) > L.name) add('check.name', { max: L.name });

  const ids = new Set(f.variables.map((v) => v.id));
  if (f.variables.length < L.vars[0] || f.variables.length > L.vars[1] || ids.size !== f.variables.length) {
    add('model.check.vars', { min: L.vars[0], max: L.vars[1] });
  }
  if (f.variables.some((v) => len(v.label) < L.label[0] || len(v.label) > L.label[1])) add('model.check.label', { min: L.label[0], max: L.label[1] });
  // Unnamed cards are already asked for above; only names that are there can clash.
  const labels = f.variables.map((v) => v.label.trim().toLocaleLowerCase()).filter(Boolean);
  if (new Set(labels).size !== labels.length) add('model.check.same');
  if (f.variables.some((v) => len(v.desc) > L.desc)) add('model.check.desc', { max: L.desc });

  const linkIds = f.links.map((l) => linkId(l.from, l.to));
  const shapeOk = f.links.every(
    (l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to && (l.sign === 1 || l.sign === -1) && [1, 2, 3].includes(l.strength),
  );
  if (f.links.length < L.links[0] || f.links.length > L.links[1] || !shapeOk || new Set(linkIds).size !== linkIds.length) {
    add('model.check.links', { min: L.links[0], max: L.links[1] });
  }
  if (f.links.some((l) => len(l.why) < L.why[0] || len(l.why) > L.why[1])) add('model.check.why', { min: L.why[0], max: L.why[1] });

  const materials = cleanMaterials(f.materials);
  if (materials.length > LIMITS.materials || materials.some((m) => len(m.title) < LIMITS.material[0] || len(m.title) > LIMITS.material[1])) {
    add('check.material', { min: LIMITS.material[0], max: LIMITS.material[1], n: LIMITS.materials });
  }
  if (materials.some((m) => m.url && !goodUrl(m.url))) add('check.url');

  // Addresses go in their own field; the titles of materials are checked like any other text.
  const texts = [f.title, f.about, f.ownerName, ...f.variables.flatMap((v) => [v.label, v.desc]), ...f.links.map((l) => l.why), ...materials.map((m) => m.title)];
  for (const key of spamProblems(texts)) add(key);
  return problems;
}

/**
 * How a section is stored: its model as flat lists of strings, which the rules can check in one
 * pass each (a list of objects costs the rules more checks than they may make per write). A link
 * is written "v1>v2:+2": from, to, sign and strength.
 */
export function toStored(f: SectionFields) {
  return {
    discipline: f.discipline,
    lang: f.lang,
    status: f.status,
    ownerName: f.ownerName.trim(),
    title: f.title.trim(),
    about: f.about.trim(),
    varIds: f.variables.map((v) => v.id),
    labels: f.variables.map((v) => v.label.trim()),
    descs: f.variables.map((v) => v.desc.trim()),
    links: f.links.map((l) => `${l.from}>${l.to}:${l.sign > 0 ? '+' : '-'}${l.strength}`),
    whys: f.links.map((l) => l.why.trim()),
    matTitles: cleanMaterials(f.materials).map((m) => m.title),
    matUrls: cleanMaterials(f.materials).map((m) => m.url),
  };
}

const LINK = /^(v\d{1,3})>(v\d{1,3}):([+-])([123])$/;

/**
 * A Firestore document as a section, or null when it does not have the shape of one or fails the
 * editor's checks. The rules check the lists as a whole, so this is where each label and each
 * explanation is checked on its own: a section written around the site is never shown.
 */
export function sectionFromDoc(id: string, d: Record<string, unknown>): CloudSection | null {
  const str = (x: unknown): x is string => typeof x === 'string';
  const strs = (x: unknown): x is string[] => Array.isArray(x) && x.every(str);
  if (
    !isDiscipline(String(d.discipline)) ||
    !isLang(d.lang) ||
    (d.status !== 'public' && d.status !== 'draft') ||
    !str(d.ownerUid) ||
    !str(d.ownerName) ||
    !str(d.title) ||
    !str(d.about) ||
    !strs(d.varIds) ||
    !strs(d.labels) ||
    !strs(d.descs) ||
    !strs(d.links) ||
    !strs(d.whys) ||
    d.labels.length !== d.varIds.length ||
    d.descs.length !== d.varIds.length ||
    d.whys.length !== d.links.length
  ) {
    return null;
  }
  const { labels, descs, whys } = d;
  // Sections written before materials existed have none.
  const titles = d.matTitles ?? [];
  const urls = d.matUrls ?? [];
  if (!strs(titles) || !strs(urls) || titles.length !== urls.length || titles.length > LIMITS.materials || urls.some((u) => u !== '' && !goodUrl(u))) {
    return null;
  }
  const variables = d.varIds.map((vid, i) => ({ id: vid, label: labels[i], desc: descs[i] }));
  const links: SectionLink[] = [];
  for (const [i, raw] of d.links.entries()) {
    const m = LINK.exec(raw);
    if (!m) return null;
    links.push({ from: m[1], to: m[2], sign: m[3] === '+' ? 1 : -1, strength: Number(m[4]) as Strength, why: whys[i] });
  }
  const at = d.updatedAt as { toMillis?: () => number } | undefined;
  const section: CloudSection = {
    id,
    discipline: d.discipline as DisciplineId,
    lang: d.lang,
    status: d.status,
    ownerUid: d.ownerUid,
    ownerName: d.ownerName,
    title: d.title,
    about: d.about,
    variables,
    links,
    materials: titles.map((title, i) => ({ title, url: urls[i] })),
    updatedAt: typeof at?.toMillis === 'function' ? at.toMillis() : 0,
  };
  return checkSection(section).length === 0 ? section : null;
}

/** The editable part of a section, as stored. */
export function sectionFields(s: CloudSection): SectionFields {
  const { discipline, lang, status, ownerName, title, about, variables, links, materials } = s;
  return { discipline, lang, status, ownerName, title, about, variables, links, materials };
}
