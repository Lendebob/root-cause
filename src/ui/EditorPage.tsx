import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { aiEnabled, aiProvider, draftWithAi, errorCode, getTask, saveTask, useUser, waitBeforeWrite } from '../community/cloud';
import { IDEA_MAX } from '../community/gemini';
import { parseDraft } from '../community/draft';
import { chainsFor, checkTask, emptyFields, fullEffect, LIMITS, targetsFor, toFields, type Material, type Status, type TaskFields } from '../community/task';
import type { Pack, Sign } from '../engine/types';
import { htmlLang, isLang, LANGS, type Lang } from '../i18n';
import { isDiscipline } from '../packs/disciplines';
import { clearDraft, ideaOf, keepIdea, loadDraft, runJob, takeResult, takeStart, useJob, wantsStart, useKeepDraft } from './editorKeep';
import { EditorTabs, TabPanel, tabOfProblem } from './EditorTabs';
import { Icon } from './Icon';
import { ShareLink, StatusPicker } from './ShareLink';
import { bestSubjectHref, editTaskHref, sectionHref, taskHref, teachHref } from './route';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { SignInToPublish, TeacherGate } from './TeachPage';
import { useSection } from './useSection';

export function EditorPage(props: { packs: Pack[]; packId?: string; taskId?: string; ai?: boolean }) {
  return (
    <TeacherGate demo={!props.taskId}>
      <Loader {...props} />
    </TeacherGate>
  );
}

function Loader({ packs, packId, taskId, ai }: { packs: Pack[]; packId?: string; taskId?: string; ai?: boolean }) {
  const { t, lang } = useSettings();
  const user = useUser();
  const uid = typeof user === 'object' && user ? user.uid : '';
  const [loaded, setLoaded] = useState<TaskFields | 'loading' | 'missing'>(taskId ? 'loading' : packId ? emptyFields(packId, lang) : 'missing');

  useEffect(() => {
    if (!taskId) return;
    let live = true;
    getTask(taskId)
      .then((x) => live && setLoaded(x && x.ownerUid === uid ? toFields(x) : 'missing'))
      .catch(() => live && setLoaded('missing'));
    return () => {
      live = false;
    };
  }, [taskId, uid]);

  const found = useSection(packs, typeof loaded === 'object' ? loaded.packId : undefined);
  // Tasks go into a built-in section or into a section of the teacher's own.
  const pack = found.kind === 'builtin' || (found.kind === 'cloud' && found.section.ownerUid === uid) ? found.pack : null;

  if (typeof loaded === 'string' || !pack) {
    const waiting = loaded === 'loading' || found.kind === 'loading';
    return (
      <main className="page">
        <PageHead
          title={waiting ? (taskId ? t('editor.editTitle') : t('editor.title')) : t('task.missingTitle')}
          lead={waiting ? t('section.loading') : t('editor.missing')}
        >
          <a className="secondary" href={teachHref}>
            {t('editor.back')}
          </a>
        </PageHead>
      </main>
    );
  }
  return (
    <Form
      key={taskId ?? packId}
      pack={pack}
      builtin={found.kind === 'builtin'}
      sectionStatus={found.kind === 'cloud' ? found.section.status : 'public'}
      initial={loaded}
      taskId={taskId}
      ai={ai}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="form-field">
      <span className="form-label">{label}</span>
      {children}
      {hint && <span className="form-hint">{hint}</span>}
    </label>
  );
}

export const count = (s: string) => [...s.trim()].length;

type Saving = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; id: string } | { kind: 'error'; text: string };

function Form({
  pack,
  builtin,
  sectionStatus,
  initial,
  taskId,
  ai,
}: {
  pack: Pack;
  builtin: boolean;
  /** Who sees the task's section: a task is never seen by more people than its section. */
  sectionStatus: Status;
  initial: TaskFields;
  taskId?: string;
  ai?: boolean;
}) {
  const { t } = useSettings();
  const user = useUser();
  const guest = typeof user !== 'object' || !user || !user.teacher;
  // The editor's key for what it keeps: a new task per section, or the task being edited.
  const keyFor = (task?: string) => (task ? `task:${task}` : `task:new/${pack.id}`);
  const [kept] = useState(() => loadDraft<TaskFields>(keyFor(taskId)));
  const [base, setBase] = useState<TaskFields>(initial);
  const [f, setF] = useState<TaskFields>(() => (kept ? { ...initial, ...kept.fields, packId: initial.packId } : initial));
  const [restored, setRestored] = useState(kept?.at ?? null);
  const [id, setId] = useState(taskId);
  const [saving, setSaving] = useState<Saving>({ kind: 'idle' });
  const [tab, setTab] = useState<'main' | 'materials' | 'publish'>('main');
  const checked = useMemo(() => checkTask(pack, f), [pack, f]);
  const draftKey = keyFor(id);
  useKeepDraft(draftKey, f, base);
  const startOver = () => {
    clearDraft(draftKey);
    setF(base);
    setRestored(null);
  };
  const label = (v: string) => pack.variables.find((x) => x.id === v)?.label ?? v;
  const set = (patch: Partial<TaskFields>) => {
    setF((x) => ({ ...x, ...patch }));
    setSaving({ kind: 'idle' });
  };

  const targetIds = useMemo(() => (f.change.var ? targetsFor(pack, f.change.var) : []), [pack, f.change.var]);
  const targets = pack.variables.filter((v) => targetIds.includes(v.id));
  const paths = useMemo(() => chainsFor(pack, f.change.var, f.target), [pack, f.change.var, f.target]);
  // The true answer, from the section's whole model; the check says if the chosen cards disagree.
  const effect = f.keyPath.length >= 2 ? fullEffect(pack, f.change, f.target) : null;
  const others = pack.variables.filter((v) => !f.keyPath.includes(v.id) && v.id !== f.change.var);

  const setChange = (v: string) => {
    const target = targetsFor(pack, v).includes(f.target) ? f.target : '';
    const keyPath = target ? (chainsFor(pack, v, target)[0] ?? []) : [];
    set({ change: { ...f.change, var: v }, target, keyPath, extras: f.extras.filter((x) => !keyPath.includes(x) && x !== v) });
  };
  const setTarget = (v: string) => {
    const keyPath = chainsFor(pack, f.change.var, v)[0] ?? [];
    set({ target: v, keyPath, extras: f.extras.filter((x) => !keyPath.includes(x)) });
  };
  const toggleExtra = (v: string) =>
    set({ extras: f.extras.includes(v) ? f.extras.filter((x) => x !== v) : f.extras.length < LIMITS.extras ? [...f.extras, v] : f.extras });
  const setHint = (i: number, text: string) => set({ hints: f.hints.map((h, j) => (j === i ? text : h)) });
  const subjectName = isDiscipline(pack.discipline) ? t(`discipline.${pack.discipline}`) : pack.subject;
  const subject = isDiscipline(pack.discipline) ? <a href={bestSubjectHref(pack.discipline)}>{subjectName}</a> : subjectName;

  const save = async () => {
    setSaving({ kind: 'saving' });
    try {
      const wait = await waitBeforeWrite();
      if (wait > 0) {
        setSaving({ kind: 'error', text: t('editor.wait', { s: wait }) });
        return;
      }
      const saved = await saveTask(f, id);
      // Published: nothing is left to keep on this device.
      clearDraft(draftKey);
      setBase(f);
      setRestored(null);
      setId(saved);
      window.history.replaceState(null, '', editTaskHref(saved));
      setSaving({ kind: 'saved', id: saved });
    } catch (e) {
      setSaving({ kind: 'error', text: t('editor.saveFailed', { code: errorCode(e) }) });
    }
  };

  const ready = checked.problems.length === 0;
  const problemsOn = (x: string) => checked.problems.filter((p) => tabOfProblem(p.key) === x).length;

  return (
    <main className="page editor accented" style={{ '--accent': pack.accent ?? '#2453c0' } as CSSProperties}>
      <PageHead
        trail={
          <>
            <a href={teachHref}>{t('teach.title')}</a> <span aria-hidden="true">/</span> {subject} <span aria-hidden="true">/</span>{' '}
            <a href={sectionHref(pack.id)}>{pack.title}</a>
          </>
        }
        title={`${id ? t('editor.editTitle') : t('editor.title')} · ${subjectName}`}
        lead={t('editor.lead')}
      />

      {restored !== null && <RestoredNote at={restored} onStartOver={startOver} onKeep={() => setRestored(null)} />}

      <EditorTabs
        base="task"
        label={t('tabs.label')}
        active={tab}
        onSelect={setTab}
        problemsLabel={(n) => t('check.left', { n })}
        tabs={[
          { id: 'main', label: t('tabs.task'), problems: problemsOn('main') },
          { id: 'materials', label: t('tabs.materials'), problems: problemsOn('materials') },
          { id: 'publish', label: t('tabs.publish'), problems: problemsOn('publish') },
        ]}
      />

      <div className="editor-grid">
        <div className="editor-form">
          <TabPanel base="task" id="main" active={tab}>
          {/* Gemini gets the section's model from the page; the Cloud Function knows the built-in sections only. */}
          {aiEnabled && (builtin || aiProvider === 'gemini') && <AiHelper jobKey={draftKey} pack={pack} lang={f.lang} onDraft={(d) => set(d)} focus={ai} />}

          <fieldset className="form-group">
            <legend>{t('editor.story')}</legend>
            <Field label={t('editor.lang')}>
              <select value={f.lang} onChange={(e) => isLang(e.target.value) && set({ lang: e.target.value as Lang })}>
                {LANGS.map((l) => (
                  <option key={l.id} value={l.id} lang={l.html}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('editor.taskTitle')} hint={`${count(f.title)} / ${LIMITS.title[1]}`}>
              <input lang={htmlLang(f.lang)} value={f.title} maxLength={LIMITS.title[1]} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label={t('editor.brief')} hint={<>{t('editor.briefHint')} {count(f.brief)} / {LIMITS.brief[1]}</>}>
              <textarea lang={htmlLang(f.lang)} rows={5} value={f.brief} maxLength={LIMITS.brief[1]} onChange={(e) => set({ brief: e.target.value })} />
            </Field>
            <Field label={t('editor.question')} hint={t('editor.questionHint')}>
              <input lang={htmlLang(f.lang)} value={f.question} maxLength={LIMITS.question[1]} onChange={(e) => set({ question: e.target.value })} />
            </Field>
          </fieldset>

          <fieldset className="form-group">
            <legend>{t('editor.mechanism')}</legend>
            <p className="muted small">{t('editor.mechanismLead')}</p>
            <div className="form-row">
              <Field label={t('editor.change')}>
                <select value={f.change.var} onChange={(e) => setChange(e.target.value)}>
                  <option value="">{t('editor.choose')}</option>
                  {pack.variables.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </Field>
              <fieldset className="form-field dir">
                <legend className="form-label">{t('editor.dir')}</legend>
                <div className="segmented">
                  {([1, -1] as Sign[]).map((d) => (
                    <label key={d} className={f.change.dir === d ? 'on' : ''}>
                      <input type="radio" name="dir" checked={f.change.dir === d} onChange={() => set({ change: { ...f.change, dir: d } })} />
                      {d > 0 ? t('editor.more') : t('editor.less')}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label={t('editor.target')}>
                <select value={f.target} disabled={!f.change.var} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">{t('editor.choose')}</option>
                  {targets.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {paths.length > 1 && (
              <fieldset className="form-field">
                <legend className="form-label">{t('editor.path')}</legend>
                <ul className="choice-list">
                  {paths.map((p) => {
                    const on = p.join() === f.keyPath.join();
                    return (
                      <li key={p.join()}>
                        <label className={on ? 'on' : ''}>
                          <input type="radio" name="path" checked={on} onChange={() => set({ keyPath: p, extras: f.extras.filter((x) => !p.includes(x)) })} />
                          {p.map(label).join(' → ')}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            )}
            {paths.length === 1 && (
              <p className="chain">
                <span className="form-label">{t('editor.path')}</span> {f.keyPath.map(label).join(' → ')}
              </p>
            )}
            {effect && f.target && (
              <p className={`answer effect-${effect}`}>
                {effect === 'up' || effect === 'down'
                  ? t('editor.answer', { target: label(f.target), effect: t(effect === 'up' ? 'effect.up' : 'effect.down') })
                  : t('check.flat', { target: label(f.target) })}
              </p>
            )}

            {f.keyPath.length >= 2 && (
              <fieldset className="form-field">
                <legend className="form-label">{t('editor.extras', { max: LIMITS.extras })}</legend>
                <ul className="check-list">
                  {others.map((v) => (
                    <li key={v.id}>
                      <label>
                        <input type="checkbox" checked={f.extras.includes(v.id)} disabled={!f.extras.includes(v.id) && f.extras.length >= LIMITS.extras} onChange={() => toggleExtra(v.id)} />
                        {v.label}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            )}
          </fieldset>

          <fieldset className="form-group">
            <legend>{t('editor.hints')}</legend>
            <p className="muted small">{t('editor.hintsLead')}</p>
            {f.hints.map((h, i) => (
              <div key={i} className="hint-row">
                <Field label={t('editor.hint', { n: i + 1 })}>
                  <input lang={htmlLang(f.lang)} value={h} maxLength={LIMITS.hint[1]} onChange={(e) => setHint(i, e.target.value)} />
                </Field>
                {f.hints.length > 1 && (
                  <button type="button" className="secondary" onClick={() => set({ hints: f.hints.filter((_, j) => j !== i) })}>
                    {t('editor.remove')}
                  </button>
                )}
              </div>
            ))}
            {f.hints.length < LIMITS.hints && (
              <button type="button" className="secondary" onClick={() => set({ hints: [...f.hints, ''] })}>
                <Icon name="plus" size={18} /> {t('editor.addHint')}
              </button>
            )}
          </fieldset>

          </TabPanel>

          <TabPanel base="task" id="materials" active={tab}>
            <MaterialsFields materials={f.materials} lead={t('mat.lead', { n: LIMITS.materials })} onChange={(materials) => set({ materials })} />
          </TabPanel>

          <TabPanel base="task" id="publish" active={tab}>
          <fieldset className="form-group">
            <legend>{t('editor.publish')}</legend>
            <Field label={t('editor.name')} hint={t('editor.nameHint')}>
              <input value={f.ownerName} maxLength={LIMITS.name} autoComplete="off" onChange={(e) => set({ ownerName: e.target.value })} />
            </Field>
            <StatusPicker
              value={f.status}
              onChange={(status) => set({ status })}
              hints={{ public: t('editor.publicHint'), link: t('editor.linkHint'), draft: t('editor.draftHint') }}
            />
            {/* The section decides who can open it, and so its tasks. */}
            {sectionStatus === 'draft' && f.status !== 'draft' && <p className="form-warn">{t('editor.sectionDraft')}</p>}
            {sectionStatus === 'link' && f.status === 'public' && <p className="form-warn">{t('editor.sectionLink')}</p>}
          </fieldset>
          </TabPanel>
        </div>

        <aside className="editor-check" aria-live="polite">
          <div className="check-head">
            <h2>{t('editor.check')}</h2>
            {!ready && <span className="check-count">{t('check.left', { n: checked.problems.length })}</span>}
          </div>
          {ready ? (
            <p className="check-ok">
              <Icon name="check" size={18} /> {t('editor.ready')}
            </p>
          ) : (
            <ul className="check-problems">
              {checked.problems.map((p, i) => (
                <li key={i}>{t(p.key, p.params)}</li>
              ))}
            </ul>
          )}
          {guest ? (
            <SignInToPublish />
          ) : (
            <button type="button" className="primary wide big" disabled={!ready || saving.kind === 'saving'} onClick={() => void save()}>
              {saving.kind === 'saving'
                ? t('editor.saving')
                : f.status === 'public'
                  ? t('editor.savePublic')
                  : f.status === 'link'
                    ? t('editor.saveLink')
                    : t('editor.saveDraft')}
            </button>
          )}
          {saving.kind === 'saved' && (
            <div className="check-ok next-step" role="status">
              <p>
                {t('editor.saved')} <a href={taskHref(saving.id)}>{t('editor.open')}</a>
              </p>
              {base.status !== 'draft' && <ShareLink href={taskHref(saving.id)} status={base.status} />}
            </div>
          )}
          {saving.kind === 'error' && (
            <p className="form-error" role="alert">
              {saving.text}
            </p>
          )}
        </aside>
      </div>
    </main>
  );
}

function AiHelper({ jobKey, pack, lang, onDraft, focus }: { jobKey: string; pack: Pack; lang: Lang; onDraft: (d: Partial<TaskFields>) => void; focus?: boolean }) {
  const { t } = useSettings();
  const [idea, setIdea] = useState(() => ideaOf(jobKey));
  const job = useJob(jobKey);
  const state = job?.state ?? 'idle';
  // A draft that came while the editor was closed, or just now, goes into the form once.
  useEffect(() => {
    if (job?.state !== 'done' || job.result === undefined) return;
    const draft = takeResult(jobKey) as Partial<TaskFields> | undefined;
    if (draft) onDraft(draft);
  }, [job, jobKey, onDraft]);
  const go = () =>
    runJob(
      jobKey,
      async () => {
        const draft = parseDraft(await draftWithAi({ pack, lang, idea: idea.trim() }), pack);
        if (!draft) throw new Error('bad-draft');
        return draft;
      },
      errorCode,
    );
  // Opened from a new section with its topic: the draft starts at once, the teacher writes nothing again.
  const [carried] = useState(() => wantsStart(jobKey) && count(ideaOf(jobKey)) >= 10);
  useEffect(() => {
    // Once, on opening: the wish is taken, so a second run of this effect starts nothing.
    if (takeStart(jobKey) && carried) go();
  }, [jobKey, carried]);
  return (
    <section className="form-group ai-box">
      <h2>{t('ai.title')}</h2>
      <p className="muted small">{t('ai.lead')}</p>
      <p className="muted small">{aiProvider === 'gemini' ? t('ai.privacyGemini') : t('ai.privacyClaude')}</p>
      {carried && <p className="muted small">{t('ai.carried')}</p>}
      <Field label={t('ai.idea')} hint={`${count(idea)} / ${IDEA_MAX}`}>
        {/* Opened from a section's "Draft with AI" button: the idea is the first thing to write. */}
        <textarea
          lang={htmlLang(lang)}
          rows={2}
          value={idea}
          maxLength={IDEA_MAX}
          autoFocus={focus}
          onChange={(e) => {
            setIdea(e.target.value);
            keepIdea(jobKey, e.target.value);
          }}
        />
      </Field>
      <button type="button" className="secondary" disabled={state === 'busy' || count(idea) < 10} onClick={go}>
        {state === 'busy' ? t('ai.busy') : t('ai.go')}
      </button>
      {state === 'busy' && (
        <p className="muted small" role="status">
          {t('ai.away')}
        </p>
      )}
      {state === 'done' && (
        <p className="check-ok" role="status">
          {t('ai.done')}
        </p>
      )}
      {typeof state === 'object' && (
        <p className="form-error" role="alert">
          {state.error === 'resource-exhausted' ? t('ai.limit') : t('ai.failed', { code: state.error })}
        </p>
      )}
    </section>
  );
}

/** The books and links of a task or a section: a title each, and an https address or none. */
export function MaterialsFields({ materials, lead, onChange }: { materials: Material[]; lead: string; onChange: (ms: Material[]) => void }) {
  const { t } = useSettings();
  const setOne = (i: number, patch: Partial<Material>) => onChange(materials.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  return (
    <fieldset className="form-group">
      <legend>{t('mat.title')}</legend>
      <p className="muted small">{lead}</p>
      {materials.map((m, i) => (
        <div key={i} className="material-row">
          <Field label={t('mat.name', { n: i + 1 })}>
            <input value={m.title} maxLength={LIMITS.material[1]} placeholder={t('mat.namePh')} onChange={(e) => setOne(i, { title: e.target.value })} />
          </Field>
          <Field label={t('mat.url')}>
            <input type="url" inputMode="url" value={m.url} maxLength={LIMITS.url} placeholder="https://" onChange={(e) => setOne(i, { url: e.target.value })} />
          </Field>
          <button type="button" className="secondary" onClick={() => onChange(materials.filter((_, j) => j !== i))}>
            {t('editor.remove')}
          </button>
        </div>
      ))}
      {materials.length < LIMITS.materials && (
        <button type="button" className="secondary" onClick={() => onChange([...materials, { title: '', url: '' }])}>
          <Icon name="plus" size={18} /> {t('mat.add')}
        </button>
      )}
    </fieldset>
  );
}

/** Says the form was filled from what this device kept, with a way back to a clean start. */
export function RestoredNote({ at, onStartOver, onKeep }: { at: number; onStartOver: () => void; onKeep: () => void }) {
  const { t, lang } = useSettings();
  const [asking, setAsking] = useState(false);
  const when = new Intl.DateTimeFormat(htmlLang(lang), { dateStyle: 'short', timeStyle: 'short' }).format(at);
  return (
    <aside className="demo-note restored-note" aria-label={t('draft.title')}>
      <Icon name="check" size={18} />
      <p>
        <strong>{t('draft.title')}</strong> {t('draft.lead', { when })}
      </p>
      {/* Two steps instead of a browser dialog: the first click asks, the second clears. */}
      {asking ? (
        <p className="row-actions" role="group" aria-label={t('draft.ask')}>
          <span>{t('draft.ask')}</span>
          <button type="button" className="danger" onClick={onStartOver}>
            {t('draft.yes')}
          </button>
          <button type="button" className="secondary" onClick={() => setAsking(false)}>
            {t('profile.cancel')}
          </button>
        </p>
      ) : (
        <p className="row-actions">
          <button type="button" className="secondary" onClick={onKeep}>
            {t('draft.keep')}
          </button>
          <button type="button" className="secondary" onClick={() => setAsking(true)}>
            {t('draft.reset')}
          </button>
        </p>
      )}
    </aside>
  );
}
