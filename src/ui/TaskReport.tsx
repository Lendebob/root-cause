import { useState } from 'react';
import { errorCode, getTask } from '../community/cloud';
import { Icon } from './Icon';
import { loadJournal } from './journal';
import { loadName } from './me';
import { loadProgress } from './progress';
import { useSettings } from './settings';

/** Saves bytes as a file in the browser; nothing is uploaded. */
export function download(name: string, type: string, data: BlobPart) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

interface Props {
  /** The task's id in the journal and the progress: a level id, or c-<id> for a teacher's task. */
  task: string;
  taskTitle: string;
  sectionTitle: string;
  /** Who wrote the task, when the page already knows it. */
  author?: string;
  className?: string;
}

/**
 * Downloads the Word report of one task, from the runs on this device (and, signed in, the
 * profile). The learner hands the file to their teacher; nothing is sent anywhere.
 */
export function TaskReportButton({ task, taskTitle, sectionTitle, author, className = 'secondary' }: Props) {
  const { t, lang } = useSettings();
  const [state, setState] = useState<'idle' | 'busy' | { error: string }>('idle');
  const go = async () => {
    setState('busy');
    try {
      const runs = loadJournal().filter((r) => r.task === task);
      const by = author || [...runs].reverse().find((r) => r.author)?.author || (await authorOf(task)) || (task.startsWith('c-') ? t('section.teacher') : t('rep.ours'));
      const { taskReportDocx, reportFileName } = await import('../report/taskReport');
      const { DOCX_TYPE } = await import('../report/docx');
      const learner = loadName();
      const bytes = taskReportDocx({ learner, taskTitle, sectionTitle, author: by, runs, stars: loadProgress()[task] ?? 0, lang, t });
      download(reportFileName(taskTitle, learner), DOCX_TYPE, bytes as Uint8Array<ArrayBuffer>);
      setState('idle');
    } catch (e) {
      setState({ error: t('ai.failed', { code: errorCode(e) }) });
    }
  };
  return (
    <>
      <button type="button" className={className} disabled={state === 'busy'} onClick={() => void go()}>
        <Icon name="download" size={18} /> {t('rep.download')}
      </button>
      {typeof state === 'object' && (
        <span className="form-error" role="alert">
          {state.error}
        </span>
      )}
    </>
  );
}

/** The name on a teacher's task, for runs logged before the journal kept it. */
async function authorOf(task: string): Promise<string> {
  if (!task.startsWith('c-')) return '';
  try {
    return (await getTask(task.slice(2)))?.ownerName ?? '';
  } catch {
    return '';
  }
}
