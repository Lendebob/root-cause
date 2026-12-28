import { useEffect, useState } from 'react';
import { noteNavigation } from './heading';

// Hash routes keep the build a plain static folder:
//   #/                     home: the learner's started tasks, numbers and what to try next
//   #/best                 BEST: the best-rated tasks, the subjects, the map of cases
//   #/best/<subject>       one subject's best tasks, every task in it, its map and materials
//   #/welcome              the landing page, behind the Root Cause mark
//   #/profile              progress, the report, settings and the Google sign-in
//   #/subjects             every subject and its sections
//   #/section/<id>         one section, built in or a teacher's: its cases and teacher tasks
//   #/play[/pack[/case]]   the game, with cases counted from 1
//   #/task/<id>            a task written by a teacher
//   #/teach                a teacher's own tasks
//   #/teach/new/<pack>[/ai] a new task in a section; /ai opens it at the AI helper
//   #/teach/edit/<id>      editing a task
//   #/teach/section[/<id>] a new section with its own model, or editing one
//   #/teach/section/new/<subject>  a new section in a given subject
// Any other hash goes home.
export type Route =
  | { page: 'home' }
  | { page: 'best'; subject?: string }
  | { page: 'welcome' }
  | { page: 'profile' }
  | { page: 'subjects' }
  | { page: 'section'; packId: string }
  | { page: 'play'; packId?: string; caseNumber?: number }
  | { page: 'task'; taskId: string }
  | { page: 'teach' }
  | { page: 'edit'; packId?: string; taskId?: string; ai?: boolean }
  | { page: 'model'; sectionId?: string; discipline?: string };

export type Page = Route['page'];

/** Ids in addresses: pack ids and Firestore document ids. Anything else is ignored. */
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const id = (x: string | undefined) => (x && ID.test(x) ? x : undefined);

export function parseRoute(hash: string): Route {
  if (!hash.startsWith('#/')) return { page: 'home' };
  const parts = hash.slice(2).split('/');
  switch (parts[0]) {
    case 'play': {
      const n = Number(parts[2]);
      return { page: 'play', packId: id(parts[1]), caseNumber: Number.isInteger(n) && n > 0 ? n : undefined };
    }
    case 'subjects':
      return { page: 'subjects' };
    case 'best':
      return id(parts[1]) ? { page: 'best', subject: id(parts[1]) } : { page: 'best' };
    case 'welcome':
      return { page: 'welcome' };
    case 'profile':
      return { page: 'profile' };
    case 'section': {
      const packId = id(parts[1]);
      return packId ? { page: 'section', packId } : { page: 'subjects' };
    }
    case 'task': {
      const taskId = id(parts[1]);
      return taskId ? { page: 'task', taskId } : { page: 'subjects' };
    }
    case 'teach':
      if (parts[1] === 'new' && id(parts[2])) return parts[3] === 'ai' ? { page: 'edit', packId: id(parts[2]), ai: true } : { page: 'edit', packId: id(parts[2]) };
      if (parts[1] === 'edit' && id(parts[2])) return { page: 'edit', taskId: id(parts[2]) };
      if (parts[1] === 'section' && parts[2] === 'new') return id(parts[3]) ? { page: 'model', discipline: id(parts[3]) } : { page: 'model' };
      if (parts[1] === 'section') return id(parts[2]) ? { page: 'model', sectionId: id(parts[2]) } : { page: 'model' };
      return { page: 'teach' };
    default:
      return { page: 'home' };
  }
}

export const playHref = (packId?: string, caseNumber?: number) =>
  packId ? `#/play/${packId}${caseNumber ? `/${caseNumber}` : ''}` : '#/play';
export const subjectsHref = '#/subjects';
export const sectionHref = (packId: string) => `#/section/${packId}`;
export const taskHref = (taskId: string) => `#/task/${taskId}`;
export const teachHref = '#/teach';
export const newTaskHref = (packId: string, ai = false) => `#/teach/new/${packId}${ai ? '/ai' : ''}`;
export const editTaskHref = (taskId: string) => `#/teach/edit/${taskId}`;
export const newSectionHref = (discipline?: string) => (discipline ? `#/teach/section/new/${discipline}` : '#/teach/section');
export const homeHref = '#/';
export const bestHref = '#/best';
export const bestSubjectHref = (subject: string) => `#/best/${subject}`;
export const welcomeHref = '#/welcome';
export const profileHref = '#/profile';
export const editSectionHref = (sectionId: string) => `#/teach/section/${sectionId}`;

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      noteNavigation();
      setRoute(parseRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
