import { cloudEnabled, loadProfile, onUserChange, saveProfile, signOut } from '../community/cloud';
import { cleanProfile, mergeProfiles, PROFILE_LIMITS, sameProfile, type Profile } from '../community/profileDoc';
import { clearJournal, loadJournal, replaceJournal } from './journal';
import { clearLastCase, lastCaseHref, saveLastCase } from './lastCase';
import { loadProgress, saveProgress } from './progress';
import { onChange } from './store';

// Keeps a signed-in learner's profile and this device in step. On sign-in the two are merged; after
// that every change is written to the profile a few seconds later. On sign-out the device forgets
// it all, since it lives in the profile.

let uid: string | null = null;
/** What the profile holds, as last read or written; null until it has been read. */
let known: Profile | null = null;
let timer = 0;
let lastWrite = 0;

const onDevice = (): Profile => ({ progress: loadProgress(), runs: loadJournal(), last: lastCaseHref() ?? '' });

async function join(id: string) {
  uid = id;
  try {
    const cloud = cleanProfile(await loadProfile());
    if (uid !== id) return;
    known = cloud;
    const merged = mergeProfiles(onDevice(), cloud);
    saveProgress(merged.progress);
    replaceJournal(merged.runs);
    if (merged.last) saveLastCase(merged.last);
    schedule();
  } catch {
    // Offline or refused: the device keeps working, and the next change tries again.
    known = null;
  }
}

function schedule() {
  if (!uid) return;
  window.clearTimeout(timer);
  // The rules space profile writes at least 5 seconds apart.
  timer = window.setTimeout(() => void flush(), Math.max(1500, lastWrite + 6000 - Date.now()));
}

async function flush() {
  if (!uid) return;
  // Never write before the profile was read, or a new device would wipe what the profile holds.
  if (!known) return join(uid);
  const now = onDevice();
  const out = { ...now, runs: now.runs.slice(-PROFILE_LIMITS.runs) };
  if (sameProfile(out, known)) return;
  try {
    lastWrite = Date.now();
    await saveProfile(out);
    known = out;
  } catch {
    // Tried again on the next change.
  }
}

function leave() {
  uid = null;
  known = null;
  window.clearTimeout(timer);
  saveProgress({});
  clearJournal();
  clearLastCase();
}

let started = false;
/** Set while a Google account is signed in here, so a guest's visit never has to load Firebase Auth. */
const SIGNED = 'rootcause.signedIn';

function remembered(): boolean {
  try {
    return localStorage.getItem(SIGNED) === '1';
  } catch {
    return false;
  }
}

function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(SIGNED, '1');
    else localStorage.removeItem(SIGNED);
  } catch {
    // Without storage the next visit loads Auth when a page needs it.
  }
}

/** Starts following the signed-in user. Call once. */
export function startProfileSync(): void {
  if (started || !cloudEnabled) return;
  started = true;
  onChange(schedule);
  onUserChange((u) => {
    if (u === 'loading') return;
    const google = u && u.teacher ? u.uid : null;
    if (google && google !== uid) {
      remember(true);
      void join(google);
    } else if (!google && uid) {
      remember(false);
      leave();
    } else if (!google) remember(false);
  }, remembered());
}

/** Signs out after the last changes reached the profile. */
export async function signOutAndSave(): Promise<void> {
  window.clearTimeout(timer);
  if (uid && known) {
    const wait = lastWrite + 5200 - Date.now();
    if (wait > 0) await new Promise((r) => window.setTimeout(r, wait));
    await flush();
  }
  await signOut();
}
