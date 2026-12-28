import { afterEach, describe, expect, it, vi } from 'vitest';
import { clock, JOURNAL_MAX, loadJournal, logRun, reportMarkdown, summarize, type Run } from '../src/ui/journal';

const run = (over: Partial<Run>): Run => ({
  at: '2026-12-28T10:00:00.000Z',
  section: 'lake',
  sectionTitle: 'The Green Lake',
  task: 'lake-2',
  taskTitle: 'Night | day',
  verdict: 'wrong',
  misconceptions: [],
  hints: 0,
  reveals: 0,
  seconds: 30,
  ...over,
});

describe('session journal', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps runs in this browser, the newest JOURNAL_MAX of them', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    for (let i = 0; i < JOURNAL_MAX + 3; i++) logRun(run({ seconds: i }));
    const kept = loadJournal();
    expect(kept).toHaveLength(JOURNAL_MAX);
    expect(kept[0].seconds).toBe(3);
  });

  it('reads an unreadable journal as empty', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{oops', setItem: () => {}, removeItem: () => {} });
    expect(loadJournal()).toEqual([]);
  });

  it('sums each case up to its first right-reason run', () => {
    const fert = { id: 'fert', name: 'Fertilizer is poison' };
    const s = summarize([
      run({ verdict: 'lucky', misconceptions: [fert], seconds: 40 }),
      run({ verdict: 'lucky', misconceptions: [fert], hints: 1, seconds: 70 }),
      run({ task: 'lake-1', taskTitle: 'First', verdict: 'deep', seconds: 20 }),
      run({ verdict: 'shallow', hints: 2, seconds: 95 }),
      run({ verdict: 'deep', hints: 2, reveals: 1, seconds: 130 }),
      run({ verdict: 'wrong', seconds: 400 }),
    ]);
    expect(s.runs).toBe(6);
    expect(s.deep).toBe(2);
    expect(s.lucky).toBe(2);
    const night = s.cases.find((c) => c.task === 'lake-2')!;
    expect(night.verdicts).toEqual(['lucky', 'lucky', 'shallow', 'deep']);
    expect(night.misconceptions).toEqual(['Fertilizer is poison']);
    expect([night.hints, night.reveals, night.seconds, night.solved]).toEqual([2, 1, 130, true]);
  });

  it('writes a Markdown table that a pipe in a title cannot break', () => {
    const md = reportMarkdown(summarize([run({ verdict: 'deep', seconds: 75 })]), {
      title: 'Session report',
      date: '28.12.2026',
      summary: '1 run',
      legend: 'legend',
      head: ['Case', 'Verdicts', 'Misconceptions', 'Help', 'Time'],
      none: 'none',
      mark: { deep: '✓', shallow: '◐', lucky: '!', wrong: '✗' },
    });
    const rows = md.split('\n').filter((l) => l.startsWith('|'));
    expect(rows).toHaveLength(3);
    expect(rows[2]).toBe('| The Green Lake · Night / day | ✓ | none | 0 | 1:15 |');
    expect(rows.every((r) => r.split('|').length === 7)).toBe(true);
  });

  it('shows time as minutes and seconds', () => {
    expect([clock(0), clock(59.6), clock(61), clock(3600)]).toEqual(['0:00', '1:00', '1:01', '60:00']);
  });
});
