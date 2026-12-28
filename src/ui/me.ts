import { notifyChange, useStoreVersion } from './store';

// Who the learner is on this site: the role chosen at sign-in (a student or a teacher) and the
// full name they type for reports. Kept on the device and, signed in, in their profile.

export type Role = 'student' | 'teacher';
export const NAME_MAX = 80;

const ROLE = 'rootcause.role.v1';
const NAME = 'rootcause.name.v1';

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

export function saveName(name: string): void {
  const next = name.slice(0, NAME_MAX);
  if (next === loadName()) return;
  write(NAME, next);
  notifyChange();
}

/** The role, read again whenever it changes. */
export function useRole(): Role | null {
  useStoreVersion();
  return loadRole();
}
