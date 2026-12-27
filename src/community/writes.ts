import { doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore/lite';
import { toStored, type SectionFields } from './section';
import type { TaskFields } from './task';

// The writes a browser makes, kept apart from cloud.ts so the rules tests run the same code
// (tests/rules). firestore.rules accepts exactly these shapes.

/**
 * Creates or updates a task. Every write also moves the user's write counter in the same
 * transaction; the rules space those moves out, and a new task's id is "<uid>_<counter>", so one
 * write can't create more than one task.
 */
export async function writeTask(d: Firestore, uid: string, fields: TaskFields, id?: string): Promise<string> {
  const counterRef = doc(d, 'limits', uid);
  const data = {
    ...fields,
    title: fields.title.trim(),
    brief: fields.brief.trim(),
    question: fields.question.trim(),
    ownerName: fields.ownerName.trim(),
    hints: fields.hints.map((h) => h.trim()).filter(Boolean),
    updatedAt: serverTimestamp(),
  };
  return runTransaction(d, async (tx) => {
    const counter = await tx.get(counterRef);
    const count = ((counter.data()?.count as number | undefined) ?? 0) + 1;
    tx.set(counterRef, { last: serverTimestamp(), count });
    if (id) {
      tx.update(doc(d, 'tasks', id), data);
      return id;
    }
    const newId = `${uid}_${count}`;
    tx.set(doc(d, 'tasks', newId), { ...data, ownerUid: uid, createdAt: serverTimestamp(), ratingSum: 0, ratingCount: 0 });
    return newId;
  });
}

/**
 * Rates a task from 1 to 5. The rating and the task's running totals change together in one
 * transaction; the rules check that the totals move by exactly this rating, so they can't be faked.
 */
export async function writeRating(d: Firestore, uid: string, taskId: string, value: number): Promise<{ ratingSum: number; ratingCount: number }> {
  const taskRef = doc(d, 'tasks', taskId);
  const ratingRef = doc(d, 'tasks', taskId, 'ratings', uid);
  return runTransaction(d, async (tx) => {
    const task = await tx.get(taskRef);
    const old = await tx.get(ratingRef);
    if (!task.exists()) throw new Error('not-found');
    const sum = task.data().ratingSum as number;
    const count = task.data().ratingCount as number;
    const before = old.exists() ? (old.data().value as number) : 0;
    const next = { ratingSum: sum - before + value, ratingCount: count + (old.exists() ? 0 : 1) };
    tx.set(ratingRef, { value, at: serverTimestamp() });
    tx.update(taskRef, next);
    return next;
  });
}

/**
 * Creates or updates a teacher's section, with the same write counter as tasks: one counter per
 * teacher spaces out all their writes, and a new section's id is "<uid>_s<counter>".
 */
export async function writeSection(d: Firestore, uid: string, fields: SectionFields, id?: string): Promise<string> {
  const counterRef = doc(d, 'limits', uid);
  const data = { ...toStored(fields), updatedAt: serverTimestamp() };
  return runTransaction(d, async (tx) => {
    const counter = await tx.get(counterRef);
    const count = ((counter.data()?.count as number | undefined) ?? 0) + 1;
    tx.set(counterRef, { last: serverTimestamp(), count });
    if (id) {
      tx.update(doc(d, 'sections', id), data);
      return id;
    }
    const newId = `${uid}_s${count}`;
    tx.set(doc(d, 'sections', newId), { ...data, ownerUid: uid, createdAt: serverTimestamp() });
    return newId;
  });
}

/**
 * Rates one of the built-in cases, by its id ("lake-1"). Its totals live in caseStats/<id>, which the
 * first rating creates; as with tasks, the rules check the totals move by exactly this rating.
 */
export async function writeCaseRating(d: Firestore, uid: string, caseId: string, value: number): Promise<{ ratingSum: number; ratingCount: number }> {
  const statsRef = doc(d, 'caseStats', caseId);
  const ratingRef = doc(d, 'caseStats', caseId, 'ratings', uid);
  return runTransaction(d, async (tx) => {
    const stats = await tx.get(statsRef);
    const old = await tx.get(ratingRef);
    const sum = (stats.data()?.ratingSum as number | undefined) ?? 0;
    const count = (stats.data()?.ratingCount as number | undefined) ?? 0;
    const before = old.exists() ? (old.data().value as number) : 0;
    const next = { ratingSum: sum - before + value, ratingCount: count + (old.exists() ? 0 : 1) };
    tx.set(ratingRef, { value, at: serverTimestamp() });
    tx.set(statsRef, next);
    return next;
  });
}
