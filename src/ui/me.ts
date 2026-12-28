import { notifyChange, useStoreVersion } from './store';

// Who the learner is on this site: the role chosen at sign-in (a student or a teacher) and the
// full name they type for reports. Kept on the device and, signed in, in their profile.
//
// The first name is free; after that it can change NAME_CHANGES times, so a report cannot be
// handed in under a classmate's name by renaming the profile at will. The rules check the count.

export type Role = 'student' | 'teacher';
export const NAME_MAX = 80;
export const NAME_CHANGES = 2;

const ROLE = 'rootcause.role.v1';
const NAME = 'rootcause.name.v1';
const CHANGES = 'rootcause.nameChanges.v1';

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null || value === '') localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Without storage the choice lasts for the page only.
  }
};

export const isRole = (x: unknown): x is Role => x === 'student' || x === 'teacher';

/** The role, or null when none was chosen (a guest, or an account from before roles). */
export function loadRole(): Role | null {
  const x = read(ROLE);
  return isRole(x) ? x : null;
}

export function saveRole(role: Role | null): void {
  if (role === loadRole()) return;
  write(ROLE, role);
  notifyChange();
}

export function loadName(): string {
  return (read(NAME) ?? '').slice(0, NAME_MAX);
}

/** How many times the name has changed since it was first set, 0 to NAME_CHANGES. */
export function loadNameChanges(): number {
  const n = Number(read(CHANGES) ?? 0);
  return Number.isInteger(n) ? Math.min(NAME_CHANGES, Math.max(0, n)) : 0;
}

/** The name and its count as the profile holds them: on sign-in, and cleared on sign-out. */
export function setName(name: string, changes: number): void {
  const next = name.slice(0, NAME_MAX);
  const count = Math.min(NAME_CHANGES, Math.max(0, Math.round(changes) || 0));
  if (next === loadName() && count === loadNameChanges()) return;
  write(NAME, next);
  write(CHANGES, count > 0 ? String(count) : null);
  notifyChange();
}

/** Whether `name` may replace the current one: free the first time, then NAME_CHANGES times. */
export function canRename(name: string): boolean {
  const next = name.trim().slice(0, NAME_MAX);
  const now = loadName();
  return next.length > 0 && next !== now && (now === '' || loadNameChanges() < NAME_CHANGES);
}

/** Sets the name typed in the profile, counting the change; false when it may not change. */
export function rename(name: string): boolean {
  if (!canRename(name)) return false;
  const now = loadName();
  setName(name.trim(), loadNameChanges() + (now === '' ? 0 : 1));
  return true;
}

/** The role, read again whenever it changes. */
export function useRole(): Role | null {
  useStoreVersion();
  return loadRole();
}
