import { useEffect, useMemo } from 'react';
import { packsFor } from './packs';
import { EditorPage } from './ui/EditorPage';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Game } from './ui/Game';
import { BestPage } from './ui/BestPage';
import { HomePage } from './ui/HomePage';
import { Landing } from './ui/Landing';
import { ProfilePage } from './ui/ProfilePage';
import { useRoute, type Route } from './ui/route';
import { SectionEditorPage } from './ui/SectionEditorPage';
import { SectionPage } from './ui/SectionPage';
import { SettingsProvider, useSettings } from './ui/settings';
import { Shell } from './ui/Shell';
import { SubjectsPage } from './ui/SubjectsPage';
import { TaskPage } from './ui/TaskPage';
import { TeachPage } from './ui/TeachPage';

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
      <Page route={route} packs={packs} />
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
      return <BestPage packs={packs} />;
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
