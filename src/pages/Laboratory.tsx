import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlaskConical, Wand2, Loader2, AlertTriangle, ArrowRight, Target, Trophy,
  RotateCcw, CheckCircle2, BookOpenCheck, Repeat, Compass, DoorOpen, RotateCw, Move, MousePointerClick, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, Progress } from '@/components/ui';
import LabStage, { type ComponentRuntimeState } from '@/components/LabStage';
import QuestionPanel from '@/components/QuestionPanel';
import { subjectOptions } from '@/lib/content';
import type { LabComponent, LabEnvironment, LabQuestion } from '@/lib/lab-engine';
import { saveGeneratedExperiment, loadGeneratedExperiments } from '@/lib/supabase';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import { buildAvailableSubjects, languageOptions } from '@/lib/i18n';

type Phase = 'intro' | 'exploring' | 'done';

interface LabEnvApiResponse extends LabEnvironment {
  needsClarification?: boolean;
  clarificationQuestion?: string;
}

const EXPLORATION_EXAMPLES = [
  'Show me the inside of a human heart',
  'I want to explore the solar system',
  'Show me how a plant cell works',
  'Let me explore the layers of the Earth',
  'Show me a medieval castle',
  'I want to understand how fractions work',
];

function buildInitialComponentStates(env: LabEnvironment): Record<string, ComponentRuntimeState> {
  const out: Record<string, ComponentRuntimeState> = {};
  for (const c of env.components) {
    out[c.id] = {
      offsetX: 0,
      offsetY: 0,
      rotation: c.initialRotation ?? 0,
      isOpen: c.initialOpen ?? true,
    };
  }
  return out;
}

export default function Laboratory() {
  const { profile, logActivity, toast, tr, go } = useApp();
  const [prompt, setPrompt] = useState('');
  const [subjectChoice, setSubjectChoice] = useState('auto');
  const [lang, setLang] = useState(profile?.language ?? 'en');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [clarify, setClarify] = useState<string | null>(null);

  const [env, setEnv] = useState<LabEnvironment | null>(null);
  const [vars, setVars] = useState<Record<string, number>>({});
  const [componentStates, setComponentStates] = useState<Record<string, ComponentRuntimeState>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [questionCache, setQuestionCache] = useState<Record<string, LabQuestion>>({});
  const [askedHistory, setAskedHistory] = useState<Record<string, string[]>>({});
  const [loadingQuestionFor, setLoadingQuestionFor] = useState<string | null>(null);
  const [questionError, setQuestionError] = useState<string | null>(null);

  const [solvedObjectIds, setSolvedObjectIds] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState<LabQuestion[]>([]);
  const [xp, setXp] = useState(0);
  const [phase, setPhase] = useState<Phase>('intro');

  const [savedLabs, setSavedLabs] = useState<
    { id: string; topic: string; subject: string; payload: unknown; created_at: string }[]
  >([]);
  const genBusyRef = useRef(false);
  const questionBusyRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    loadGeneratedExperiments()
      .then(list => setSavedLabs(list))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (profile?.language) setLang(profile.language);
  }, [profile?.language]);

  const allSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);
  const totalParts = env?.components.length ?? 0;
  const exploredCount = solvedObjectIds.length;
  const selectedComponent: LabComponent | null =
    env && selectedId ? env.components.find(c => c.id === selectedId) ?? null : null;
  const selectedState = selectedComponent ? componentStates[selectedComponent.id] : undefined;

  const generateEnvironment = async (overridePrompt?: string) => {
    if (genBusyRef.current) return;
    const clean = (overridePrompt ?? prompt).trim();
    if (clean.length < 3) {
      setClarify('Describe anything you want to explore — for example, "Show me the inside of a human heart" or "I want to explore the solar system".');
      setGenError(null);
      return;
    }

    genBusyRef.current = true;
    setClarify(null);
    setGenerating(true);
    setGenError(null);

    try {
      const data = await postAiJson<LabEnvApiResponse>('/api/ai/lab', {
        prompt: clean,
        subject: subjectChoice === 'auto' ? undefined : subjectChoice,
        language: lang,
        profile: buildProfilePayload(profile),
      });

      if (data.needsClarification) {
        setClarify(data.clarificationQuestion || 'Tell me a little more specifically what you want to explore so I can build the interactive environment.');
        return;
      }

      const normalized: LabEnvironment = {
        ...data,
        backdropShapes: Array.isArray(data.backdropShapes) ? data.backdropShapes : [],
        flows: Array.isArray(data.flows) ? data.flows : [],
        components: Array.isArray(data.components) ? data.components : [],
        variables: Array.isArray(data.variables) ? data.variables : [],
        objectives: Array.isArray(data.objectives) ? data.objectives : [],
        concepts: Array.isArray(data.concepts) ? data.concepts : [],
        limitations: data.limitations ?? null,
      };

      openEnvironment(normalized);
      logActivity({
        kind: 'experiment',
        title: `Explored lab: ${normalized.title}`,
        subject: normalized.subject,
      });

      const saved = await saveGeneratedExperiment(
        normalized.topic,
        normalized.subject,
        normalized.level,
        profile?.grade ?? '',
        profile?.curriculum ?? '',
        normalized,
      );
      if (saved) {
        setSavedLabs(prev => [saved, ...prev.filter(p => p.id !== saved.id)].slice(0, 8));
      }
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not generate that visual environment. Please try again.');
      setGenError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      genBusyRef.current = false;
      setGenerating(false);
    }
  };

  const openEnvironment = (normalized: LabEnvironment) => {
    setEnv(normalized);
    setVars(Object.fromEntries(normalized.variables.map(v => [v.name, v.initial])));
    setComponentStates(buildInitialComponentStates(normalized));
    setSelectedId(null);
    setQuestionCache({});
    setAskedHistory({});
    setLoadingQuestionFor(null);
    setQuestionError(null);
    setSolvedObjectIds([]);
    setMistakes([]);
    setXp(0);
    setPhase('exploring');
  };

  const requestObjectQuestion = useCallback(
    async (
      comp: LabComponent,
      environment: LabEnvironment,
      runtimeState?: ComponentRuntimeState,
      currentVars?: Record<string, number>,
      forceNew = false,
    ) => {
      if (!forceNew && questionCache[comp.id]) {
        setQuestionError(null);
        return;
      }
      if (questionBusyRef.current.has(comp.id)) return;
      questionBusyRef.current.add(comp.id);

      setLoadingQuestionFor(comp.id);
      setQuestionError(null);

      try {
        const q = await postAiJson<LabQuestion>('/api/ai/lab/object-question', {
          topic: environment.topic,
          subject: environment.subject,
          environmentTitle: environment.title,
          objectId: comp.id,
          objectName: comp.name,
          objectCategory: comp.category,
          objectRole: comp.role,
          isOpen: comp.canOpenClose ? (runtimeState?.isOpen ?? comp.initialOpen ?? true) : undefined,
          rotation: comp.canRotate ? (runtimeState?.rotation ?? comp.initialRotation ?? 0) : undefined,
          variables: currentVars ?? vars,
          previousQuestions: askedHistory[comp.id] ?? [],
          language: lang,
          profile: buildProfilePayload(profile),
        });

        setQuestionCache(prev => ({ ...prev, [comp.id]: q }));
        setAskedHistory(prev => ({
          ...prev,
          [comp.id]: [...(prev[comp.id] ?? []), q.question],
        }));
      } catch (err) {
        const msg = formatAiErrorMessage(err, `Could not generate a question for ${comp.name}.`);
        setQuestionError(msg);
      } finally {
        questionBusyRef.current.delete(comp.id);
        setLoadingQuestionFor(curr => (curr === comp.id ? null : curr));
      }
    },
    [askedHistory, lang, profile, questionCache, vars],
  );

  const handleSelectComponent = useCallback(
    (componentId: string) => {
      if (!env) return;
      const comp = env.components.find(c => c.id === componentId);
      if (!comp) return;
      setSelectedId(componentId);
      requestObjectQuestion(comp, env, componentStates[componentId], vars, false);
    },
    [componentStates, env, requestObjectQuestion, vars],
  );

  const handleUpdateComponentState = useCallback(
    (componentId: string, patch: Partial<ComponentRuntimeState>) => {
      setComponentStates(prev => {
        const existing = prev[componentId] ?? { offsetX: 0, offsetY: 0, rotation: 0, isOpen: true };
        return {
          ...prev,
          [componentId]: { ...existing, ...patch },
        };
      });
    },
    [],
  );

  const handleAnswered = (question: LabQuestion, correct: boolean) => {
    if (correct) {
      setSolvedObjectIds(prev => (prev.includes(question.objectId) ? prev : [...prev, question.objectId]));
      setXp(x => x + 10);
      toast({ text: `+10 XP — ${question.objectName} mastered`, tone: 'success' });
    } else {
      setMistakes(prev => (prev.some(m => m.id === question.id) ? prev : [...prev, question]));
    }
  };

  const finishExploration = () => {
    if (!env) return;
    const score = totalParts ? Math.round((exploredCount / totalParts) * 100) : 100;
    logActivity({
      kind: 'experiment',
      title: `Completed lab: ${env.title}`,
      subject: env.subject,
      score,
    });
    logActivity({
      kind: 'achievement',
      title: `Explorer: ${env.topic}`,
      subject: env.subject,
    });
    setPhase('done');
  };

  const resetAll = () => {
    setEnv(null);
    setPrompt('');
    setSelectedId(null);
    setQuestionCache({});
    setAskedHistory({});
    setSolvedObjectIds([]);
    setMistakes([]);
    setXp(0);
    setPhase('intro');
  };

  if (phase === 'intro' || !env) {
    return (
      <div className="space-y-6">
        <PageHeader title={tr('nav.lab', 'Virtual Laboratory')} icon={<FlaskConical size={22} />} />

        <div className="max-w-3xl mx-auto text-center pt-4 pb-1 animate-fadeUp">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-primary-500/20 border border-primary-300/30 grid place-items-center text-primary-300 mb-4">
            <Compass size={26} />
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold text-balance">
            What would you like to explore today?
          </h1>
          <p className="mt-3 text-ink-muted max-w-2xl mx-auto">
            Describe any topic, system, place, or concept across any subject. ThinkAgain builds an interactive visual environment where every part can be inspected, manipulated, and questioned.
          </p>
        </div>

        <div className="max-w-3xl mx-auto card p-6 md:p-8 animate-fadeUp space-y-4">
          <div>
            <label className="label" htmlFor="lab-prompt-input">Describe your environment</label>
            <input
              id="lab-prompt-input"
              className="input !py-3.5 !text-base"
              placeholder='e.g. "Show me the inside of a human heart" · "I want to explore the solar system" · "Show me a medieval castle"'
              value={prompt}
              onChange={e => { setPrompt(e.target.value); setGenError(null); setClarify(null); }}
              onKeyDown={e => e.key === 'Enter' && !generating && generateEnvironment()}
              disabled={generating}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="lab-subject-select">{tr('common.subject', 'Subject')} (optional)</label>
              <select
                id="lab-subject-select"
                className="select !py-2.5 text-xs"
                value={subjectChoice}
                onChange={e => setSubjectChoice(e.target.value)}
                disabled={generating}
              >
                <option value="auto">{tr('common.autoDetect', 'Auto-detect subject')}</option>
                {allSubjects.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="lab-lang-select">{tr('common.language', 'Language')}</label>
              <select
                id="lab-lang-select"
                className="select !py-2.5 text-xs"
                value={lang}
                onChange={e => setLang(e.target.value)}
                disabled={generating}
              >
                {languageOptions.map(l => <option key={l.code} value={l.code}>{l.nativeLabel}</option>)}
              </select>
            </div>
          </div>

          {genError && (
            <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-error-300 flex items-center gap-2">
                <AlertTriangle size={15} className="shrink-0" /> {genError}
              </p>
              <button type="button" className="btn-secondary text-xs !py-1.5" onClick={() => generateEnvironment()} disabled={generating}>
                <RefreshCw size={12} /> Retry
              </button>
            </div>
          )}
          {clarify && (
            <div className="rounded-xl bg-warning-500/10 border border-warning-500/30 p-3">
              <p className="text-xs text-warning-300 flex gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" /> {clarify}
              </p>
            </div>
          )}

          <button
            type="button"
            className="btn-primary w-full px-6"
            onClick={() => generateEnvironment()}
            disabled={generating}
          >
            {generating
              ? <><Loader2 size={17} className="animate-spin" /> Generating interactive environment…</>
              : <><Wand2 size={17} /> Generate Interactive Environment</>}
          </button>

          <p className="text-xs text-ink-muted">
            Calibrated for {profile?.grade ?? 'your grade'} ({profile?.curriculum ?? 'curriculum'}) in {languageOptions.find(l => l.code === lang)?.name ?? lang}.
          </p>

          <div className="pt-2 border-t hairline space-y-2">
            <p className="text-xs font-semibold text-ink-muted">Try asking for:</p>
            <div className="flex flex-wrap gap-2">
              {EXPLORATION_EXAMPLES.map(example => (
                <button
                  key={example}
                  type="button"
                  disabled={generating}
                  className="text-left rounded-lg px-3 py-1.5 text-xs bg-ink-bg2 border border-white/10 text-ink-body hover:border-primary-300/50 transition-colors"
                  onClick={() => {
                    setPrompt(example);
                    setGenError(null);
                    setClarify(null);
                  }}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        </div>

        {savedLabs.length > 0 && (
          <div className="max-w-3xl mx-auto">
            <p className="text-xs font-semibold text-ink-muted mb-3">Recent environments</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {savedLabs.slice(0, 6).map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="card card-hover p-4 text-left"
                  onClick={() => {
                    const p = item.payload as LabEnvironment | null;
                    if (p && Array.isArray(p.components) && p.components.length > 0) {
                      openEnvironment(p);
                    } else {
                      setPrompt(item.topic);
                      generateEnvironment(item.topic);
                    }
                  }}
                >
                  <p className="text-sm font-semibold text-ink-text">{item.topic}</p>
                  <p className="text-xs text-ink-muted mt-1">
                    {item.subject} · {new Date(item.created_at).toLocaleDateString()}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (phase === 'done') {
    const score = totalParts ? Math.round((exploredCount / totalParts) * 100) : 100;
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <PageHeader
          title="Exploration complete"
          subtitle={`${env.title} · ${env.subject} · ${env.level}`}
          icon={<Trophy size={22} />}
        />
        <div className="card p-8 text-center animate-fadeUp">
          <div className="mx-auto w-16 h-16 rounded-3xl bg-success-500/15 border border-success-500/30 grid place-items-center text-success-300 mb-4">
            <Trophy size={28} />
          </div>
          <h2 className="text-2xl font-extrabold">
            {score >= 80 ? 'Thorough investigation!' : score >= 50 ? 'Strong exploration!' : 'Good start — keep discovering!'}
          </h2>
          <p className="mt-2 text-sm text-ink-muted tabular-nums">
            {exploredCount} of {totalParts} interactive parts mastered · {xp} XP earned
          </p>
          <div className="mt-5 max-w-sm mx-auto">
            <Progress value={score} tone={score >= 80 ? 'success' : score >= 50 ? 'violet' : 'warning'} />
          </div>

          <div className="mt-6 text-left space-y-2">
            <p className="text-sm font-bold flex items-center gap-2">
              <BookOpenCheck size={16} className="text-primary-300" /> Parts explored
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {env.components.map(comp => {
                const done = solvedObjectIds.includes(comp.id);
                return (
                  <p key={comp.id} className="text-xs text-ink-muted flex items-center gap-2">
                    <CheckCircle2 size={13} className={done ? 'text-success-400 shrink-0' : 'text-white/20 shrink-0'} />
                    <span className={done ? 'text-ink-body' : ''}>{comp.name}</span>
                  </p>
                );
              })}
            </div>

            {mistakes.length > 0 && (
              <div className="pt-3">
                <p className="text-sm font-bold text-warning-300 flex items-center gap-2">
                  <AlertTriangle size={15} /> Worth reviewing with the AI Tutor
                </p>
                {mistakes.slice(0, 4).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    className="text-xs text-warning-300 hover:underline block mt-1"
                    onClick={() => go('tutor')}
                  >
                    {m.objectName} ({m.concept}) — ask the AI Tutor
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <button type="button" className="btn-primary" onClick={() => setPhase('exploring')}>
              <Repeat size={15} /> Continue exploring
            </button>
            <button type="button" className="btn-secondary" onClick={resetAll}>
              <ArrowRight size={15} /> Explore something new
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeQuestion = selectedComponent ? questionCache[selectedComponent.id] ?? null : null;
  const isLoadingSelectedQuestion = Boolean(selectedComponent && loadingQuestionFor === selectedComponent.id);

  return (
    <div className="space-y-5">
      <PageHeader
        title={env.title}
        subtitle={`${env.subject} · ${env.level} · ${exploredCount}/${totalParts} parts mastered`}
        icon={<FlaskConical size={22} />}
      />

      {/* Mission & progress */}
      <div className="card p-4 md:p-5 flex flex-wrap items-center gap-4 justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-primary-300 flex items-center gap-1.5">
            <Target size={14} /> Exploration guide
          </p>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">{env.mission}</p>
        </div>
        <div className="w-44 shrink-0">
          <div className="flex justify-between text-[11px] text-ink-muted mb-1 tabular-nums">
            <span>Parts mastered</span>
            <span>{exploredCount}/{totalParts} · {xp} XP</span>
          </div>
          <Progress value={totalParts ? (exploredCount / totalParts) * 100 : 0} />
        </div>
      </div>

      {/* Main 2-Zone Sandbox: Visual Stage (left) + Object Inspector & AI Question (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
        <LabStage
          environment={env}
          vars={vars}
          selectedId={selectedId}
          componentStates={componentStates}
          solvedObjectIds={solvedObjectIds}
          onSelectComponent={handleSelectComponent}
          onUpdateComponentState={handleUpdateComponentState}
          onResetScene={() => setComponentStates(buildInitialComponentStates(env))}
          onVarChange={(name, value) => setVars(prev => ({ ...prev, [name]: value }))}
        />

        {/* Right Zone: Object Inspector & Tailored AI Question */}
        <aside className="card p-5 space-y-4">
          {!selectedComponent ? (
            <div className="space-y-3 py-4">
              <div className="w-11 h-11 rounded-2xl bg-primary-500/15 border border-primary-300/30 grid place-items-center text-primary-300">
                <MousePointerClick size={20} />
              </div>
              <h3 className="text-base font-bold text-ink-text">Select any part to investigate</h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Click any object inside the visual scene (or select it from the parts bar) to see what it does, manipulate it, and answer a question generated specifically for that component.
              </p>
              {env.objectives.length > 0 && (
                <div className="pt-3 border-t hairline space-y-1.5">
                  <p className="text-xs font-semibold text-ink-text">Learning objectives</p>
                  <ul className="space-y-1 text-xs text-ink-muted">
                    {env.objectives.map((obj, idx) => (
                      <li key={idx}>• {obj}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Selected Object Identity */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <span className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block"
                      style={{ backgroundColor: selectedComponent.accentColor }}
                      aria-hidden="true"
                    />
                    {selectedComponent.category}
                  </span>
                  {solvedObjectIds.includes(selectedComponent.id) && (
                    <span className="text-success-300 font-semibold flex items-center gap-1">
                      <CheckCircle2 size={13} /> Mastered
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-ink-text">{selectedComponent.name}</h3>
                <p className="text-xs text-ink-body leading-relaxed">{selectedComponent.role}</p>
                {selectedComponent.funFact && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">{selectedComponent.funFact}</p>
                )}
              </div>

              {/* Authentic Component Interactions (only shown when scientifically/historically accurate) */}
              {(selectedComponent.canOpenClose || selectedComponent.canRotate || selectedComponent.canMove) && (
                <div className="rounded-xl bg-ink-bg2 border border-white/10 p-3 space-y-2.5">
                  <p className="text-[11px] font-semibold text-ink-muted">Interact with {selectedComponent.shortLabel}</p>
                  <div className="flex flex-wrap gap-2">
                    {selectedComponent.canOpenClose && (
                      <button
                        type="button"
                        className="btn-secondary text-xs !py-1.5 !px-3 min-h-[36px]"
                        onClick={() =>
                          handleUpdateComponentState(selectedComponent.id, {
                            isOpen: !(selectedState?.isOpen ?? true),
                          })
                        }
                      >
                        <DoorOpen size={14} />
                        {(selectedState?.isOpen ?? true)
                          ? (selectedComponent.closeLabel || 'Close / Hide layer')
                          : (selectedComponent.openLabel || 'Open / Reveal layer')}
                      </button>
                    )}
                    {selectedComponent.canRotate && (
                      <>
                        <button
                          type="button"
                          className="btn-ghost text-xs !py-1.5 !px-2.5 min-h-[36px]"
                          onClick={() =>
                            handleUpdateComponentState(selectedComponent.id, {
                              rotation: ((selectedState?.rotation ?? 0) - 15 + 360) % 360,
                            })
                          }
                        >
                          <RotateCcw size={13} /> −15°
                        </button>
                        <button
                          type="button"
                          className="btn-ghost text-xs !py-1.5 !px-2.5 min-h-[36px]"
                          onClick={() =>
                            handleUpdateComponentState(selectedComponent.id, {
                              rotation: ((selectedState?.rotation ?? 0) + 15) % 360,
                            })
                          }
                        >
                          <RotateCw size={13} /> +15°
                        </button>
                        <span className="text-[11px] text-ink-muted self-center tabular-nums">
                          {selectedState?.rotation ?? 0}°
                        </span>
                      </>
                    )}
                    {selectedComponent.canMove && (
                      <span className="text-[11px] text-ink-muted flex items-center gap-1 self-center">
                        <Move size={12} /> Drag this part directly on the stage
                      </span>
                    )}
                  </div>
                  {selectedComponent.canOpenClose && (
                    <p className="text-[11px] text-primary-300 leading-snug">
                      {(selectedState?.isOpen ?? true)
                        ? (selectedComponent.stateNoteOpen || 'Currently open — pathway active.')
                        : (selectedComponent.stateNoteClosed || 'Currently closed — pathway blocked.')}
                    </p>
                  )}
                </div>
              )}

              {/* Object-Specific AI Question Panel */}
              <QuestionPanel
                topic={env.topic}
                subject={env.subject}
                objectName={selectedComponent.name}
                question={activeQuestion}
                loading={isLoadingSelectedQuestion}
                error={questionError}
                language={lang}
                onRetryGenerate={() =>
                  requestObjectQuestion(selectedComponent, env, selectedState, vars, true)
                }
                onAnswered={handleAnswered}
                onAskAnother={() =>
                  requestObjectQuestion(selectedComponent, env, selectedState, vars, true)
                }
              />
            </div>
          )}
        </aside>
      </div>

      {env.limitations && (
        <div className="card p-4 border-warning-500/30">
          <p className="text-xs text-warning-300 flex gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <span>Model note: {env.limitations}</span>
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary text-xs" onClick={finishExploration}>
          <Trophy size={14} /> Finish &amp; view summary
        </button>
        <button type="button" className="btn-ghost text-xs" onClick={resetAll}>
          <RotateCcw size={14} /> New exploration
        </button>
      </div>
    </div>
  );
}
