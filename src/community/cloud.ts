import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore/lite';
import type { Profile } from './profileDoc';
import { useSyncExternalStore } from 'react';
import { sectionFromDoc, type CloudSection, type SectionFields } from './section';
import type { Pack } from '../engine/types';
import type { Lang } from '../i18n';
import { draftPrompt, draftSchema, GEMINI_MODELS, readDraft, readSectionDraft, sectionPrompt, sectionSchema, spendDraft } from './gemini';
import { fromDoc, type CommunityTask, type TaskFields } from './task';

// Teacher sections, tasks and ratings live in Firestore. Teachers sign in with Google; anyone else
// who rates a task gets an invisible anonymous account at that moment, with no name or e-mail
// address. Everything here is loaded on first use, so the cases and the landing page never wait
// for Firebase. Without a config (a copy of the site built without .env.local) the site works as
// before and the teacher pages say the service is off. What may be read and written is decided by
// firestore.rules, not here.

const env = import.meta.env;

export const firebaseConfig = env.VITE_FIREBASE_API_KEY
  ? {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    }
  : null;

export const cloudEnabled = firebaseConfig !== null;
/**
 * The AI helper for teachers. "gemini": Gemini through Firebase AI Logic, on the free Spark plan.
 * "claude" (or the older "on"): the draftTask Cloud Function, which needs the Blaze plan and an
 * Anthropic key. Anything else: no helper.
 */
const helper = env.VITE_AI_HELPER === 'gemini' ? 'gemini' : env.VITE_AI_HELPER === 'claude' || env.VITE_AI_HELPER === 'on' ? 'claude' : 'off';
export const aiProvider: 'gemini' | 'claude' | 'off' = cloudEnabled ? helper : 'off';
export const aiEnabled = aiProvider !== 'off';
const region = env.VITE_FUNCTIONS_REGION || 'europe-west1';
/** Local development against the Firebase emulators (npm run dev:emulator); never in a real build. */
const emulator = env.VITE_FIREBASE_EMULATOR === 'on';

/** Writes are spaced this far apart per user; the rules enforce the same gap. */
export const WRITE_GAP_S = 20;

let appPromise: Promise<FirebaseApp> | null = null;
function app(): Promise<FirebaseApp> {
  if (!firebaseConfig) return Promise.reject(new Error('cloud-off'));
  appPromise ??= (async () => {
    const { initializeApp } = await import('firebase/app');
    const a = initializeApp(firebaseConfig);
    // App Check proves requests come from this site, so the database and the Gemini quota can't be
    // used from elsewhere. The key is a Google Cloud Fraud Defense (reCAPTCHA Enterprise) site key;
    // it needs no secret, and AI Logic refuses requests without a token.
    if (env.VITE_RECAPTCHA_SITE_KEY) {
      const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import('firebase/app-check');
      initializeAppCheck(a, { provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
    }
    return a;
  })();
  return appPromise;
}

let dbPromise: Promise<Firestore> | null = null;
const db = () =>
  (dbPromise ??= app().then(async (a) => {
    const { connectFirestoreEmulator, getFirestore } = await import('firebase/firestore/lite');
    const d = getFirestore(a);
    if (emulator) connectFirestoreEmulator(d, '127.0.0.1', 8085);
    return d;
  }));
const fs = () => import('firebase/firestore/lite');

let authPromise: Promise<Auth> | null = null;
function auth(): Promise<Auth> {
  authPromise ??= app().then(async (a) => {
    const { connectAuthEmulator, getAuth, onAuthStateChanged } = await import('firebase/auth');
    const au = getAuth(a);
    if (emulator) connectAuthEmulator(au, 'http://127.0.0.1:9099', { disableWarnings: true });
    onAuthStateChanged(au, (u) => setUser(u ? { uid: u.uid, teacher: !u.isAnonymous, name: u.isAnonymous ? '' : (u.displayName ?? '') } : null));
    return au;
  });
  return authPromise;
}

// Who is signed in: a teacher (Google) or an anonymous rater. Only the account id is stored with what
// they write; the Google name is shown on the profile page of this browser and never saved.
export type User = { uid: string; teacher: boolean; name: string };
type UserState = User | null | 'loading';
let user: UserState = cloudEnabled ? 'loading' : null;
const listeners = new Set<() => void>();
function setUser(u: User | null) {
  user = u;
  for (const l of listeners) l();
}

/** The signed-in user: 'loading' until Firebase has checked, then a user or null. */
export function useUser(): UserState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      if (cloudEnabled) void auth().catch(() => setUser(null));
      return () => listeners.delete(l);
    },
    () => user,
  );
}

/**
 * Calls `f` with the user now and on every change; returns the way to stop. With `start`, Firebase
 * Auth is loaded now; without it, `f` hears of a user only once a page has loaded Auth itself.
 */
export function onUserChange(f: (u: UserState) => void, start = true): () => void {
  const l = () => f(user);
  listeners.add(l);
  if (cloudEnabled && start) void auth().catch(() => setUser(null));
  l();
  return () => listeners.delete(l);
}

/** The signed-in learner's profile as stored, or null when there is none yet. */
export async function loadProfile(): Promise<unknown> {
  const uid = await teacherUid();
  const { doc, getDoc } = await fs();
  const snap = await getDoc(doc(await db(), 'profiles', uid));
  return snap.exists() ? snap.data() : null;
}

/** Replaces the signed-in learner's profile; the rules space writes at least 5 seconds apart. */
export async function saveProfile(p: Profile): Promise<void> {
  const uid = await teacherUid();
  const { doc, serverTimestamp, setDoc } = await fs();
  await setDoc(doc(await db(), 'profiles', uid), { progress: p.progress, runs: p.runs, last: p.last, role: p.role, name: p.name, nameChanges: p.nameChanges, updated: serverTimestamp() });
}

export async function signIn(): Promise<void> {
  const au = await auth();
  const { GoogleAuthProvider, signInWithCredential, signInWithPopup } = await import('firebase/auth');
  if (emulator) {
    // The auth emulator accepts a made-up Google account, so local testing needs no real sign-in.
    // A second made-up account, for trying the site as someone else: localStorage rootcause.emuUser.
    const sub = localStorage.getItem('rootcause.emuUser') || 'local-teacher';
    await signInWithCredential(au, GoogleAuthProvider.credential(JSON.stringify({ sub, email: `${sub}@example.test` })));
    return;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(au, provider);
}

export async function signOut(): Promise<void> {
  const { signOut: out } = await import('firebase/auth');
  await out(await auth());
}

/** The teacher's account id; an anonymous rater is not a teacher. */
async function teacherUid(): Promise<string> {
  const au = await auth();
  await au.authStateReady();
  if (!au.currentUser || au.currentUser.isAnonymous) throw new Error('signed-out');
  return au.currentUser.uid;
}

/** The account id of whoever is signed in, or null. Never creates an account. */
async function knownUid(): Promise<string | null> {
  const au = await auth();
  await au.authStateReady();
  return au.currentUser?.uid ?? null;
}

/** The account id to rate with: the signed-in one, or a new anonymous one with no details at all. */
async function raterUid(): Promise<string> {
  const au = await auth();
  await au.authStateReady();
  if (au.currentUser) return au.currentUser.uid;
  const { signInAnonymously } = await import('firebase/auth');
  return (await signInAnonymously(au)).user.uid;
}

const parse = (snap: { id: string; data: () => Record<string, unknown> | undefined }) => {
  const d = snap.data();
  return d ? fromDoc(snap.id, d) : null;
};
const only = (xs: (CommunityTask | null)[]) => xs.filter((x): x is CommunityTask => x !== null);

/**
 * The public tasks of a section. A section shared by link (`linked`) also lists its tasks shared
 * by link: whoever has the section's link has theirs too.
 */
export async function listSection(packId: string, linked = false): Promise<CommunityTask[]> {
  const { collection, getDocs, limit, query, where } = await fs();
  const tasks = collection(await db(), 'tasks');
  const of = (status: 'public' | 'link') => getDocs(query(tasks, where('packId', '==', packId), where('status', '==', status), limit(100)));
  const snaps = await Promise.all(linked ? [of('public'), of('link')] : [of('public')]);
  return only(snaps.flatMap((s) => s.docs.map(parse)));
}

/** Public tasks with enough ratings to be considered for the map. */
export async function listRated(minRatings: number): Promise<CommunityTask[]> {
  const { collection, getDocs, limit, query, where } = await fs();
  const q = query(collection(await db(), 'tasks'), where('status', '==', 'public'), where('ratingCount', '>=', minRatings), limit(200));
  return only((await getDocs(q)).docs.map(parse));
}

/** Every public task, for the page that lists them all. */
export async function listPublic(): Promise<CommunityTask[]> {
  const { collection, getDocs, limit, query, where } = await fs();
  const q = query(collection(await db(), 'tasks'), where('status', '==', 'public'), limit(300));
  return only((await getDocs(q)).docs.map(parse));
}

/** The signed-in teacher's tasks, drafts included. */
export async function listMine(): Promise<CommunityTask[]> {
  const uid = await teacherUid();
  const { collection, getDocs, limit, query, where } = await fs();
  const q = query(collection(await db(), 'tasks'), where('ownerUid', '==', uid), limit(100));
  return only((await getDocs(q)).docs.map(parse));
}

export async function getTask(id: string): Promise<CommunityTask | null> {
  // A draft can be read only by its author; for anyone else the rules refuse, which means "not found".
  if (!cloudEnabled) return null;
  const { doc, getDoc } = await fs();
  try {
    await auth();
  } catch {
    // Reading a public task needs no account.
  }
  const snap = await getDoc(doc(await db(), 'tasks', id));
  return snap.exists() ? parse(snap) : null;
}

/** Seconds until the next write is allowed, from the user's last write. */
export async function waitBeforeWrite(): Promise<number> {
  const uid = await teacherUid();
  const { doc, getDoc } = await fs();
  const snap = await getDoc(doc(await db(), 'limits', uid));
  const last = (snap.data()?.last as { toMillis?: () => number } | undefined)?.toMillis?.();
  if (!last) return 0;
  return Math.max(0, Math.ceil(WRITE_GAP_S - (Date.now() - last) / 1000));
}

/** Creates or updates a task; see writes.ts. */
export async function saveTask(fields: TaskFields, id?: string): Promise<string> {
  const uid = await teacherUid();
  const { writeTask } = await import('./writes');
  return writeTask(await db(), uid, fields, id);
}

export async function deleteTask(id: string): Promise<void> {
  const { deleteDoc, doc } = await fs();
  await deleteDoc(doc(await db(), 'tasks', id));
}

export type Totals = { ratingSum: number; ratingCount: number };

/** This browser's rating of a task (a teacher's, or a built-in case's), 0 when none. */
async function ratingAt(path: [string, string]): Promise<number> {
  if (!cloudEnabled) return 0;
  const uid = await knownUid();
  if (!uid) return 0;
  const { doc, getDoc } = await fs();
  const v = (await getDoc(doc(await db(), path[0], path[1], 'ratings', uid))).data()?.value;
  return typeof v === 'number' ? v : 0;
}

export const myRating = (taskId: string) => ratingAt(['tasks', taskId]);
export const myCaseRating = (caseId: string) => ratingAt(['caseStats', caseId]);

/** Rates a teacher's task from 1 to 5; see writes.ts. */
export async function rateTask(taskId: string, value: number): Promise<Totals> {
  const uid = await raterUid();
  const { writeRating } = await import('./writes');
  return writeRating(await db(), uid, taskId, value);
}

/** Rates a built-in case ("lake-1") from 1 to 5; see writes.ts. */
export async function rateCase(caseId: string, value: number): Promise<Totals> {
  const uid = await raterUid();
  const { writeCaseRating } = await import('./writes');
  return writeCaseRating(await db(), uid, caseId, value);
}

/** The ratings totals of built-in cases, by case id; cases nobody rated yet are left out. */
export async function caseTotals(caseIds: string[]): Promise<Record<string, Totals>> {
  if (!cloudEnabled || caseIds.length === 0) return {};
  const { collection, documentId, getDocs, query, where } = await fs();
  const out: Record<string, Totals> = {};
  // A query takes up to 30 ids at once.
  for (let i = 0; i < caseIds.length; i += 30) {
    const q = query(collection(await db(), 'caseStats'), where(documentId(), 'in', caseIds.slice(i, i + 30)));
    for (const d of (await getDocs(q)).docs) {
      const { ratingSum, ratingCount } = d.data();
      if (Number.isInteger(ratingSum) && Number.isInteger(ratingCount)) out[d.id] = { ratingSum, ratingCount };
    }
  }
  return out;
}

const parseSection = (snap: { id: string; data: () => Record<string, unknown> | undefined }) => {
  const d = snap.data();
  return d ? sectionFromDoc(snap.id, d) : null;
};
const sections = (xs: (CloudSection | null)[]) => xs.filter((x): x is CloudSection => x !== null);

/** Every public section written by teachers. */
export async function listSections(): Promise<CloudSection[]> {
  if (!cloudEnabled) return [];
  const { collection, getDocs, limit, query, where } = await fs();
  const q = query(collection(await db(), 'sections'), where('status', '==', 'public'), limit(200));
  return sections((await getDocs(q)).docs.map(parseSection));
}

/** The signed-in teacher's sections, drafts included. */
export async function listMySections(): Promise<CloudSection[]> {
  const uid = await teacherUid();
  const { collection, getDocs, limit, query, where } = await fs();
  const q = query(collection(await db(), 'sections'), where('ownerUid', '==', uid), limit(100));
  return sections((await getDocs(q)).docs.map(parseSection));
}

export async function getSection(id: string): Promise<CloudSection | null> {
  if (!cloudEnabled) return null;
  const { doc, getDoc } = await fs();
  try {
    await auth();
  } catch {
    // Reading a public section needs no account.
  }
  const snap = await getDoc(doc(await db(), 'sections', id));
  return snap.exists() ? parseSection(snap) : null;
}

/** Creates or updates a section; see writes.ts. */
export async function saveSection(fields: SectionFields, id?: string): Promise<string> {
  const uid = await teacherUid();
  const { writeSection } = await import('./writes');
  return writeSection(await db(), uid, fields, id);
}

export async function deleteSection(id: string): Promise<void> {
  const { deleteDoc, doc } = await fs();
  await deleteDoc(doc(await db(), 'sections', id));
}

/** Thrown when the day's drafts are used up; the editor says so. */
export class DailyLimit extends Error {
  code = 'resource-exhausted';
}

/**
 * Asks the AI helper for a draft, in the shape draft.ts reads. Gemini is called from this browser
 * and counted on this device; the Cloud Function counts per account on the server.
 */
// Gemini needs no sign-in: App Check ties each request to this site and spendDraft caps a device's
// drafts, so a guest can try the editors. The Claude function counts drafts per account instead.
export async function draftWithAi(input: { pack: Pack; lang: Lang; idea: string }): Promise<unknown> {
  if (aiProvider === 'claude') {
    await teacherUid();
    const { getFunctions, httpsCallable } = await import('firebase/functions');
    const call = httpsCallable(getFunctions(await app(), region), 'draftTask', { timeout: 120_000 });
    return (await call({ packId: input.pack.id, lang: input.lang, idea: input.idea })).data;
  }
  return readDraft(await gemini(draftPrompt(input.pack, input.lang), draftSchema(input.pack), `The teacher's idea:\n${input.idea}`));
}

/** Asks Gemini for a whole model for a new section, from the teacher's topic; see sectionDraft.ts. */
export async function draftSectionWithAi(input: { discipline: string; lang: Lang; idea: string }): Promise<unknown> {
  // A whole model takes the model a while; a low thinking level keeps it to well under a minute.
  return readSectionDraft(await gemini(sectionPrompt(input.discipline, input.lang), sectionSchema(), `The teacher's topic:\n${input.idea}`, 'LOW'));
}

/** One JSON answer from Gemini, counted against this device's drafts for the day. */
async function gemini(systemInstruction: string, schema: unknown, prompt: string, thinking?: 'LOW'): Promise<string> {
  if (!spendDraft()) throw new DailyLimit('daily-limit');
  const { getAI, getGenerativeModel, GoogleAIBackend, ThinkingLevel } = await import('firebase/ai');
  const ai = getAI(await app(), { backend: new GoogleAIBackend() });
  let last: unknown = null;
  for (const model of GEMINI_MODELS) {
    try {
      const m = getGenerativeModel(ai, {
        model,
        systemInstruction,
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: schema as Record<string, unknown>,
          // Thinking levels are a Gemini 3 setting; 2.5 refuses them.
          ...(thinking && model.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: ThinkingLevel[thinking] } } : {}),
        },
      });
      return (await m.generateContent(prompt)).response.text();
    } catch (e) {
      last = e;
      // A model this project can't use: try the next one. Anything else is the answer.
      if ((e as { customErrorData?: { status?: number } }).customErrorData?.status !== 404) throw e;
    }
  }
  throw last;
}

/** A short code for an error, for the message shown to the teacher. */
export function errorCode(e: unknown): string {
  const code = (e as { code?: unknown })?.code;
  if (typeof code === 'string') return code.replace(/^(firestore|auth|functions|AI)\//, '');
  return e instanceof Error ? e.message : 'unknown';
}
