import type { Totals } from '../community/cloud';
import type { CommunityTask } from '../community/task';
import type { Pack } from '../engine/types';
import type { Lang } from '../i18n';
import type { Verdict } from '../engine/diagnose';
import { summarize, type CaseSummary, type Run } from './journal';
import type { Progress } from './progress';
import { playHref, taskHref } from './route';

// What BEST and Home choose to show: the best-rated tasks, the tasks a learner started, and the
// ones they might like next. Pure functions, so the choices can be tested.

/** One playable task, ours or a teacher's, with its ratings. */
export interface Entry {
  /** The progress key: a case id ("lake-2") or "c-" and a teacher task's id. */
  key: string;
  title: string;
  /** The section's id, and the case's number in it for one of ours. */
  packId: string;
  num?: number;
  /** The teacher who wrote it; none for our cases. */
  author?: string;
  sectionTitle: string;
  discipline: string;
  /** The section's own name for its subject, for a subject outside the school list. */
  subject: string;
  accent: string;
  href: string;
  ratingSum: number;
  ratingCount: number;
  /** The language of a teacher's task, when it has its own. */
  lang?: Lang;
}

/** Our cases and the teachers' tasks, each with whatever ratings it has. */
export function entriesOf(packs: Pack[], ratings: Record<string, Totals>, teacherTasks: Map<string, CommunityTask[]>, allPacks: Pack[]): Entry[] {
  const ours = packs.flatMap((p) =>
    p.levels.map((l, i) => ({
      key: l.id,
      title: l.title,
      packId: p.id,
      num: i + 1,
      sectionTitle: p.title,
      discipline: p.discipline,
      subject: p.subject,
      accent: p.accent ?? '#2453c0',
      href: playHref(p.id, i + 1),
      ratingSum: ratings[l.id]?.ratingSum ?? 0,
      ratingCount: ratings[l.id]?.ratingCount ?? 0,
    })),
  );
  const theirs = allPacks.flatMap((p) =>
    (teacherTasks.get(p.id) ?? []).map((x) => ({
      key: `c-${x.id}`,
      title: x.title,
      packId: p.id,
      author: x.ownerName,
      sectionTitle: p.title,
      discipline: p.discipline,
      subject: p.subject,
      accent: p.accent ?? '#2453c0',
      href: taskHref(x.id),
      ratingSum: x.ratingSum,
      ratingCount: x.ratingCount,
      lang: x.lang,
    })),
  );
  return [...ours, ...theirs];
}

/**
 * The average rating evened out by one neutral vote of 3, so a single five-star vote (4.0) does not
 * beat a task many people rated 4.6 (4.5 with ten votes).
 */
export const bestScore = (e: Pick<Entry, 'ratingSum' | 'ratingCount'>) => (e.ratingSum + 3) / (e.ratingCount + 1);

export type Tier = 'S' | 'A' | 'B' | 'C';
export const TIERS: Tier[] = ['S', 'A', 'B', 'C'];
export const tierOf = (score: number): Tier => (score >= 4.3 ? 'S' : score >= 3.8 ? 'A' : score >= 3.2 ? 'B' : 'C');

export interface Ranked extends Entry {
  rank: number;
  tier: Tier;
  average: number;
}

/** The best-rated tasks, at most `n`, best first. Tasks nobody rated are left out. */
export function bestOf(entries: Entry[], n = 10): Ranked[] {
  return entries
    .filter((e) => e.ratingCount > 0)
    .sort((a, b) => bestScore(b) - bestScore(a) || b.ratingCount - a.ratingCount || a.title.localeCompare(b.title))
    .slice(0, n)
    .map((e, i) => ({ ...e, rank: i + 1, tier: tierOf(bestScore(e)), average: e.ratingSum / e.ratingCount }));
}

/** Where a case of the journal is played again: our cases by section and number, a teacher's by id. */
export function hrefOf(c: Pick<CaseSummary, 'section' | 'task'>, packs: Pack[]): string | null {
  if (c.task.startsWith('c-')) return taskHref(c.task.slice(2));
  const pack = packs.find((p) => p.id === c.section);
  const i = pack?.levels.findIndex((l) => l.id === c.task) ?? -1;
  return pack && i >= 0 ? playHref(pack.id, i + 1) : null;
}

export type Why = { key: 'next'; section: string } | { key: 'loved'; average: number; count: number } | { key: 'new'; discipline: string };

export interface Suggestion {
  key: string;
  title: string;
  sectionTitle: string;
  discipline: string;
  subject: string;
  accent: string;
  href: string;
  lang?: Lang;
  why: Why;
}

/**
 * What a learner might like next, at most `max`:
 * 1. in every section of ours they have touched, the first case they have not solved or started;
 * 2. up to two well-rated tasks they have not solved;
 * 3. the first, guided case of every subject they have not touched.
 */
export function suggestionsFor(packs: Pack[], progress: Progress, tried: Set<string>, started: Set<string>, entries: Entry[], max = 6): Suggestion[] {
  const out: Suggestion[] = [];
  const seen = new Set<string>(started);
  const add = (s: Suggestion) => {
    if (out.length >= max || seen.has(s.key)) return;
    seen.add(s.key);
    out.push(s);
  };
  const touched = (p: Pack) => p.levels.some((l) => (progress[l.id] ?? 0) > 0 || tried.has(l.id));
  const base = (p: Pack, i: number) => ({
    key: p.levels[i].id,
    title: p.levels[i].title,
    sectionTitle: p.title,
    discipline: p.discipline,
    subject: p.subject,
    accent: p.accent ?? '#2453c0',
    href: playHref(p.id, i + 1),
  });

  for (const p of packs.filter(touched)) {
    const i = p.levels.findIndex((l) => !((progress[l.id] ?? 0) > 0) && !started.has(l.id));
    if (i >= 0) add({ ...base(p, i), why: { key: 'next', section: p.title } });
  }

  const loved = entries
    .filter((e) => e.ratingCount > 0 && bestScore(e) >= 3.8 && !((progress[e.key] ?? 0) > 0) && !seen.has(e.key))
    .sort((a, b) => bestScore(b) - bestScore(a))
    .slice(0, 2);
  for (const e of loved) {
    const { ratingSum, ratingCount, ...rest } = e;
    add({ ...rest, why: { key: 'loved', average: ratingSum / ratingCount, count: ratingCount } });
  }

  // A subject already among the picks needs no first case of its own.
  const touchedSubjects = new Set([...packs.filter(touched).map((p) => p.discipline), ...out.map((x) => x.discipline)]);
  for (const p of packs) {
    if (touchedSubjects.has(p.discipline)) continue;
    touchedSubjects.add(p.discipline);
    add({ ...base(p, 0), why: { key: 'new', discipline: p.discipline } });
  }
  return out;
}

/** A task the learner ran a model on but has not solved, with how it last went. */
export interface Started {
  section: string;
  sectionTitle: string;
  task: string;
  taskTitle: string;
  runs: number;
  last: Verdict;
  at: string;
}

/** The tasks started and not solved, the most recent first, at most `max`. */
export function startedFrom(runs: Run[], progress: Progress, max = 5): Started[] {
  const by = new Map<string, Started>();
  const solved = new Set<string>();
  for (const r of runs) {
    const id = `${r.section}/${r.task}`;
    if (r.verdict === 'deep') solved.add(id);
    const s = by.get(id);
    by.set(id, { section: r.section, sectionTitle: r.sectionTitle, task: r.task, taskTitle: r.taskTitle, runs: (s?.runs ?? 0) + 1, last: r.verdict, at: r.at });
  }
  return [...by.entries()]
    .filter(([id, s]) => !solved.has(id) && !((progress[s.task] ?? 0) > 0))
    .map(([, s]) => s)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, max);
}

/** The misconceptions the learner's models matched before a case was solved, by how many cases had them. */
export function slipsFrom(runs: Run[], max = 5): { name: string; cases: number }[] {
  const count = new Map<string, number>();
  for (const c of summarize(runs).cases) for (const m of c.misconceptions) count.set(m, (count.get(m) ?? 0) + 1);
  return [...count.entries()]
    .map(([name, cases]) => ({ name, cases }))
    .sort((a, b) => b.cases - a.cases || a.name.localeCompare(b.name))
    .slice(0, max);
}

/** The first of our cases not solved yet, in the order of the subjects. */
export function nextCase(packs: Pack[], progress: Progress) {
  for (const pack of packs) {
    const i = pack.levels.findIndex((l) => !(progress[l.id] > 0));
    if (i >= 0) return { pack, n: i + 1, title: pack.levels[i].title };
  }
  return null;
}

/** Where "Continue" goes: the task started last, else the first of our cases not solved. */
export function resumeOf(packs: Pack[], progress: Progress, started: Started[]): { href: string; title: string; begun: boolean } {
  const last = started[0];
  const href = last ? hrefOf(last, packs) : null;
  if (last && href) return { href, title: last.taskTitle, begun: true };
  const next = nextCase(packs, progress);
  const begun = Object.values(progress).some((n) => n > 0);
  return next ? { href: playHref(next.pack.id, next.n), title: next.title, begun } : { href: playHref(), title: '', begun: false };
}
