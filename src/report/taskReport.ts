import type { Lang, T } from '../i18n';
import { htmlLang } from '../i18n';
import type { Run } from '../ui/journal';
import { buildDocx, type Block } from './docx';

// The report a learner hands in for one task: who they are, whose task it is, how long it took,
// every run with its verdict and the misconceptions it caught, and the help they used.

export interface ReportInput {
  learner: string;
  taskTitle: string;
  sectionTitle: string;
  /** The teacher who wrote the task, or the site for one of ours. */
  author: string;
  /** This task's runs, oldest first. */
  runs: Run[];
  stars: number;
  lang: Lang;
  t: T;
  when?: Date;
}

/** Time on the task: each opening of it restarts the clock, so the openings are added up. */
export function timeOn(runs: Run[]): { total: number; toSolve: number | null } {
  let total = 0;
  let session = 0;
  let before = 0;
  let toSolve: number | null = null;
  for (const r of runs) {
    if (r.seconds < session) {
      // The clock went back: a new opening of the task.
      total += session;
      before = total;
    }
    session = r.seconds;
    if (toSolve === null && r.verdict === 'deep') toSolve = before + r.seconds;
  }
  return { total: total + session, toSolve };
}

export function reportBlocks(input: ReportInput): Block[] {
  const { t, runs } = input;
  const minutes = (s: number) => t('rep.time', { m: Math.floor(s / 60), s: String(s % 60).padStart(2, '0') });
  const date = new Intl.DateTimeFormat(htmlLang(input.lang), { dateStyle: 'long', timeStyle: 'short' });
  const time = timeOn(runs);
  const solved = runs.some((r) => r.verdict === 'deep');
  const hints = Math.max(0, ...runs.map((r) => r.hints));
  const reveals = Math.max(0, ...runs.map((r) => r.reveals));
  const line = (label: string, value: string) => ({ kind: 'para' as const, runs: [`${label}: `, { bold: value }] });

  const caught = new Map<string, { name: string; n: number }>();
  for (const r of runs) for (const m of r.misconceptions) caught.set(m.id, { name: m.name, n: (caught.get(m.id)?.n ?? 0) + 1 });

  const blocks: Block[] = [
    { kind: 'title', text: t('rep.title', { task: input.taskTitle }) },
    line(t('rep.learner'), input.learner.trim() || t('rep.noName')),
    line(t('rep.teacher'), input.author),
    line(t('rep.section'), input.sectionTitle),
    line(t('rep.date'), date.format(input.when ?? new Date())),
    { kind: 'heading', text: t('rep.summary') },
    line(t('rep.result'), solved ? t('rep.solved') : t('rep.notSolved')),
    line(t('rep.stars'), t('rep.starsOf', { n: input.stars })),
    line(t('rep.attempts'), String(runs.length)),
    line(t('rep.timeToSolve'), time.toSolve === null ? t('rep.none') : minutes(time.toSolve)),
    line(t('rep.timeTotal'), minutes(time.total)),
    line(t('rep.hints'), String(hints)),
    line(t('rep.reveals'), String(reveals)),
  ];

  if (runs.length > 0) {
    blocks.push(
      { kind: 'heading', text: t('rep.runs') },
      {
        kind: 'table',
        head: [t('rep.col.n'), t('rep.col.time'), t('rep.col.verdict'), t('rep.col.miscon'), t('rep.col.help')],
        widths: [6, 14, 22, 40, 18],
        rows: runs.map((r, i) => [
          String(i + 1),
          minutes(r.seconds),
          t(`me.v.${r.verdict}`),
          r.misconceptions.map((m) => m.name).join('\n') || t('rep.none'),
          `${r.hints} / ${r.reveals}`,
        ]),
      },
    );
  }

  if (caught.size > 0) {
    blocks.push(
      { kind: 'heading', text: t('rep.miscons') },
      ...[...caught.values()].sort((a, b) => b.n - a.n).map((m) => ({ kind: 'para' as const, runs: [{ bold: m.name }, ` · ${t('rep.misconCount', { n: m.n })}`] })),
    );
  }
  blocks.push({ kind: 'para', muted: true, runs: [t('rep.footer')] });
  return blocks;
}

/** A file name Windows, macOS and Linux all accept. */
export function reportFileName(taskTitle: string, learner: string): string {
  const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return `${['Root Cause', safe(taskTitle), safe(learner)].filter(Boolean).join(' - ')}.docx`;
}

export function taskReportDocx(input: ReportInput): Uint8Array {
  return buildDocx(reportBlocks(input), { title: input.t('rep.title', { task: input.taskTitle }), lang: `${input.lang}-${REGION[input.lang]}` }, input.when);
}

const REGION: Record<Lang, string> = { en: 'GB', es: 'ES', fr: 'FR', ru: 'RU', zh: 'CN', hi: 'IN' };
