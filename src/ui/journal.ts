import type { Verdict } from '../engine/diagnose';
import { notifyChange } from './store';

// The session journal: one line per run of a model. It feeds Home and the learner's report on the
// profile page; for a signed-in learner it is kept in their profile too (profileSync.ts).
const KEY = 'rootcause.journal.v1';
/** The oldest runs go first past this many, so the journal stays small. */
export const JOURNAL_MAX = 500;

export interface Run {
  /** When the model was run, as an ISO time. */
  at: string;
  section: string;
  sectionTitle: string;
  task: string;
  taskTitle: string;
  verdict: Verdict;
  /** The misconceptions this run's model matched, by id and by the name shown. */
  misconceptions: { id: string; name: string }[];
  /** Hints and revealed links shown on the case before this run. */
  hints: number;
  reveals: number;
  /** Seconds since the case was opened. */
  seconds: number;
  /** Who wrote the task, for a teacher's task: the name shown on it when it was run. */
  author?: string;
}

export function loadJournal(): Run[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? (raw as Run[]) : [];
  } catch {
    return [];
  }
}

export function logRun(run: Run): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...loadJournal(), run].slice(-JOURNAL_MAX)));
  } catch {
    // Storage can be unavailable (private mode); the report then has nothing for this session.
  }
  notifyChange();
}

/** Puts a whole journal in place, as after merging with a profile. */
export function replaceJournal(runs: Run[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(runs.slice(-JOURNAL_MAX)));
  } catch {
    // Nothing to keep without storage.
  }
  notifyChange();
}

export function clearJournal(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
  notifyChange();
}

export interface CaseSummary {
  section: string;
  sectionTitle: string;
  task: string;
  taskTitle: string;
  verdicts: Verdict[];
  /** Each misconception once, in the order it first appeared. */
  misconceptions: string[];
  hints: number;
  reveals: number;
  /** Seconds to the first right-reason run, or to the last run when there is none. */
  seconds: number;
  solved: boolean;
}

export interface Summary {
  runs: number;
  cases: CaseSummary[];
  /** Cases solved with the full chain. */
  deep: number;
  /** Runs with the right answer from a wrong model. */
  lucky: number;
}

export function summarize(runs: Run[]): Summary {
  const byCase = new Map<string, CaseSummary>();
  for (const r of runs) {
    const id = `${r.section}/${r.task}`;
    const c =
      byCase.get(id) ??
      ({ section: r.section, sectionTitle: r.sectionTitle, task: r.task, taskTitle: r.taskTitle, verdicts: [], misconceptions: [], hints: 0, reveals: 0, seconds: 0, solved: false } satisfies CaseSummary);
    byCase.set(id, c);
    if (c.solved) continue; // runs after the first solve say little about understanding
    c.verdicts.push(r.verdict);
    for (const m of r.misconceptions) if (!c.misconceptions.includes(m.name)) c.misconceptions.push(m.name);
    c.hints = Math.max(c.hints, r.hints);
    c.reveals = Math.max(c.reveals, r.reveals);
    c.seconds = r.seconds;
    c.solved = r.verdict === 'deep';
  }
  const cases = [...byCase.values()];
  return {
    runs: runs.length,
    cases,
    deep: cases.filter((c) => c.solved).length,
    lucky: cases.reduce((n, c) => n + c.verdicts.filter((v) => v === 'lucky').length, 0),
  };
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Markdown for a teacher: one table row per case, under a line of totals. Cells lose their pipes. */
export function reportMarkdown(
  summary: Summary,
  text: { title: string; summary: string; legend: string; head: string[]; none: string; mark: Record<Verdict, string>; date: string },
): string {
  const cell = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
  const rows = summary.cases.map((c) =>
    [
      `${c.sectionTitle} · ${c.taskTitle}`,
      c.verdicts.map((v) => text.mark[v]).join(' '),
      c.misconceptions.join('; ') || text.none,
      String(c.hints + c.reveals),
      clock(c.seconds),
    ]
      .map(cell)
      .join(' | '),
  );
  return [
    `# ${text.title}`,
    '',
    text.date,
    '',
    text.summary,
    '',
    `| ${text.head.join(' | ')} |`,
    `|${text.head.map(() => ' --- ').join('|')}|`,
    ...rows.map((r) => `| ${r} |`),
    '',
    text.legend,
    '',
  ].join('\n');
}
