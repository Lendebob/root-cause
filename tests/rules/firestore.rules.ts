import { initializeApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore/lite';
import { beforeAll, describe, expect, it } from 'vitest';
import { emptySection, toStored, type SectionFields } from '../../src/community/section';
import { emptyFields, toStoredTask, type TaskFields } from '../../src/community/task';
import { writeCaseRating, writeRating, writeSection, writeTask } from '../../src/community/writes';

// firestore.rules against the Firestore emulator, through the same writes the site makes.
// Run with: npm run test:rules (starts the emulator, runs this file, stops it).

const PROJECT = 'demo-root-cause';
const HOST = '127.0.0.1';
const PORT = 8085;
const REST = `http://${HOST}:${PORT}`;

let apps = 0;
function client(token?: { user_id: string; firebase: { sign_in_provider: 'google.com' | 'anonymous' } }): Firestore {
  const db = getFirestore(initializeApp({ projectId: PROJECT, apiKey: 'demo' }, `client-${apps++}`));
  connectFirestoreEmulator(db, HOST, PORT, token ? { mockUserToken: token } : {});
  return db;
}
/** A teacher signed in with Google; without a uid, someone not signed in at all. */
const as = (uid?: string) => client(uid ? { user_id: uid, firebase: { sign_in_provider: 'google.com' } } : undefined);
/** Someone with the site's invisible anonymous sign-in: a rater, never a teacher. */
const asAnonymous = (uid: string) => client({ user_id: uid, firebase: { sign_in_provider: 'anonymous' } });

/** Moves a user's last write into the past, as if 20 seconds had gone by. Bypasses the rules. */
async function later(uid: string) {
  const url = `${REST}/v1/projects/${PROJECT}/databases/(default)/documents/limits/${uid}?updateMask.fieldPaths=last`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { last: { timestampValue: '2020-01-01T00:00:00Z' } } }),
  });
  if (!res.ok) throw new Error(`later(${uid}): ${res.status}`);
}

async function denied(p: Promise<unknown>) {
  await expect(p).rejects.toMatchObject({ code: 'permission-denied' });
}

function task(over: Partial<TaskFields> = {}): TaskFields {
  return {
    ...emptyFields('lake', 'en'),
    title: 'Fish in the pond',
    brief: 'A farm next to the school pond starts using much more fertiliser. By August, the caretaker finds dead fish on the shore.',
    question: 'What happens to the fish, and why?',
    change: { var: 'fert', dir: 1 },
    target: 'fish',
    keyPath: ['fert', 'algae', 'decomp', 'oxygen', 'fish'],
    extras: ['boats'],
    hints: ['Start with what fertiliser feeds.'],
    ...over,
  };
}

function section(over: Partial<SectionFields> = {}): SectionFields {
  return {
    ...emptySection('en', 'history'),
    title: 'The printing press',
    about: 'How cheaper books changed who could read, and what people argued about, in sixteenth-century Europe.',
    variables: [
      { id: 'v1', label: 'Printing presses', desc: '' },
      { id: 'v2', label: 'Price of books', desc: 'What one book costs.' },
      { id: 'v3', label: 'People who read', desc: '' },
    ],
    links: [
      { from: 'v1', to: 'v2', sign: -1, strength: 2, why: 'More presses make each copy cheaper.' },
      { from: 'v2', to: 'v3', sign: -1, strength: 2, why: 'Cheaper books reach more homes.' },
    ],
    ...over,
  };
}

/** The biggest section the rules allow, with every text at the editor's longest. */
function biggest(): SectionFields {
  const ids = Array.from({ length: 12 }, (_, i) => `v${i + 1}`);
  return section({
    about: 'a'.repeat(700),
    variables: ids.map((id) => ({ id, label: `Variable ${id} `.padEnd(60, 'x'), desc: 'd'.repeat(200) })),
    links: ids.flatMap((id, i) =>
      [1, 2].map((k) => ({ from: id, to: ids[(i + k) % 12], sign: (k === 1 ? 1 : -1) as 1 | -1, strength: 2 as const, why: 'w'.repeat(300) })),
    ),
  });
}

/** A hand-made create, to try shapes the site never sends. */
function rawCreate(db: Firestore, uid: string, id: string, data: Record<string, unknown>) {
  return runTransaction(db, async (tx) => {
    const c = await tx.get(doc(db, 'limits', uid));
    tx.set(doc(db, 'limits', uid), { last: serverTimestamp(), count: ((c.data()?.count as number) ?? 0) + 1 });
    tx.set(doc(db, 'tasks', id), {
      ...toStoredTask(task()),
      ownerUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ratingSum: 0,
      ratingCount: 0,
      ...data,
    });
  });
}

const alice = as('alice');
const bob = as('bob');
const carol = as('carol');
const guest = as();

beforeAll(async () => {
  const res = await fetch(`${REST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  if (!res.ok) throw new Error('could not clear the emulator');
});

describe('tasks', () => {
  it('lets a signed-in teacher publish a task that anyone can read', async () => {
    expect(await writeTask(alice, 'alice', task())).toBe('alice_1');
    const snap = await getDoc(doc(guest, 'tasks', 'alice_1'));
    expect(snap.data()).toMatchObject({ ownerUid: 'alice', ratingSum: 0, ratingCount: 0, status: 'public' });
  });

  it('refuses tasks from people who are not signed in', async () => {
    await denied(writeTask(guest, 'nobody', task()));
  });

  it('spaces one teacher\'s writes 20 seconds apart', async () => {
    await denied(writeTask(alice, 'alice', task({ title: 'Second task' })));
    await later('alice');
    expect(await writeTask(alice, 'alice', task({ title: 'Second task' }))).toBe('alice_2');
  });

  it('keeps drafts to their author', async () => {
    const id = await writeTask(as('dora'), 'dora', task({ status: 'draft' }));
    await denied(getDoc(doc(guest, 'tasks', id)));
    await denied(getDoc(doc(bob, 'tasks', id)));
    expect((await getDoc(doc(as('dora'), 'tasks', id))).exists()).toBe(true);
    await denied(writeRating(bob, 'bob', id, 5));
  });

  it('opens a task shared by link for anyone with its id, and never lists it', async () => {
    const id = await writeTask(as('lena'), 'lena', task({ status: 'link', title: 'For my class only' }));
    expect((await getDoc(doc(guest, 'tasks', id))).exists()).toBe(true);
    const pub = await getDocs(query(collection(guest, 'tasks'), where('packId', '==', 'lake'), where('status', '==', 'public')));
    expect(pub.docs.map((d) => d.id)).not.toContain(id);
    await denied(getDocs(query(collection(guest, 'tasks'), where('status', '==', 'link'))));
    // A learner who has the link may rate it.
    expect(await writeRating(as('max'), 'max', id, 4)).toEqual({ ratingSum: 4, ratingCount: 1 });
  });

  it('refuses links, missing parts and fields of its own', async () => {
    await denied(writeTask(as('e1'), 'e1', task({ brief: `${task().brief} More at https://spam.example` })));
    await denied(writeTask(as('e2'), 'e2', task({ ownerName: 'cheap-pills.shop' })));
    await denied(writeTask(as('e3'), 'e3', task({ hints: [] })));
    await denied(writeTask(as('e4'), 'e4', task({ packId: 'nowhere' })));
    await denied(writeTask(as('e5'), 'e5', task({ keyPath: ['fert', '../x'] })));
    await denied(writeTask(as('e6'), 'e6', task({ title: 'x'.repeat(241) })));
    await denied(rawCreate(as('e7'), 'e7', 'e7_1', { admin: true }));
  });

  it('keeps materials to titles without links, each with an https address or none', async () => {
    const id = await writeTask(as('m1'), 'm1', task({
      materials: [
        { title: 'Biology 2e, chapter 46', url: 'https://openstax.org/books/biology-2e/pages/46-1' },
        { title: 'Notes from the class trip', url: '' },
      ],
    }));
    expect((await getDoc(doc(guest, 'tasks', id))).data()).toMatchObject({
      matTitles: ['Biology 2e, chapter 46', 'Notes from the class trip'],
      matUrls: ['https://openstax.org/books/biology-2e/pages/46-1', ''],
    });
    await denied(writeTask(as('m2'), 'm2', task({ materials: [{ title: 'Read it at cheap-pills.shop', url: '' }] })));
    await denied(writeTask(as('m3'), 'm3', task({ materials: [{ title: 'A page', url: 'http://example.org/page' }] })));
    await denied(writeTask(as('m4'), 'm4', task({ materials: [{ title: 'A page', url: 'https://example.org/a page' }] })));
    await denied(rawCreate(as('m5'), 'm5', 'm5_1', { matTitles: ['One book'], matUrls: [] }));
    await denied(rawCreate(as('m6'), 'm6', 'm6_1', { matTitles: Array(7).fill('A book'), matUrls: Array(7).fill('') }));
  });

  it('still takes a task without materials, as the earlier site wrote them', async () => {
    const { matTitles: _t, matUrls: _u, ...old } = toStoredTask(task());
    const db = as('m7');
    await runTransaction(db, async (tx) => {
      tx.set(doc(db, 'limits', 'm7'), { last: serverTimestamp(), count: 1 });
      tx.set(doc(db, 'tasks', 'm7_1'), { ...old, ownerUid: 'm7', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ratingSum: 0, ratingCount: 0 });
    });
    expect((await getDoc(doc(guest, 'tasks', 'm7_1'))).exists()).toBe(true);
  });

  it('refuses a task that starts with ratings, or claims someone else', async () => {
    await denied(rawCreate(as('f1'), 'f1', 'f1_1', { ratingSum: 50, ratingCount: 10 }));
    await denied(rawCreate(as('f2'), 'f2', 'f2_1', { ownerUid: 'alice' }));
  });

  it('allows one new task per write, under the id the counter gives', async () => {
    await denied(rawCreate(as('g1'), 'g1', 'g1_7', {}));
    const db = as('g2');
    const two = writeBatch(db);
    two.set(doc(db, 'limits', 'g2'), { last: serverTimestamp(), count: 1 });
    for (const id of ['g2_1', 'g2_x']) {
      two.set(doc(db, 'tasks', id), { ...task(), ownerUid: 'g2', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ratingSum: 0, ratingCount: 0 });
    }
    await denied(two.commit());
  });

  it('lets only the author edit or delete, and never the ratings', async () => {
    await later('alice');
    await denied(writeTask(bob, 'bob', task({ title: 'Taken over' }), 'alice_1'));
    await denied(updateDoc(doc(alice, 'tasks', 'alice_1'), { ratingCount: 99, ratingSum: 495 }));
    await denied(deleteDoc(doc(bob, 'tasks', 'alice_1')));
    expect(await writeTask(alice, 'alice', task({ title: 'Fish in the school pond' }), 'alice_1')).toBe('alice_1');
    await later('alice');
    await denied(writeTask(alice, 'alice', task({ packId: 'market' }), 'alice_1'));
    // An edit has to move the counter too, or edits could be sent without a pause.
    await denied(updateDoc(doc(alice, 'tasks', 'alice_1'), { title: 'Quick edit', updatedAt: serverTimestamp() }));
  });

  it('lists public tasks for everyone and a teacher\'s own drafts for them', async () => {
    const pub = await getDocs(query(collection(guest, 'tasks'), where('packId', '==', 'lake'), where('status', '==', 'public')));
    expect(pub.docs.map((d) => d.id)).toEqual(expect.arrayContaining(['alice_1', 'alice_2']));
    await denied(getDocs(collection(guest, 'tasks')));
    const mine = await getDocs(query(collection(as('dora'), 'tasks'), where('ownerUid', '==', 'dora')));
    expect(mine.size).toBe(1);
  });
});

describe('ratings', () => {
  it('moves the totals by exactly the rating given, once per person', async () => {
    expect(await writeRating(bob, 'bob', 'alice_1', 5)).toEqual({ ratingSum: 5, ratingCount: 1 });
    expect(await writeRating(bob, 'bob', 'alice_1', 3)).toEqual({ ratingSum: 3, ratingCount: 1 });
    expect(await writeRating(carol, 'carol', 'alice_1', 4)).toEqual({ ratingSum: 7, ratingCount: 2 });
    expect((await getDoc(doc(guest, 'tasks', 'alice_1'))).data()).toMatchObject({ ratingSum: 7, ratingCount: 2 });
  });

  it('refuses ratings out of range, on one\'s own task, or without the rating itself', async () => {
    await denied(writeRating(carol, 'carol', 'alice_2', 6));
    await denied(writeRating(carol, 'carol', 'alice_2', 0));
    await denied(writeRating(alice, 'alice', 'alice_2', 5));
    await denied(updateDoc(doc(bob, 'tasks', 'alice_2'), { ratingSum: 100, ratingCount: 1 }));
    await denied(setDoc(doc(bob, 'tasks', 'alice_2', 'ratings', 'bob'), { value: 5, at: serverTimestamp() }));
    await denied(writeRating(bob, 'carol', 'alice_2', 5));
  });

  it('keeps each rating private to the person who gave it', async () => {
    expect((await getDoc(doc(bob, 'tasks', 'alice_1', 'ratings', 'bob'))).data()).toMatchObject({ value: 3 });
    await denied(getDoc(doc(carol, 'tasks', 'alice_1', 'ratings', 'bob')));
    await denied(getDoc(doc(guest, 'tasks', 'alice_1', 'ratings', 'bob')));
    await denied(deleteDoc(doc(bob, 'tasks', 'alice_1', 'ratings', 'bob')));
  });
});

describe('learner profiles', () => {
  const run = { at: '2026-12-28T10:00:00.000Z', section: 'lake', sectionTitle: 'The Green Lake', task: 'lake-1', taskTitle: 'Fish', verdict: 'deep', misconceptions: [{ id: 'fert-toxic', name: 'Fertiliser poisons the fish' }], hints: 0, reveals: 0, seconds: 40 };
  const profile = (over: Record<string, unknown> = {}) => ({ progress: { 'lake-1': 3 }, runs: [run], last: '#/play/lake/1', updated: serverTimestamp(), ...over });
  /** Moves a profile's last write into the past, as if 5 seconds had gone by. Bypasses the rules. */
  async function aged(uid: string) {
    const url = `${REST}/v1/projects/${PROJECT}/databases/(default)/documents/profiles/${uid}?updateMask.fieldPaths=updated`;
    const res = await fetch(url, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { updated: { timestampValue: '2020-01-01T00:00:00Z' } } }) });
    if (!res.ok) throw new Error(`aged(${uid}): ${res.status}`);
  }

  it('let a learner signed in with Google keep and read their own', async () => {
    const dana = as('dana');
    await setDoc(doc(dana, 'profiles', 'dana'), profile());
    expect((await getDoc(doc(dana, 'profiles', 'dana'))).data()).toMatchObject({ progress: { 'lake-1': 3 }, last: '#/play/lake/1' });
    await aged('dana');
    await setDoc(doc(dana, 'profiles', 'dana'), profile({ progress: { 'lake-1': 3, 'lake-2': 1 } }));
  });

  it('keep the role chosen at sign-in and the name for reports', async () => {
    const ivy = as('ivy');
    await setDoc(doc(ivy, 'profiles', 'ivy'), profile({ role: 'student', name: 'Ivy Chen' }));
    expect((await getDoc(doc(ivy, 'profiles', 'ivy'))).data()).toMatchObject({ role: 'student', name: 'Ivy Chen' });
    await aged('ivy');
    await setDoc(doc(ivy, 'profiles', 'ivy'), profile({ role: 'teacher', name: 'Ivy Chen' }));
  });

  it('let the name change twice after it is first set, never more', async () => {
    const jo = as('jo');
    // An old profile, from before names, sets one for free.
    await setDoc(doc(jo, 'profiles', 'jo'), profile());
    await aged('jo');
    await setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Jo Park' }));
    await aged('jo');
    // A change must raise the count.
    await denied(setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Ann Lee' })));
    await denied(setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Ann Lee', nameChanges: 0 })));
    await setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Jo Parker', nameChanges: 1 }));
    await aged('jo');
    await denied(setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Jo Parker', nameChanges: 0 })));
    await setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Joanna Park', nameChanges: 2 }));
    await aged('jo');
    await denied(setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Ann Lee', nameChanges: 2 })));
    await denied(setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Ann Lee', nameChanges: 3 })));
    await denied(setDoc(doc(jo, 'profiles', 'jo'), profile({ name: '', nameChanges: 2 })));
    // Everything else still saves under the name it has.
    await setDoc(doc(jo, 'profiles', 'jo'), profile({ name: 'Joanna Park', nameChanges: 2, last: '#/play/lake/2' }));
  });

  it('space writes at least 5 seconds apart', async () => {
    const erin = as('erin');
    await setDoc(doc(erin, 'profiles', 'erin'), profile());
    await denied(setDoc(doc(erin, 'profiles', 'erin'), profile({ last: '' })));
  });

  it('keep a profile to its owner, and away from anonymous sign-ins', async () => {
    await denied(getDoc(doc(as('frank'), 'profiles', 'dana')));
    await denied(getDoc(doc(guest, 'profiles', 'dana')));
    await denied(setDoc(doc(as('frank'), 'profiles', 'dana'), profile()));
    await denied(setDoc(doc(asAnonymous('gail'), 'profiles', 'gail'), profile()));
  });

  it('refuse fields of their own, oversized lists and a made-up time', async () => {
    const hal = as('hal');
    await denied(setDoc(doc(hal, 'profiles', 'hal'), profile({ admin: true })));
    await denied(setDoc(doc(hal, 'profiles', 'hal'), profile({ runs: Array.from({ length: 201 }, () => run) })));
    await denied(setDoc(doc(hal, 'profiles', 'hal'), profile({ last: 'x'.repeat(81) })));
    await denied(setDoc(doc(hal, 'profiles', 'hal'), profile({ updated: new Date('2020-01-01') })));
    await denied(setDoc(doc(hal, 'profiles', 'hal'), profile({ role: 'admin' })));
    await denied(setDoc(doc(hal, 'profiles', 'hal'), profile({ name: 'x'.repeat(81) })));
    await denied(setDoc(doc(hal, 'profiles', 'hal'), profile({ nameChanges: 1.5 })));
    await denied(setDoc(doc(hal, 'profiles', 'hal'), profile({ nameChanges: -1 })));
    await setDoc(doc(hal, 'profiles', 'hal'), profile({ runs: Array.from({ length: 200 }, () => run) }));
  });
});

describe('everything else', () => {
  it('keeps write counters and the AI allowance closed', async () => {
    await denied(getDoc(doc(bob, 'limits', 'alice')));
    await denied(setDoc(doc(bob, 'limits', 'bob'), { last: serverTimestamp(), count: 0 }));
    await denied(getDoc(doc(bob, 'aiLimits', 'bob')));
    await denied(setDoc(doc(bob, 'aiLimits', 'bob'), { day: '2026-12-27', count: 0 }));
  });
});

describe('anonymous raters', () => {
  it('rate other people\'s public tasks without any account details', async () => {
    const before = (await getDoc(doc(guest, 'tasks', 'alice_1'))).data()!;
    const after = await writeRating(asAnonymous('a1'), 'a1', 'alice_1', 5);
    expect(after).toEqual({ ratingSum: (before.ratingSum as number) + 5, ratingCount: (before.ratingCount as number) + 1 });
  });

  it('never write sections, tasks or counters', async () => {
    await denied(writeTask(asAnonymous('a2'), 'a2', task()));
    await denied(writeSection(asAnonymous('a2'), 'a2', section()));
    await denied(setDoc(doc(asAnonymous('a2'), 'limits', 'a2'), { last: serverTimestamp(), count: 1 }));
  });
});

describe('ratings of the built-in cases', () => {
  it('start with the first rating and move by exactly each one', async () => {
    expect(await writeCaseRating(asAnonymous('r1'), 'r1', 'lake-1', 4)).toEqual({ ratingSum: 4, ratingCount: 1 });
    expect(await writeCaseRating(asAnonymous('r2'), 'r2', 'lake-1', 5)).toEqual({ ratingSum: 9, ratingCount: 2 });
    expect(await writeCaseRating(asAnonymous('r1'), 'r1', 'lake-1', 2)).toEqual({ ratingSum: 7, ratingCount: 2 });
    expect(await writeCaseRating(bob, 'bob', 'lake-1', 3)).toEqual({ ratingSum: 10, ratingCount: 3 });
    expect((await getDoc(doc(guest, 'caseStats', 'lake-1'))).data()).toEqual({ ratingSum: 10, ratingCount: 3 });
  });

  it('refuse unknown cases, values out of range and made-up totals', async () => {
    await denied(writeCaseRating(asAnonymous('r3'), 'r3', 'nowhere-1', 5));
    await denied(writeCaseRating(asAnonymous('r3'), 'r3', 'lake-2', 6));
    await denied(writeCaseRating(guest, 'r3', 'lake-2', 5));
    await denied(setDoc(doc(asAnonymous('r3'), 'caseStats', 'lake-2'), { ratingSum: 50, ratingCount: 10 }));
    await denied(updateDoc(doc(asAnonymous('r3'), 'caseStats', 'lake-1'), { ratingSum: 99, ratingCount: 3 }));
    await denied(setDoc(doc(asAnonymous('r3'), 'caseStats', 'lake-1', 'ratings', 'r3'), { value: 5, at: serverTimestamp() }));
  });

  it('keep each rating private to the person who gave it', async () => {
    expect((await getDoc(doc(asAnonymous('r1'), 'caseStats', 'lake-1', 'ratings', 'r1'))).data()).toMatchObject({ value: 2 });
    await denied(getDoc(doc(asAnonymous('r2'), 'caseStats', 'lake-1', 'ratings', 'r1')));
    await denied(deleteDoc(doc(asAnonymous('r1'), 'caseStats', 'lake-1', 'ratings', 'r1')));
  });
});

describe('sections written by teachers', () => {
  const tina = as('tina');

  it('let a teacher publish a section that anyone can read', async () => {
    expect(await writeSection(tina, 'tina', section())).toBe('tina_s1');
    expect((await getDoc(doc(guest, 'sections', 'tina_s1'))).data()).toMatchObject({ ownerUid: 'tina', discipline: 'history' });
  });

  it('take tasks on their own model, from their author only', async () => {
    const onModel = task({ packId: 'tina_s1', change: { var: 'v1', dir: 1 }, target: 'v3', keyPath: ['v1', 'v2', 'v3'], extras: [] });
    await later('tina');
    expect(await writeTask(tina, 'tina', onModel)).toBe('tina_2');
    await denied(writeTask(as('ursula'), 'ursula', onModel));
    await denied(writeTask(as('ursula'), 'ursula', { ...onModel, packId: 'ursula_s9' }));
  });

  it('accept the biggest model the editor allows', async () => {
    expect(await writeSection(as('vera'), 'vera', biggest())).toBe('vera_s1');
  });

  it('refuse links, oversized models, broken links and fields of their own', async () => {
    const v = section().variables;
    await denied(writeSection(as('s1'), 's1', section({ about: `${section().about} See www.example.com` })));
    await denied(writeSection(as('s2'), 's2', section({ variables: [...biggest().variables, { id: 'v13', label: 'One too many', desc: '' }] })));

    await denied(writeSection(as('s4'), 's4', section({ links: [] })));
    await denied(writeSection(as('s5'), 's5', section({ discipline: 'astrology' as SectionFields['discipline'] })));
    // Labels are checked as one list: their total length, and no web address anywhere in them.
    await denied(writeSection(as('s6'), 's6', section({ variables: biggest().variables.map((x) => ({ ...x, label: 'x'.repeat(200) })) })));
    await denied(writeSection(as('s9'), 's9', section({ variables: [v[0], { ...v[1], label: 'cheap-pills.shop' }] })));
    await denied(writeSection(as('s7'), 's7', section({ links: [{ from: 'v1', to: 'v2', sign: 1, strength: 5 as 2, why: '' }] })));
    const raw = as('s8');
    await denied(
      runTransaction(raw, async (tx) => {
        tx.set(doc(raw, 'limits', 's8'), { last: serverTimestamp(), count: 1 });
        tx.set(doc(raw, 'sections', 's8_s1'), { ...toStored(section()), ownerUid: 's8', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), featured: true });
      }),
    );
  });

  it('keep a section\'s materials to titles without links, each with an https address or none', async () => {
    const id = await writeSection(as('sm1'), 'sm1', section({
      materials: [
        { title: 'The Printing Revolution in Early Modern Europe', url: '' },
        { title: 'A museum page on Gutenberg', url: 'https://www.gutenberg-museum.de/en/' },
      ],
    }));
    expect((await getDoc(doc(guest, 'sections', id))).data()).toMatchObject({
      matTitles: ['The Printing Revolution in Early Modern Europe', 'A museum page on Gutenberg'],
      matUrls: ['', 'https://www.gutenberg-museum.de/en/'],
    });
    await denied(writeSection(as('sm2'), 'sm2', section({ materials: [{ title: 'A page', url: 'http://example.org/page' }] })));
    await denied(writeSection(as('sm3'), 'sm3', section({ materials: [{ title: 'Buy at cheap-pills.shop', url: '' }] })));
    // A section from before materials, with neither list, is still a section.
    const { matTitles: _t, matUrls: _u, ...old } = toStored(section());
    const raw = as('sm4');
    await runTransaction(raw, async (tx) => {
      tx.set(doc(raw, 'limits', 'sm4'), { last: serverTimestamp(), count: 1 });
      tx.set(doc(raw, 'sections', 'sm4_s1'), { ...old, ownerUid: 'sm4', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    });
    expect((await getDoc(doc(guest, 'sections', 'sm4_s1'))).exists()).toBe(true);
  });

  it('let only the author edit or delete', async () => {
    await later('tina');
    await denied(writeSection(as('ursula'), 'ursula', section({ title: 'Taken over' }), 'tina_s1'));
    await denied(deleteDoc(doc(as('ursula'), 'sections', 'tina_s1')));
    expect(await writeSection(tina, 'tina', section({ title: 'The printing press in Europe' }), 'tina_s1')).toBe('tina_s1');
    await denied(updateDoc(doc(tina, 'sections', 'tina_s1'), { ownerUid: 'ursula' }));
  });

  it('open a section shared by link for anyone with its id, and never list it', async () => {
    const id = await writeSection(as('nina'), 'nina', section({ status: 'link', title: 'Our class river' }));
    expect((await getDoc(doc(guest, 'sections', id))).exists()).toBe(true);
    const pub = await getDocs(query(collection(guest, 'sections'), where('status', '==', 'public')));
    expect(pub.docs.map((d) => d.id)).not.toContain(id);
    await denied(getDocs(query(collection(guest, 'sections'), where('status', '==', 'link'))));
    // Its tasks shared by link are listed for whoever opens it, and only within it.
    await later('nina');
    const mine = await writeTask(as('nina'), 'nina', task({ packId: id, status: 'link', keyPath: ['v1', 'v2', 'v3'], change: { var: 'v1', dir: 1 }, target: 'v3', extras: [] }));
    const inside = await getDocs(query(collection(guest, 'tasks'), where('packId', '==', id), where('status', '==', 'link')));
    expect(inside.docs.map((d) => d.id)).toEqual([mine]);
    await denied(getDocs(query(collection(guest, 'tasks'), where('packId', '==', 'lake'), where('status', '==', 'link'))));
  });

  it('keep drafts to their author, and list the public ones for everyone', async () => {
    await later('tina');
    const draft = await writeSection(tina, 'tina', section({ status: 'draft', title: 'Not ready yet' }));
    await denied(getDoc(doc(guest, 'sections', draft)));
    const pub = await getDocs(query(collection(guest, 'sections'), where('status', '==', 'public')));
    expect(pub.docs.map((d) => d.id)).toEqual(expect.arrayContaining(['tina_s1', 'vera_s1']));
    expect(pub.docs.map((d) => d.id)).not.toContain(draft);
    const mine = await getDocs(query(collection(tina, 'sections'), where('ownerUid', '==', 'tina')));
    expect(mine.size).toBe(2);
  });
});
