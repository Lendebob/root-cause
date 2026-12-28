import { describe, expect, it } from 'vitest';
import { cleanProfile, mergeProfiles, PROFILE_LIMITS, sameProfile, type Profile } from '../src/community/profileDoc';
import type { Run } from '../src/ui/journal';

const run = (at: string, task = 'lake-1', over: Partial<Run> = {}): Run => ({
  at,
  section: 'lake',
  sectionTitle: 'The Green Lake',
  task,
  taskTitle: 'Fish',
  verdict: 'wrong',
  misconceptions: [],
  hints: 0,
  reveals: 0,
  seconds: 30,
  ...over,
});

describe('learner profiles', () => {
  it('merge a device and a profile: the most stars, every run once, in time order', () => {
    const device: Profile = { progress: { 'lake-1': 1, 'lake-2': 3 }, runs: [run('2026-12-28T10:00:00Z'), run('2026-12-28T12:00:00Z', 'lake-2')], last: '#/play/lake/2', role: '', name: 'Анна Петрова', nameChanges: 0 };
    const cloud: Profile = { progress: { 'lake-1': 2, 'c-abc': 1 }, runs: [run('2026-12-28T10:00:00Z'), run('2026-12-27T09:00:00Z')], last: '#/task/abc', role: 'student', name: 'Анна', nameChanges: 1 };
    const m = mergeProfiles(device, cloud);
    expect(m.progress).toEqual({ 'lake-1': 2, 'lake-2': 3, 'c-abc': 1 });
    expect(m.runs.map((r) => r.at)).toEqual(['2026-12-27T09:00:00Z', '2026-12-28T10:00:00Z', '2026-12-28T12:00:00Z']);
    expect(m.last).toBe('#/play/lake/2');
    expect(mergeProfiles({ ...device, last: '' }, cloud).last).toBe('#/task/abc');
    // The profile's role wins, and so does its name with the changes it used: a new device cannot
    // reset the count. A device's name, and the more changes, fill a profile without one.
    expect(m.role).toBe('student');
    expect(m).toMatchObject({ name: 'Анна', nameChanges: 1 });
    expect(mergeProfiles(device, { ...cloud, name: '', nameChanges: 2 })).toMatchObject({ name: 'Анна Петрова', nameChanges: 2 });
    expect(mergeProfiles({ ...device, nameChanges: 1 }, { ...cloud, name: '', nameChanges: 0 }).nameChanges).toBe(1);
    expect(mergeProfiles({ ...device, role: 'teacher' }, { ...cloud, role: '' }).role).toBe('teacher');
  });

  it('read back only what the rules and the site accept', () => {
    const p = cleanProfile({
      progress: { 'lake-1': 3, 'lake-2': 7, 'bad key!': 2, 'lake-3': 1.5 },
      runs: [run('2026-12-28T10:00:00Z'), { at: 'x', verdict: 'great', task: 'lake-1' }, 'junk'],
      last: 'https://example.com',
      role: 'admin',
      name: 7,
    });
    expect(p.progress).toEqual({ 'lake-1': 3 });
    expect(p.runs).toHaveLength(1);
    expect(p.last).toBe('');
    expect(p.role).toBe('');
    expect(p.name).toBe('');
    expect(cleanProfile({ role: 'teacher', name: 'Мария Ивановна' })).toMatchObject({ role: 'teacher', name: 'Мария Ивановна' });
    expect(cleanProfile(null)).toEqual({ progress: {}, runs: [], last: '', role: '', name: '', nameChanges: 0 });
    expect(cleanProfile({ nameChanges: 9 }).nameChanges).toBe(2);
    expect(cleanProfile({ nameChanges: -1 }).nameChanges).toBe(0);
  });

  it('keep the latest runs within the profile’s limit', () => {
    const many = Array.from({ length: 260 }, (_, i) => run(`2026-12-28T10:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z`));
    expect(cleanProfile({ runs: many }).runs).toHaveLength(PROFILE_LIMITS.runs);
  });

  it('see when nothing changed, so no write is needed', () => {
    const a: Profile = { progress: { 'lake-1': 2 }, runs: [run('2026-12-28T10:00:00Z')], last: '#/play/lake/1', role: 'student', name: '', nameChanges: 0 };
    expect(sameProfile(a, { ...a, progress: { 'lake-1': 2 } })).toBe(true);
    expect(sameProfile(a, { ...a, progress: { 'lake-1': 3 } })).toBe(false);
    expect(sameProfile(a, { ...a, last: '' })).toBe(false);
    expect(sameProfile(a, { ...a, role: 'teacher' })).toBe(false);
    expect(sameProfile(a, { ...a, name: 'Анна' })).toBe(false);
    expect(sameProfile(a, { ...a, nameChanges: 1 })).toBe(false);
  });
});
