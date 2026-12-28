import { levelExpertLinks } from '../engine/diagnose';
import { simulate } from '../engine/simulate';
import { linkId, type Level, type Pack, type Sign } from '../engine/types';
import { validatePack } from '../engine/validate';
import { isLang, type Lang, type MsgKey, type Params } from '../i18n';
import { spamProblems } from './spam';

// A task written by a teacher, inside a section. The teacher chooses what changes, what to predict,
// the chain of causes between them and a few extra cards; the expected answer is worked out from the
// section's model, never typed in, so a task cannot teach a wrong answer. Pure data: Firestore lives
// in cloud.ts.

/** Lengths, in characters. The Firestore rules use the same numbers. */
export const LIMITS = {
  title: [4, 80],
  brief: [60, 700],
  /** Chinese says more in fewer characters. */
  briefZh: 25,
  question: [10, 200],
  hint: [5, 240],
  hints: 4,
  extras: 4,
  keyPath: 8,
  name: 40,
  /** Materials the task draws on: a title and, if there is one, a web address. */
  materials: 6,
  material: [3, 160],
  url: 300,
} as const;

/** A book, an article or a page the task draws on. The address may be empty. */
export interface Material {
  title: string;
  url: string;
}

/** An address a learner may open: https, a host with a dot, no spaces, and not too long. */
export function goodUrl(url: string): boolean {
  if (url.length > LIMITS.url || !/^https:\/\/[^\s]+$/.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password;
  } catch {
    return false;
  }
}

/**
 * Every public teacher task is on the map of cases, up to this many per section, the best rated
 * first; one that enough people rated poorly leaves it. However many sections a subject gets, the
 * whole map keeps at most GRAPH_PER_SUBJECT of a subject's tasks, and its own page GRAPH_ON_SUBJECT,
 * so the map stays legible as teachers add more.
 */
export const GRAPH_PER_SECTION = 8;
export const GRAPH_PER_SUBJECT = 12;
export const GRAPH_ON_SUBJECT = 36;
/** A task's rating with two average votes added, so one five does not beat many fours. */
export const ratingScore = (t: { ratingSum: number; ratingCount: number }) => (t.ratingSum + 3 * 2) / (t.ratingCount + 2);
export const GRAPH_POOR = { ratings: 3, average: 2.5 } as const;

/**
 * Who sees a task or a section: everyone, where it is listed (public); only those who have its
 * link, such as a teacher's own class (link); or only its author (draft).
 */
export type Status = 'public' | 'link' | 'draft';
export const STATUSES: readonly Status[] = ['public', 'link', 'draft'];
export const isStatus = (x: unknown): x is Status => x === 'public' || x === 'link' || x === 'draft';

/** What the teacher writes. */
export interface TaskFields {
  packId: string;
  lang: Lang;
  status: Status;
  /** The name shown with the task; may be empty. */
  ownerName: string;
  title: string;
  brief: string;
  question: string;
  change: { var: string; dir: Sign };
  target: string;
  keyPath: string[];
  extras: string[];
  hints: string[];
  materials: Material[];
}

export interface CommunityTask extends TaskFields {
  id: string;
  ownerUid: string;
  ratingSum: number;
  ratingCount: number;
  /** Milliseconds since 1970. */
  updatedAt: number;
}

export interface Problem {
  key: MsgKey;
  params?: Params;
}

export const average = (t: Pick<CommunityTask, 'ratingSum' | 'ratingCount'>) => (t.ratingCount > 0 ? t.ratingSum / t.ratingCount : 0);

export const onGraph = (t: CommunityTask) =>
  t.status === 'public' && !(t.ratingCount >= GRAPH_POOR.ratings && average(t) < GRAPH_POOR.average);

export function emptyFields(packId: string, lang: Lang): TaskFields {
  return { packId, lang, status: 'public', ownerName: '', title: '', brief: '', question: '', change: { var: '', dir: 1 }, target: '', keyPath: [], extras: [], hints: ['', ''], materials: [] };
}

/** Every chain of expert links from one variable to another, shortest first. */
export function expertPaths(pack: Pack, from: string, to: string, maxLength: number = LIMITS.keyPath, limit = 12): string[][] {
  const out = new Map<string, string[]>();
  for (const l of pack.links) {
    const list = out.get(l.from);
    if (list) list.push(l.to);
    else out.set(l.from, [l.to]);
  }
  const found: string[][] = [];
  const walk = (path: string[]) => {
    const last = path[path.length - 1];
    if (last === to && path.length > 1) {
      found.push(path);
      return;
    }
    if (path.length >= maxLength) return;
    for (const next of out.get(last) ?? []) if (!path.includes(next)) walk([...path, next]);
  };
  if (from && to && from !== to) walk([from]);
  found.sort((a, b) => a.length - b.length || a.join().localeCompare(b.join()));
  return found.slice(0, limit);
}

/** The variables an intervention on `from` can reach through expert links. */
export function reachable(pack: Pack, from: string): Set<string> {
  const seen = new Set<string>();
  const queue = [from];
  while (queue.length > 0) {
    const v = queue.shift()!;
    for (const l of pack.links) {
      if (l.from === v && !seen.has(l.to) && l.to !== from) {
        seen.add(l.to);
        queue.push(l.to);
      }
    }
  }
  return seen;
}

const unique = (xs: string[]) => [...new Set(xs)];

/** The level the game plays. The target's expected direction comes from the section's model. */
export function buildLevel(pack: Pack, f: TaskFields, id: string): Level {
  const vars = unique([...f.keyPath, ...f.extras].filter(Boolean));
  const sim = simulate(levelExpertLinks(pack, { vars } as Level), f.change);
  const effect = sim.effects[f.target];
  return {
    id: `c-${id}`,
    title: f.title.trim(),
    brief: f.brief.trim(),
    question: f.question.trim(),
    vars,
    intervention: f.change,
    targets: [{ var: f.target, expect: effect === 'down' ? 'down' : 'up' }],
    keyPath: f.keyPath,
    hints: f.hints.map((h) => h.trim()).filter(Boolean),
    materials: cleanMaterials(f.materials).map((m) => (m.url ? { title: m.title, url: m.url } : { title: m.title })),
  };
}

/** The materials with their text trimmed, and the rows left empty dropped. */
export function cleanMaterials(ms: Material[]): Material[] {
  return ms.map((m) => ({ title: m.title.trim(), url: m.url.trim() })).filter((m) => m.title || m.url);
}

/** The answer the game will check: what the target does with only the task's cards on the board. */
export function expectedEffect(pack: Pack, f: TaskFields) {
  const vars = unique([...f.keyPath, ...f.extras].filter(Boolean));
  return simulate(levelExpertLinks(pack, { vars } as Level), f.change).effects[f.target] ?? 'none';
}

/** What the target does in the section's whole model: the true answer. */
export function fullEffect(pack: Pack, change: TaskFields['change'], target: string) {
  return simulate(pack.links, change).effects[target] ?? 'none';
}

const moves = (e: string) => e === 'up' || e === 'down';

/**
 * The chains from `from` to `to` that give the true answer on their own. A shorter chain can skip
 * a cause that turns the answer round (fertiliser → algae → oxygen leaves out the decay that uses
 * the oxygen up), so such chains are not offered. When the whole model gives no clear answer,
 * every chain is offered and the check says so.
 */
export function chainsFor(pack: Pack, from: string, to: string): string[][] {
  const all = expertPaths(pack, from, to);
  const change = { var: from, dir: 1 as Sign };
  const truth = fullEffect(pack, change, to);
  if (!moves(truth)) return all;
  return all.filter((p) => simulate(levelExpertLinks(pack, { vars: p } as Level), change).effects[to] === truth);
}

/** The variables worth predicting after a change: reached by a chain that gives the true answer. */
export function targetsFor(pack: Pack, from: string): string[] {
  return pack.variables.map((v) => v.id).filter((v) => reachable(pack, from).has(v) && chainsFor(pack, from, v).length > 0);
}

export interface Checked {
  level: Level;
  /** The section with only this task, and only the misconceptions that work in it. */
  pack: Pack;
  problems: Problem[];
}

const MISCONCEPTION = /misconception "([^"]+)"/;

/** Everything wrong with a task, in words a teacher can act on. No problems: the task can be played. */
export function checkTask(pack: Pack, f: TaskFields, id = 'draft'): Checked {
  const problems: Problem[] = [];
  const add = (key: MsgKey, params?: Params) => problems.push(params ? { key, params } : { key });
  const len = (s: string) => [...s.trim()].length;
  const label = (v: string) => pack.variables.find((x) => x.id === v)?.label ?? v;
  const known = new Set(pack.variables.map((v) => v.id));

  if (f.packId !== pack.id) add('check.section');
  if (!isLang(f.lang)) add('check.section');
  if (len(f.title) < LIMITS.title[0] || len(f.title) > LIMITS.title[1]) add('check.title', { min: LIMITS.title[0], max: LIMITS.title[1] });
  const briefMin = f.lang === 'zh' ? LIMITS.briefZh : LIMITS.brief[0];
  if (len(f.brief) < briefMin || len(f.brief) > LIMITS.brief[1]) add('check.brief', { min: briefMin, max: LIMITS.brief[1] });
  if (len(f.question) < LIMITS.question[0] || len(f.question) > LIMITS.question[1]) add('check.question', { min: LIMITS.question[0], max: LIMITS.question[1] });
  const hints = f.hints.map((h) => h.trim()).filter(Boolean);
  if (hints.length === 0 || f.hints.length > LIMITS.hints || hints.some((h) => len(h) < LIMITS.hint[0] || len(h) > LIMITS.hint[1])) {
    add('check.hints', { min: LIMITS.hint[0], max: LIMITS.hint[1] });
  }
  if (len(f.ownerName) > LIMITS.name) add('check.name', { max: LIMITS.name });
  const materials = cleanMaterials(f.materials);
  if (materials.length > LIMITS.materials || materials.some((m) => len(m.title) < LIMITS.material[0] || len(m.title) > LIMITS.material[1])) {
    add('check.material', { min: LIMITS.material[0], max: LIMITS.material[1], n: LIMITS.materials });
  }
  if (materials.some((m) => m.url && !goodUrl(m.url))) add('check.url');

  const changeOk = known.has(f.change.var) && (f.change.dir === 1 || f.change.dir === -1);
  if (!changeOk) add('check.change');
  if (!known.has(f.target) || f.target === f.change.var) add('check.target');
  if (f.extras.length > LIMITS.extras || f.extras.some((v) => !known.has(v) || f.keyPath.includes(v))) add('check.extras', { max: LIMITS.extras });

  const links = new Set(pack.links.map((l) => linkId(l.from, l.to)));
  const kp = f.keyPath;
  const pathOk =
    kp.length >= 2 &&
    kp.length <= LIMITS.keyPath &&
    kp[0] === f.change.var &&
    kp[kp.length - 1] === f.target &&
    new Set(kp).size === kp.length &&
    kp.every((v, i) => i === 0 || links.has(linkId(kp[i - 1], v)));
  if (!pathOk) add('check.path');

  // Addresses go in their own field; the titles of materials are checked like any other text.
  for (const key of spamProblems([f.title, f.brief, f.question, f.ownerName, ...f.hints, ...materials.map((m) => m.title)])) add(key);

  const level = buildLevel(pack, f, id);
  let own: Pack = { ...pack, levels: [level] };
  if (changeOk && pathOk) {
    const truth = fullEffect(pack, f.change, f.target);
    const effect = expectedEffect(pack, f);
    if (!moves(truth) || !moves(effect)) {
      add('check.flat', { target: label(f.target) });
    } else if (effect !== truth) {
      add('check.partial', { target: label(f.target), effect: truth === 'up' ? '↑' : '↓' });
    } else if (problems.length === 0) {
      // Misconceptions were written for the section's own cases; keep the ones that still work here.
      const broken = new Set(validatePack(own).map((e) => MISCONCEPTION.exec(e)?.[1]).filter(Boolean));
      own = { ...own, misconceptions: pack.misconceptions.filter((m) => !broken.has(m.id)) };
      const errors = validatePack(own);
      if (errors.length > 0) add('check.model', { detail: errors[0].replace(`${pack.id}: level ${level.id}: `, '') });
    }
  }
  return { level, pack: own, problems };
}

/** A Firestore document as a task, or null when it does not have the shape of one. */
export function fromDoc(id: string, d: Record<string, unknown>): CommunityTask | null {
  const str = (x: unknown): x is string => typeof x === 'string';
  const strs = (x: unknown): x is string[] => Array.isArray(x) && x.every(str);
  const int = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
  const change = d.change as { var?: unknown; dir?: unknown } | undefined;
  if (
    !str(d.packId) ||
    !isLang(d.lang) ||
    !isStatus(d.status) ||
    !str(d.ownerUid) ||
    !str(d.ownerName) ||
    !str(d.title) ||
    !str(d.brief) ||
    !str(d.question) ||
    !change ||
    !str(change.var) ||
    (change.dir !== 1 && change.dir !== -1) ||
    !str(d.target) ||
    !strs(d.keyPath) ||
    !strs(d.extras) ||
    !strs(d.hints) ||
    !int(d.ratingSum) ||
    !int(d.ratingCount)
  ) {
    return null;
  }
  // Tasks written before materials existed have none.
  const titles = d.matTitles ?? [];
  const urls = d.matUrls ?? [];
  if (!strs(titles) || !strs(urls) || titles.length !== urls.length || titles.length > LIMITS.materials || urls.some((u) => u !== '' && !goodUrl(u))) {
    return null;
  }
  const at = d.updatedAt as { toMillis?: () => number } | undefined;
  return {
    id,
    packId: d.packId,
    lang: d.lang,
    status: d.status,
    ownerUid: d.ownerUid,
    ownerName: d.ownerName,
    title: d.title,
    brief: d.brief,
    question: d.question,
    change: { var: change.var, dir: change.dir },
    target: d.target,
    keyPath: d.keyPath,
    extras: d.extras,
    hints: d.hints,
    materials: titles.map((title, i) => ({ title, url: urls[i] })),
    ratingSum: d.ratingSum,
    ratingCount: d.ratingCount,
    updatedAt: typeof at?.toMillis === 'function' ? at.toMillis() : 0,
  };
}

/** The editable part of a task, as stored. */
export function toFields(t: CommunityTask): TaskFields {
  const { packId, lang, status, ownerName, title, brief, question, change, target, keyPath, extras, hints, materials } = t;
  return { packId, lang, status, ownerName, title, brief, question, change, target, keyPath, extras, hints, materials };
}

/** A task's fields as Firestore stores them: materials as two flat lists of strings. */
export function toStoredTask(f: TaskFields) {
  const { materials, ...rest } = f;
  const ms = cleanMaterials(materials);
  return {
    ...rest,
    title: f.title.trim(),
    brief: f.brief.trim(),
    question: f.question.trim(),
    ownerName: f.ownerName.trim(),
    hints: f.hints.map((h) => h.trim()).filter(Boolean),
    matTitles: ms.map((m) => m.title),
    matUrls: ms.map((m) => m.url),
  };
}
