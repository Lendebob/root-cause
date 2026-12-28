import { lazy, Suspense, useEffect, useMemo } from 'react';
import { packsFor } from './packs';
import { BestPage } from './ui/BestPage';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { HomePage } from './ui/HomePage';
import { useRoute, type Route } from './ui/route';
import { SectionPage } from './ui/SectionPage';
import { SettingsProvider, useSettings } from './ui/settings';
import { Shell } from './ui/Shell';
import { SubjectsPage } from './ui/SubjectsPage';

// The board (React Flow), the editors and the landing page's graph are fetched when first opened,
// so Home, BEST and the subject pages start with a smaller download.
const Game = lazy(() => import('./ui/Game').then((m) => ({ default: m.Game })));
const TaskPage = lazy(() => import('./ui/TaskPage').then((m) => ({ default: m.TaskPage })));
const TeachPage = lazy(() => import('./ui/TeachPage').then((m) => ({ default: m.TeachPage })));
const EditorPage = lazy(() => import('./ui/EditorPage').then((m) => ({ default: m.EditorPage })));
const SectionEditorPage = lazy(() => import('./ui/SectionEditorPage').then((m) => ({ default: m.SectionEditorPage })));
const Landing = lazy(() => import('./ui/Landing').then((m) => ({ default: m.Landing })));
const ProfilePage = lazy(() => import('./ui/ProfilePage').then((m) => ({ default: m.ProfilePage })));

export default function App() {
  return (
    <SettingsProvider>
      <ErrorBoundary>
        <Root />
      </ErrorBoundary>
    </SettingsProvider>
  );
}

/** One string per page and its ids: a change means a new page, so the view starts at the top. */
const pageKey = (r: Route) => Object.values(r).join('/');

function Root() {
  const route = useRoute();
  const { lang } = useSettings();
  const packs = useMemo(() => packsFor(lang), [lang]);
  const key = pageKey(route);

  // The game fills the window; every other page scrolls.
  useEffect(() => {
    document.body.classList.toggle('in-game', route.page === 'play' || route.page === 'task');
  }, [route.page]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);

  return (
    <Shell page={route.page}>
      <Suspense fallback={<main className="page" aria-busy="true" />}>
        <Page route={route} packs={packs} />
      </Suspense>
    </Shell>
  );
}

function Page({ route, packs }: { route: Route; packs: ReturnType<typeof packsFor> }) {
  switch (route.page) {
    case 'play':
      return <Game key={`${route.packId ?? ''}/${route.caseNumber ?? ''}`} packs={packs} packId={route.packId} caseNumber={route.caseNumber} />;
    case 'subjects':
      return <SubjectsPage packs={packs} />;
    case 'best':
      return <BestPage packs={packs} subject={route.subject} />;
    case 'section':
      return <SectionPage key={route.packId} packs={packs} packId={route.packId} />;
    case 'task':
      return <TaskPage key={route.taskId} packs={packs} taskId={route.taskId} />;
    case 'teach':
      return <TeachPage packs={packs} />;
    case 'edit':
      return <EditorPage key={`${route.packId ?? ''}/${route.taskId ?? ''}`} packs={packs} packId={route.packId} taskId={route.taskId} ai={route.ai} />;
    case 'model':
      return <SectionEditorPage key={route.sectionId ?? `new/${route.discipline ?? ''}`} packs={packs} sectionId={route.sectionId} discipline={route.discipline} />;
    case 'welcome':
      return <Landing packs={packs} />;
    case 'profile':
      return <ProfilePage packs={packs} />;
    default:
      return <HomePage packs={packs} />;
  }
}
