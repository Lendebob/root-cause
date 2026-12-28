import type { Run } from '../ui/journal';
import { isCaseHref } from '../ui/lastCase';
import { isRole, NAME_CHANGES, NAME_MAX, type Role } from '../ui/me';
import type { Progress } from '../ui/progress';

// A profile in Firestore (profiles/{uid}): the role chosen at sign-in, the name for reports, stars
// per case, the latest runs and the case opened last. Pure data; cloud.ts reads and writes it,
// firestore.rules repeats the sizes.

export const PROFILE_LIMITS = { cases: 600, runs: 200 } as const;

export interface Profile {
  progress: Progress;
  runs: Run[];
  /** The case opened last, as a link inside the site, or ''. */
  last: string;
  /** '' for an account from before roles, until its owner chooses. */
  role: Role | '';
  /** The learner's full name for the reports they download, or ''. */
  name: string;
  /** How many times the name changed after it was first set, at most NAME_CHANGES. */
  nameChanges: number;
}

const CASE_ID = /^[A-Za-z0-9_-]{1,44}$/;
const VERDICTS = new Set(['deep', 'shallow', 'lucky', 'wrong']);
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(x) : 0);

function cleanProgress(x: unknown): Progress {
  const out: Progress = {};
  if (!x || typeof x !== 'object') return out;
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    if (Object.keys(out).length >= PROFILE_LIMITS.cases) break;
    if (CASE_ID.test(k) && Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 3) out[k] = v as number;
  }
  return out;
}

function cleanRun(x: unknown): Run | null {
  const r = x as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || typeof r.at !== 'string' || !VERDICTS.has(String(r.verdict))) return null;
  const task = str(r.task, 44);
  if (!CASE_ID.test(task)) return null;
  const miscon = Array.isArray(r.misconceptions) ? r.misconceptions : [];
  return {
    at: str(r.at, 30),
    section: str(r.section, 44),
    sectionTitle: str(r.sectionTitle, 120),
    task,
    taskTitle: str(r.taskTitle, 120),
    verdict: r.verdict as Run['verdict'],
    misconceptions: miscon
      .slice(0, 6)
      .map((m) => ({ id: str((m as Record<string, unknown>)?.id, 60), name: str((m as Record<string, unknown>)?.name, 160) }))
      .filter((m) => m.id && m.name),
    hints: num(r.hints),
    reveals: num(r.reveals),
    seconds: num(r.seconds),
    ...(typeof r.author === 'string' && r.author ? { author: str(r.author, 120) } : {}),
  };
}

const runKey = (r: Run) => `${r.at}|${r.section}|${r.task}`;

/** A profile as stored, or read back, cut to what the rules accept. */
export function cleanProfile(x: unknown): Profile {
  const d = (x ?? {}) as Record<string, unknown>;
  const runs = (Array.isArray(d.runs) ? d.runs : []).map(cleanRun).filter((r): r is Run => r !== null);
  return {
    progress: cleanProgress(d.progress),
    runs: runs.slice(-PROFILE_LIMITS.runs),
    last: isCaseHref(d.last) ? d.last : '',
    role: isRole(d.role) ? d.role : '',
    name: str(d.name, NAME_MAX),
    nameChanges: Math.min(NAME_CHANGES, num(d.nameChanges)),
  };
}

/**
 * This device's progress and the profile's, together: the most stars per case, every run once in
 * time order, this device's last case when it has one, and the profile's role. A name the profile
 * holds wins with its count, so signing in on a new device never resets the changes left.
 */
export function mergeProfiles(local: Profile, cloud: Profile, keepRuns = 500): Profile {
  const progress: Progress = { ...cloud.progress };
  for (const [k, v] of Object.entries(local.progress)) progress[k] = Math.max(progress[k] ?? 0, v);
  const byKey = new Map<string, Run>();
  for (const r of [...cloud.runs, ...local.runs]) byKey.set(runKey(r), r);
  const runs = [...byKey.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-keepRuns);
  const name = cloud.name
    ? { name: cloud.name, nameChanges: cloud.nameChanges }
    : { name: local.name, nameChanges: Math.max(local.nameChanges, cloud.nameChanges) };
  return { progress, runs, last: local.last || cloud.last, role: cloud.role || local.role, ...name };
}

/** True when a merge added nothing the profile lacks, so it needs no write. */
export function sameProfile(a: Profile, b: Profile): boolean {
  const keys = new Set([...Object.keys(a.progress), ...Object.keys(b.progress)]);
  for (const k of keys) if ((a.progress[k] ?? 0) !== (b.progress[k] ?? 0)) return false;
  const ra = a.runs.slice(-PROFILE_LIMITS.runs).map(runKey).join();
  const rb = b.runs.slice(-PROFILE_LIMITS.runs).map(runKey).join();
  return ra === rb && a.last === b.last && a.role === b.role && a.name === b.name && a.nameChanges === b.nameChanges;
}
