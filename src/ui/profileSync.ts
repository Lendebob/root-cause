import { cloudEnabled, loadProfile, onUserChange, saveProfile, signIn, signOut } from '../community/cloud';
import { cleanProfile, mergeProfiles, PROFILE_LIMITS, sameProfile, type Profile } from '../community/profileDoc';
import { clearDrafts } from './editorKeep';
import { clearJournal, loadJournal, replaceJournal } from './journal';
import { clearLastCase, lastCaseHref, saveLastCase } from './lastCase';
import { loadName, loadNameChanges, loadRole, saveRole, setName, type Role } from './me';
import { loadProgress, saveProgress } from './progress';
import { notifyChange, onChange } from './store';

// Keeps a signed-in profile and this device in step. On sign-in the two are merged; after that every
// change is written to the profile a few seconds later. On sign-out the device forgets it all, since
// it lives in the profile. The role comes from the profile once it has one; a new account takes the
// role of the button its owner signed in with.

let uid: string | null = null;
/** What the profile holds, as last read or written; null until it has been read. */
let known: Profile | null = null;
let timer = 0;
let lastWrite = 0;
/** The role of the sign-in button pressed, for an account that has none yet. */
let pending: Role | null = null;

// Whose data the device holds. Another account's never joins this one's profile, whatever order
// sign-in and sign-out finish in; a guest's (no owner) does, so play before signing in is kept.
const OWNER = 'rootcause.deviceOwner';
function owner(): string | null {
  try {
    return localStorage.getItem(OWNER);
  } catch {
    return null;
  }
}
function setOwner(id: string | null) {
  try {
    if (id) localStorage.setItem(OWNER, id);
    else localStorage.removeItem(OWNER);
  } catch {
    // Without storage there is nothing left on the device to mix up.
  }
}

const onDevice = (): Profile => ({ progress: loadProgress(), runs: loadJournal(), last: lastCaseHref() ?? '', role: loadRole() ?? '', name: loadName(), nameChanges: loadNameChanges() });

async function join(id: string) {
  uid = id;
  try {
    const cloud = cleanProfile(await loadProfile());
    if (uid !== id) return;
    const prev = owner();
    if (prev && prev !== id) forget();
    known = cloud;
    const merged = mergeProfiles(onDevice(), cloud);
    saveProgress(merged.progress);
    replaceJournal(merged.runs);
    if (merged.last) saveLastCase(merged.last);
    saveRole(cloud.role || pending || merged.role || null);
    pending = null;
    setName(merged.name, merged.nameChanges);
    setOwner(id);
    // The profile has been read: pages that wait for it (the role chooser) can show.
    notifyChange();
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
  // Never write what another account left on the device.
  if (owner() !== uid) return;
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
  forget();
}

/** Clears an account's data from the device: it lives in the account's profile. */
function forget() {
  setOwner(null);
  saveProgress({});
  clearJournal();
  clearLastCase();
  saveRole(null);
  setName('', 0);
  // A teacher's unpublished drafts are theirs too.
  clearDrafts();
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
  // A role belongs to an account: a guest has none, even if an old sign-in left one behind.
  if (!remembered()) saveRole(null);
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
    } else if (!google) {
      // A session that ended without a sign-out here (it expired, or another tab signed out)
      // leaves the device as a sign-out does: the account's data lives in its profile.
      if (remembered()) leave();
      remember(false);
      saveRole(null);
    }
  }, remembered());
}

/** Whether the signed-in profile has been read, so its role is known. */
export const profileRead = () => known !== null;

/** Signs in with Google; an account without a role yet takes this one. */
export async function signInAs(role: Role): Promise<void> {
  pending = role;
  try {
    await signIn();
  } catch (e) {
    pending = null;
    throw e;
  }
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
