import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Connection,
  type EdgeChangeset,
  type XYPosition,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { aiEnabled, aiProvider, draftSectionWithAi, errorCode, getSection, saveSection, useUser, waitBeforeWrite } from '../community/cloud';
import { IDEA_MAX } from '../community/gemini';
import { parseSectionDraft, type SectionDraft } from '../community/sectionDraft';
import { checkSection, emptySection, nextVarId, SECTION_LIMITS, sectionFields, type SectionFields, type SectionLink } from '../community/section';
import { LIMITS } from '../community/task';
import { linkId, type Pack, type Sign, type Strength } from '../engine/types';
import { htmlLang, isLang, LANGS, type Lang } from '../i18n';
import { DISCIPLINES, isDiscipline, type DisciplineId } from '../packs/disciplines';
import { CausalEdgeView, EdgeMarkers } from './CausalEdge';
import { count, Field, MaterialsFields, RestoredNote } from './EditorPage';
import { clearDraft, handOff, ideaOf, keepIdea, loadDraft, runJob, takeResult, useJob, useKeepDraft } from './editorKeep';
import { EditorTabs, TabPanel, tabOfProblem } from './EditorTabs';
import type { LinkEdge, VarNode } from './flowTypes';
import { Icon } from './Icon';
import { ShareLink, StatusPicker } from './ShareLink';
import { LevelContext, type LevelCtx } from './levelContext';
import { editSectionHref, newTaskHref, sectionHref, teachHref } from './route';
import { useSettings } from './settings';
import { PageHead } from './Shell';
import { SignInToPublish, TeacherGate } from './TeachPage';
import { accentOf } from './useSection';
import { VariableNodeView } from './VariableNode';

const nodeTypes = { variable: VariableNodeView };
const edgeTypes = { causal: CausalEdgeView };
const L = SECTION_LIMITS;

/** A new section, or one of the teacher's own, with its model drawn on the same board as the game. */
export function SectionEditorPage(props: { packs: Pack[]; sectionId?: string; discipline?: string }) {
  return (
    <TeacherGate demo={!props.sectionId}>
      <Loader {...props} />
    </TeacherGate>
  );
}

function Loader({ packs, sectionId, discipline }: { packs: Pack[]; sectionId?: string; discipline?: string }) {
  const { t, lang } = useSettings();
  const user = useUser();
  const uid = typeof user === 'object' && user ? user.uid : '';
  const [loaded, setLoaded] = useState<SectionFields | 'loading' | 'missing'>(() =>
    sectionId ? 'loading' : emptySection(lang, discipline && isDiscipline(discipline) ? (discipline as DisciplineId) : undefined),
  );

  useEffect(() => {
    if (!sectionId) return;
    let live = true;
    getSection(sectionId)
      .then((s) => live && setLoaded(s && s.ownerUid === uid ? sectionFields(s) : 'missing'))
      .catch(() => live && setLoaded('missing'));
    return () => {
      live = false;
    };
  }, [sectionId, uid]);

  if (typeof loaded === 'string') {
    return (
      <main className="page">
        <PageHead
          title={loaded === 'loading' ? t('model.editTitle') : t('section.missing')}
          lead={loaded === 'loading' ? t('section.loading') : t('model.missing')}
        >
          <a className="secondary" href={teachHref}>
            {t('editor.back')}
          </a>
        </PageHead>
      </main>
    );
  }
  return <ModelForm key={sectionId ?? 'new'} packs={packs} initial={loaded} sectionId={sectionId} />;
}

type Saving = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; id: string; topic: string } | { kind: 'error'; text: string };

function ModelForm({ packs, initial, sectionId }: { packs: Pack[]; initial: SectionFields; sectionId?: string }) {
  const { t } = useSettings();
  const user = useUser();
  const guest = typeof user !== 'object' || !user || !user.teacher;
  // The editor's key for what it keeps: the new section, or the section being edited.
  const keyFor = (section?: string) => (section ? `section:${section}` : 'section:new');
  const [kept] = useState(() => loadDraft<SectionFields>(keyFor(sectionId)));
  const [base, setBase] = useState<SectionFields>(initial);
  const [f, setF] = useState<SectionFields>(() => (kept ? { ...initial, ...kept.fields } : initial));
  const [restored, setRestored] = useState(kept?.at ?? null);
  const [id, setId] = useState(sectionId);
  const [saving, setSaving] = useState<Saving>({ kind: 'idle' });
  const [tab, setTab] = useState<'main' | 'materials' | 'publish'>('main');
  // A draft from the AI helper replaces the whole model, so the board starts again with it.
  const [board, setBoard] = useState(0);
  const problems = useMemo(() => checkSection(f), [f]);
  const draftKey = keyFor(id);
  useKeepDraft(draftKey, f, base);
  const startOver = () => {
    clearDraft(draftKey);
    setF(base);
    setRestored(null);
    setBoard((n) => n + 1);
  };
  const set = (patch: Partial<SectionFields>) => {
    setF((x) => ({ ...x, ...patch }));
    setSaving({ kind: 'idle' });
  };
  const setLinks = useCallback((change: (ls: SectionLink[]) => SectionLink[]) => {
    setF((x) => ({ ...x, links: change(x.links) }));
    setSaving({ kind: 'idle' });
  }, []);

  const labelOf = useCallback(
    (v: string) => {
      const i = f.variables.findIndex((x) => x.id === v);
      return f.variables[i]?.label.trim() || t('model.unnamed', { n: i + 1 });
    },
    [f.variables, t],
  );

  const setVar = (i: number, patch: Partial<{ label: string; desc: string }>) =>
    set({ variables: f.variables.map((v, j) => (j === i ? { ...v, ...patch } : v)) });
  const addVar = () => f.variables.length < L.vars[1] && set({ variables: [...f.variables, { id: nextVarId(f.variables), label: '', desc: '' }] });
  const removeVar = (v: string) =>
    set({ variables: f.variables.filter((x) => x.id !== v), links: f.links.filter((l) => l.from !== v && l.to !== v) });

  const save = async () => {
    setSaving({ kind: 'saving' });
    try {
      const wait = await waitBeforeWrite();
      if (wait > 0) {
        setSaving({ kind: 'error', text: t('editor.wait', { s: wait }) });
        return;
      }
      const saved = await saveSection(f, id);
      // The topic given to the AI, or else the section's intro, waits for the section's first task.
      const topic = (ideaOf(draftKey).trim() || f.about.trim()).slice(0, IDEA_MAX);
      handOff(taskKeyOf(saved), topic, false);
      // Published: nothing is left to keep on this device.
      clearDraft(draftKey);
      setBase(f);
      setRestored(null);
      setId(saved);
      window.history.replaceState(null, '', editSectionHref(saved));
      setSaving({ kind: 'saved', id: saved, topic });
    } catch (e) {
      setSaving({ kind: 'error', text: t('editor.saveFailed', { code: errorCode(e) }) });
    }
  };

  const ready = problems.length === 0;
  const problemsOn = (x: string) => problems.filter((p) => tabOfProblem(p.key) === x).length;
  const accent = accentOf(packs, f.discipline) ?? '#2453c0';

  return (
    <main className="page editor accented" style={{ '--accent': accent } as CSSProperties}>
      <PageHead
        trail={<a href={teachHref}>{t('teach.title')}</a>}
        title={id ? t('model.editTitle') : t('model.title')}
        lead={t('model.lead')}
      />

      {restored !== null && <RestoredNote at={restored} onStartOver={startOver} onKeep={() => setRestored(null)} />}

      <EditorTabs
        base="section"
        label={t('tabs.label')}
        active={tab}
        onSelect={setTab}
        problemsLabel={(n) => t('check.left', { n })}
        tabs={[
          { id: 'main', label: t('tabs.model'), problems: problemsOn('main') },
          { id: 'materials', label: t('tabs.materials'), problems: problemsOn('materials') },
          { id: 'publish', label: t('tabs.publish'), problems: problemsOn('publish') },
        ]}
      />

      <div className="editor-grid">
        <div className="editor-form">
          <TabPanel base="section" id="main" active={tab}>
          {aiEnabled && aiProvider === 'gemini' && (
            <AiModelHelper
              jobKey={draftKey}
              discipline={f.discipline}
              lang={f.lang}
              filled={f.links.length > 0 || f.variables.some((v) => v.label.trim())}
              onDraft={(d) => {
                set({ ...d, title: d.title || f.title, about: d.about || f.about });
                setBoard((n) => n + 1);
              }}
            />
          )}

          <fieldset className="form-group">
            <legend>{t('model.about')}</legend>
            <div className="form-row two">
              <Field label={t('model.subject')}>
                <select value={f.discipline} onChange={(e) => isDiscipline(e.target.value) && set({ discipline: e.target.value as DisciplineId })}>
                  {DISCIPLINES.map((d) => (
                    <option key={d} value={d}>
                      {t(`discipline.${d}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('model.lang')}>
                <select value={f.lang} onChange={(e) => isLang(e.target.value) && set({ lang: e.target.value as Lang })}>
                  {LANGS.map((l) => (
                    <option key={l.id} value={l.id} lang={l.html}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label={t('model.name')} hint={`${count(f.title)} / ${L.title[1]}`}>
              <input lang={htmlLang(f.lang)} value={f.title} maxLength={L.title[1]} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label={t('model.intro')} hint={<>{t('model.introHint')} {count(f.about)} / {L.about[1]}</>}>
              <textarea lang={htmlLang(f.lang)} rows={4} value={f.about} maxLength={L.about[1]} onChange={(e) => set({ about: e.target.value })} />
            </Field>
          </fieldset>

          <fieldset className="form-group">
            <legend>{t('model.vars')}</legend>
            <p className="muted small">{t('model.varsLead', { max: L.vars[1] })}</p>
            <ol className="var-list">
              {f.variables.map((v, i) => (
                <li key={v.id} className="var-row">
                  <span className="var-num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <Field label={t('model.label', { n: i + 1 })}>
                    <input lang={htmlLang(f.lang)} value={v.label} maxLength={L.label[1]} onChange={(e) => setVar(i, { label: e.target.value })} />
                  </Field>
                  <Field label={t('model.desc')}>
                    <input lang={htmlLang(f.lang)} value={v.desc} maxLength={L.desc} onChange={(e) => setVar(i, { desc: e.target.value })} />
                  </Field>
                  {f.variables.length > L.vars[0] && (
                    <button type="button" className="secondary" onClick={() => removeVar(v.id)} aria-label={t('model.removeVar', { name: labelOf(v.id) })}>
                      {t('editor.remove')}
                    </button>
                  )}
                </li>
              ))}
            </ol>
            {f.variables.length < L.vars[1] && (
              <button type="button" className="secondary" onClick={addVar}>
                <Icon name="plus" size={18} /> {t('model.addVar')}
              </button>
            )}
          </fieldset>

          <fieldset className="form-group">
            <legend>{t('model.links')}</legend>
            <p className="muted small">{t('model.linksLead')}</p>
            <ReactFlowProvider key={board}>
              <ModelBoard f={f} labelOf={labelOf} setLinks={setLinks} />
            </ReactFlowProvider>
            <LinkList f={f} labelOf={labelOf} setLinks={setLinks} />
          </fieldset>

          </TabPanel>

          <TabPanel base="section" id="materials" active={tab}>
            <MaterialsFields materials={f.materials} lead={t('mat.sectionLead', { n: LIMITS.materials })} onChange={(materials) => set({ materials })} />
          </TabPanel>

          <TabPanel base="section" id="publish" active={tab}>
          <fieldset className="form-group">
            <legend>{t('editor.publish')}</legend>
            <Field label={t('model.ownerName')} hint={t('editor.nameHint')}>
              <input value={f.ownerName} maxLength={L.name} autoComplete="off" onChange={(e) => set({ ownerName: e.target.value })} />
            </Field>
            <StatusPicker
              value={f.status}
              onChange={(status) => set({ status })}
              hints={{ public: t('model.publicHint'), link: t('model.linkHint'), draft: t('model.draftHint') }}
            />
          </fieldset>
          </TabPanel>
        </div>

        <aside className="editor-check" aria-live="polite">
          <div className="check-head">
            <h2>{t('editor.check')}</h2>
            {!ready && <span className="check-count">{t('check.left', { n: problems.length })}</span>}
          </div>
          {ready ? (
            <p className="check-ok">
              <Icon name="check" size={18} /> {t('model.ready')}
            </p>
          ) : (
            <ul className="check-problems">
              {problems.map((p, i) => (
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
                  ? t('model.savePublic')
                  : f.status === 'link'
                    ? t('model.saveLink')
                    : t('editor.saveDraft')}
            </button>
          )}
          {saving.kind === 'saved' && (
            <div className="check-ok next-step" role="status">
              <p>{t('model.saved')}</p>
              {/* The next step is the task: with the AI, from the same topic, already being drafted. */}
              {aiEnabled && aiProvider === 'gemini' && count(saving.topic) >= 10 ? (
                <>
                  <a
                    className="primary wide"
                    href={newTaskHref(saving.id, true)}
                    onClick={() => handOff(taskKeyOf(saving.id), saving.topic, true)}
                  >
                    <Icon name="plus" size={18} /> {t('model.nextTask')}
                  </a>
                  <p className="muted small">{t('model.nextTaskLead')}</p>
                </>
              ) : (
                <a className="primary wide" href={newTaskHref(saving.id)}>
                  <Icon name="plus" size={18} /> {t('model.writeTask')}
                </a>
              )}
              <p className="saved-links">
                <a href={sectionHref(saving.id)}>{t('model.open')}</a>
              </p>
              {base.status !== 'draft' && <ShareLink href={sectionHref(saving.id)} status={base.status} />}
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

/** The task editor's key for a new task in a section, as the task editor names it. */
const taskKeyOf = (sectionId: string) => `task:new/${sectionId}`;

/** A whole model from a topic. It replaces what is on the board, so with a model there it asks twice. */
function AiModelHelper({
  jobKey,
  discipline,
  lang,
  filled,
  onDraft,
}: {
  jobKey: string;
  discipline: string;
  lang: Lang;
  filled: boolean;
  onDraft: (d: SectionDraft) => void;
}) {
  const { t } = useSettings();
  const [idea, setIdea] = useState(() => ideaOf(jobKey));
  const [confirm, setConfirm] = useState(false);
  const job = useJob(jobKey);
  const state = job?.state ?? 'idle';
  // A model that came while the editor was closed, or just now, goes onto the board once.
  useEffect(() => {
    if (job?.state !== 'done' || job.result === undefined) return;
    const draft = takeResult(jobKey) as SectionDraft | undefined;
    if (draft) onDraft(draft);
  }, [job, jobKey, onDraft]);
  const go = () => {
    if (filled && !confirm) {
      setConfirm(true);
      return;
    }
    setConfirm(false);
    runJob(
      jobKey,
      async () => {
        const draft = parseSectionDraft(await draftSectionWithAi({ discipline, lang, idea: idea.trim() }));
        if (!draft) throw new Error('bad-draft');
        return draft;
      },
      errorCode,
    );
  };
  return (
    <section className="form-group ai-box">
      <h2>{t('aiModel.title')}</h2>
      <p className="muted small">{t('aiModel.lead')}</p>
      <p className="muted small">{t('aiModel.privacy')}</p>
      <p className="muted small">{t('aiModel.carry')}</p>
      <Field label={t('aiModel.idea')} hint={`${count(idea)} / ${IDEA_MAX}`}>
        <textarea
          lang={htmlLang(lang)}
          rows={2}
          value={idea}
          maxLength={IDEA_MAX}
          onChange={(e) => {
            setIdea(e.target.value);
            keepIdea(jobKey, e.target.value);
          }}
        />
      </Field>
      <button type="button" className="secondary" disabled={state === 'busy' || count(idea) < 10} onClick={go}>
        {state === 'busy' ? t('aiModel.busy') : confirm ? t('aiModel.replace') : t('aiModel.go')}
      </button>
      {confirm && state !== 'busy' && (
        <p className="muted small" role="status">
          {t('aiModel.replaceAsk')}
        </p>
      )}
      {state === 'busy' && (
        <p className="muted small" role="status">
          {t('ai.away')}
        </p>
      )}
      {state === 'done' && !confirm && (
        <p className="check-ok" role="status">
          {t('aiModel.done')}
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

const COL_W = 250;
const ROW_H = 160;
/** Cards are laid out three to a row; a teacher drags them where they read best. */
const gridAt = (i: number): XYPosition => ({ x: (i % 3) * COL_W, y: Math.floor(i / 3) * ROW_H + (i % 3 === 1 ? 40 : 0) });

const toEdge = (l: SectionLink, selected: boolean): LinkEdge => ({
  id: linkId(l.from, l.to),
  source: l.from,
  target: l.to,
  sourceHandle: 'out',
  targetHandle: 'in-knob',
  type: 'causal',
  selected,
  data: { sign: l.sign, strength: l.strength },
});

const NEXT_STRENGTH: Record<Strength, Strength> = { 1: 2, 2: 3, 3: 1 };
const FIT = { padding: { top: '24px', bottom: '24px', x: '24px' }, maxZoom: 1 } as const;

function ModelBoard({
  f,
  labelOf,
  setLinks,
}: {
  f: SectionFields;
  labelOf: (v: string) => string;
  setLinks: (change: (ls: SectionLink[]) => SectionLink[]) => void;
}) {
  const { t, theme } = useSettings();
  const [nodes, setNodes, onNodesChange] = useNodesState<VarNode>(
    f.variables.map((v, i) => ({ id: v.id, type: 'variable', position: gridAt(i), data: { role: 'normal' }, deletable: false })),
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { fitView } = useReactFlow();

  // Cards follow the list of variables: a new one takes the next free place, a removed one goes.
  // Only a change in which variables there are touches the cards, so a dragged card stays put.
  const ids = f.variables.map((v) => v.id).join();
  useEffect(() => {
    const wanted = ids.split(',');
    setNodes((ns) => {
      const placed = ns.filter((n) => wanted.includes(n.id));
      for (const v of wanted) {
        if (placed.some((n) => n.id === v)) continue;
        const free = (p: XYPosition) => placed.every((n) => Math.abs(n.position.x - p.x) > 120 || Math.abs(n.position.y - p.y) > 80);
        const slot = Array.from({ length: 24 }, (_, i) => gridAt(i)).find(free) ?? gridAt(placed.length);
        placed.push({ id: v, type: 'variable', position: slot, data: { role: 'normal' }, deletable: false });
      }
      return placed.length === ns.length && placed.every((n, i) => n === ns[i]) ? ns : placed;
    });
    // A new card may land outside the view: show every card again once it is measured.
    const timer = window.setTimeout(() => void fitView({ ...FIT, duration: 200 }), 60);
    return () => window.clearTimeout(timer);
  }, [ids, setNodes, fitView]);

  const edges = useMemo(() => f.links.map((l) => toEdge(l, selected.has(linkId(l.from, l.to)))), [f.links, selected]);

  const update = useCallback(
    (id: string, change: (l: SectionLink) => SectionLink) => setLinks((ls) => ls.map((l) => (linkId(l.from, l.to) === id ? change(l) : l))),
    [setLinks],
  );
  const removeLink = useCallback((id: string) => setLinks((ls) => ls.filter((l) => linkId(l.from, l.to) !== id)), [setLinks]);

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return;
      setLinks((ls) =>
        ls.length >= L.links[1] || ls.some((l) => l.from === c.source && l.to === c.target)
          ? ls
          : [...ls, { from: c.source, to: c.target, sign: 1, strength: 2, why: '' }],
      );
    },
    [setLinks],
  );
  const isValidConnection = useCallback(
    (c: LinkEdge | Connection) => c.source !== c.target && !f.links.some((l) => l.from === c.source && l.to === c.target),
    [f.links],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<LinkEdge>) => {
      for (const c of changes.getByType('remove')) removeLink(c.id);
      const picks = changes.getByType('select');
      if (picks.length === 0) return;
      setSelected((s) => {
        const next = new Set(s);
        for (const c of picks) {
          if (c.selected) next.add(c.id);
          else next.delete(c.id);
        }
        return next;
      });
    },
    [removeLink],
  );

  const ctx: LevelCtx = useMemo(
    () => ({
      labelOf,
      descOf: (v) => f.variables.find((x) => x.id === v)?.desc.trim() || undefined,
      effectShown: () => null,
      isLinkActive: () => false,
      isFocusNode: () => false,
      isFocusLink: () => false,
      showStrength: true,
      askSign: () => undefined,
      flipSign: (id) => update(id, (l) => ({ ...l, sign: -l.sign as Sign })),
      cycleStrength: (id) => update(id, (l) => ({ ...l, strength: NEXT_STRENGTH[l.strength] })),
      removeLink,
    }),
    [labelOf, f.variables, update, removeLink],
  );

  return (
    <LevelContext.Provider value={ctx}>
      <EdgeMarkers scale={theme === 'contrast' ? 1.4 : 1} />
      <div className="model-board" aria-label={t('model.board')}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          isValidConnection={isValidConnection}
          deleteKeyCode={['Backspace', 'Delete']}
          fitView
          fitViewOptions={FIT}
          minZoom={0.4}
          maxZoom={1.6}
          connectionLineStyle={{ stroke: 'var(--ink)', strokeWidth: 2, strokeDasharray: '5 5' }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.3} color="var(--dots)" />
          <Controls showInteractive={false} position="bottom-left" />
        </ReactFlow>
      </div>
    </LevelContext.Provider>
  );
}

/** Every arrow as a row: the keyboard way to draw the model, and where each arrow is explained. */
function LinkList({
  f,
  labelOf,
  setLinks,
}: {
  f: SectionFields;
  labelOf: (v: string) => string;
  setLinks: (change: (ls: SectionLink[]) => SectionLink[]) => void;
}) {
  const { t } = useSettings();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const exists = f.links.some((l) => l.from === from && l.to === to);
  const canAdd = !!from && !!to && from !== to && !exists && f.links.length < L.links[1];
  const edit = (i: number, patch: Partial<SectionLink>) => setLinks((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <div className="model-links">
      {f.links.length === 0 && <p className="empty">{t('model.noLinks')}</p>}
      <ol className="link-rows">
        {f.links.map((l, i) => {
          const ends = { from: labelOf(l.from), to: labelOf(l.to) };
          return (
            <li key={linkId(l.from, l.to)} className="link-row">
              <span className="link-ends">
                {ends.from} <span aria-hidden="true">→</span> {ends.to}
              </span>
              <div className="segmented" role="radiogroup" aria-label={t('model.signOf', ends)}>
                {([1, -1] as Sign[]).map((s) => (
                  <label key={s} className={l.sign === s ? 'on' : ''}>
                    <input type="radio" name={`sign-${i}`} checked={l.sign === s} onChange={() => edit(i, { sign: s })} />
                    {s > 0 ? t('model.plus') : t('model.minus')}
                  </label>
                ))}
              </div>
              <label className="form-field compact">
                <span className="form-label">{t('model.strength')}</span>
                <select value={l.strength} onChange={(e) => edit(i, { strength: Number(e.target.value) as Strength })}>
                  {([1, 2, 3] as Strength[]).map((s) => (
                    <option key={s} value={s}>
                      {t(`strength.${s}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field link-why">
                <span className="form-label">{t('model.why')}</span>
                <input lang={htmlLang(f.lang)} value={l.why} maxLength={L.why[1]} onChange={(e) => edit(i, { why: e.target.value })} />
              </label>
              <button type="button" className="secondary" onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))} aria-label={t('links.delete', ends)}>
                {t('editor.remove')}
              </button>
            </li>
          );
        })}
      </ol>
      {f.links.length < L.links[1] && (
        <div className="form-row link-add">
          <Field label={t('model.from')}>
            <select value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">{t('editor.choose')}</option>
              {f.variables.map((v) => (
                <option key={v.id} value={v.id}>
                  {labelOf(v.id)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('model.to')}>
            <select value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">{t('editor.choose')}</option>
              {f.variables
                .filter((v) => v.id !== from)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {labelOf(v.id)}
                  </option>
                ))}
            </select>
          </Field>
          <button
            type="button"
            className="secondary"
            disabled={!canAdd}
            onClick={() => {
              setLinks((ls) => [...ls, { from, to, sign: 1, strength: 2, why: '' }]);
              setTo('');
            }}
          >
            <Icon name="plus" size={18} /> {t('model.addLink')}
          </button>
        </div>
      )}
    </div>
  );
}
