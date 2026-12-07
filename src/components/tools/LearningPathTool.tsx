import { useEffect, useRef, useState } from 'react';
import {
  Route, Sparkles, Loader2, CheckCircle2, ArrowRight, RefreshCcw,
  GraduationCap, FileText, Layers, Images, Mic, ClipboardList, AlertTriangle, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Progress } from '@/components/ui';
import TutorMarkdown from '@/components/TutorMarkdown';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import { isRtlLanguage } from '@/lib/i18n';
import { createInitialScheduleItem } from '@/lib/spaced-repetition';
import {
  loadRevisionSchedule,
  persistRevisionSchedule,
  saveStudyArtifact,
  type LearningPathStage,
  type SavedLearningPathArtifact,
} from '@/lib/study-store';

interface LearningPathToolProps {
  topic: string;
  subject: string;
  language: string;
  sourceText: string;
  sourceTitle: string;
  initialArtifact?: SavedLearningPathArtifact | null;
  onTopicChange?: (nextTopic: string) => void;
  onSaved?: (artifact: SavedLearningPathArtifact) => void;
}

export function LearningPathTool({
  topic,
  subject,
  language,
  sourceText,
  sourceTitle,
  initialArtifact,
  onTopicChange,
  onSaved,
}: LearningPathToolProps) {
  const { profile, toast, logActivity, go, openTool, openPracticeFromMaterial } = useApp();

  const [currentKnowledge, setCurrentKnowledge] = useState('');
  const [busy, setBusy] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adaptError, setAdaptError] = useState<string | null>(null);
  const [artifact, setArtifact] = useState<SavedLearningPathArtifact | null>(initialArtifact ?? null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkedStageId, setCheckedStageId] = useState<string | null>(null);
  const busyRef = useRef(false);
  const adaptingRef = useRef(false);

  useEffect(() => {
    if (initialArtifact) {
      setArtifact(initialArtifact);
      setSelectedIdx(0);
      setAnswers({});
      setCheckedStageId(null);
    }
  }, [initialArtifact]);

  const generate = async (topicOverride?: string) => {
    if (busyRef.current) return;
    const cleanTopic = (topicOverride ?? topic).trim();
    if (!cleanTopic && !sourceText.trim()) {
      setError('Enter a topic or upload/paste study material first.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setAdaptError(null);
    try {
      const data = await postAiJson<{
        title: string;
        detectedSubject: string;
        recommendedNextTopic: string;
        stages: LearningPathStage[];
      }>('/api/tools/learning-path', {
        topic: cleanTopic || sourceTitle || 'Study Material',
        subject: subject === 'auto' ? undefined : subject,
        currentKnowledge: currentKnowledge.trim() || undefined,
        sourceText: sourceText.trim() || undefined,
        sourceTitle: sourceTitle.trim() || undefined,
        language,
        profile: buildProfilePayload(profile),
      });

      if (!data.stages?.length) throw new Error('No learning stages returned.');

      const saved: SavedLearningPathArtifact = {
        id: crypto.randomUUID(),
        kind: 'learning-path',
        title: data.title || cleanTopic || sourceTitle || 'Learning Path',
        topic: cleanTopic || data.title || sourceTitle || 'Study Material',
        subject: data.detectedSubject || (subject === 'auto' ? 'General Studies' : subject),
        language,
        currentKnowledge: currentKnowledge.trim() || undefined,
        recommendedNextTopic: data.recommendedNextTopic,
        stages: data.stages,
        created_at: new Date().toISOString(),
      };

      await saveStudyArtifact(saved, { grade: profile?.grade, curriculum: profile?.curriculum });
      setArtifact(saved);
      setSelectedIdx(0);
      setAnswers({});
      setCheckedStageId(null);
      onSaved?.(saved);
      logActivity({ kind: 'lesson', title: `Learning Path: ${saved.title}`, subject: saved.subject });
      toast({ text: `Built ${saved.stages.length}-stage roadmap for "${saved.title}"`, tone: 'success' });
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not generate Learning Path.');
      setError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const activeStage = artifact?.stages[selectedIdx] ?? null;
  const completedCount = artifact ? artifact.stages.filter(s => s.completed).length : 0;
  const totalStages = artifact?.stages.length ?? 0;
  const pct = totalStages > 0 ? Math.round((completedCount / totalStages) * 100) : 0;

  const toggleStageComplete = async (stageId: string, forceCompleted?: boolean) => {
    if (!artifact) return;
    const updatedStages = artifact.stages.map(s =>
      s.id === stageId ? { ...s, completed: forceCompleted ?? !s.completed } : s,
    );
    const updated = { ...artifact, stages: updatedStages };
    setArtifact(updated);
    await saveStudyArtifact(updated, { grade: profile?.grade, curriculum: profile?.curriculum });
    onSaved?.(updated);
  };

  const checkStageQuizAndAdapt = async (allowLocalOnly = false) => {
    if (adaptingRef.current || !artifact || !activeStage) return;
    const qs = activeStage.practiceQuestions ?? [];
    if (qs.length === 0) {
      await toggleStageComplete(activeStage.id, true);
      return;
    }
    const missed: string[] = [];
    let correct = 0;
    for (const q of qs) {
      if (answers[q.id] === q.answer) correct++;
      else missed.push(q.prompt);
    }
    const score = Math.round((correct / qs.length) * 100);
    setCheckedStageId(activeStage.id);
    setAdaptError(null);

    if (allowLocalOnly) {
      await toggleStageComplete(activeStage.id, score >= 70);
      toast({
        text: score >= 70 ? `Stage saved (${score}%).` : `Score saved (${score}%). Retry AI adaptation anytime when available.`,
        tone: 'info',
      });
      return;
    }

    const nextStage = artifact.stages[selectedIdx + 1];
    adaptingRef.current = true;
    setAdapting(true);
    try {
      const adapt = await postAiJson<{
        readiness: string;
        recommendation: string;
        adjustedExplanation: string;
        extraPractice: LearningPathStage['practiceQuestions'];
      }>('/api/tools/learning-path/adapt', {
        topic: artifact.topic,
        subject: artifact.subject,
        currentStageTitle: activeStage.title,
        nextStageTitle: nextStage?.title ?? 'Final Mastery',
        scorePercent: score,
        missedPrompts: missed,
        language: artifact.language,
        profile: buildProfilePayload(profile),
      });

      const updatedStages = artifact.stages.map((s, idx) => {
        if (s.id === activeStage.id) {
          return {
            ...s,
            completed: score >= 70 ? true : s.completed,
            lastScore: score,
            adaptiveNote: adapt.recommendation,
            practiceQuestions:
              score < 70 && adapt.extraPractice?.length
                ? [...s.practiceQuestions, ...adapt.extraPractice.filter(ep => !s.practiceQuestions.some(old => old.id === ep.id))]
                : s.practiceQuestions,
          };
        }
        if (nextStage && idx === selectedIdx + 1 && adapt.adjustedExplanation) {
          return {
            ...s,
            adaptiveNote: adapt.adjustedExplanation,
          };
        }
        return s;
      });

      const updated = { ...artifact, stages: updatedStages };
      setArtifact(updated);
      await saveStudyArtifact(updated, { grade: profile?.grade, curriculum: profile?.curriculum });
      onSaved?.(updated);
      logActivity({
        kind: 'quiz',
        title: `Path stage: ${activeStage.title}`,
        subject: artifact.subject,
        score,
      });
      toast({
        text: score >= 70 ? `Stage passed (${score}%)! Next stage tailored.` : `Scored ${score}% — added reinforcement explanation & practice.`,
        tone: score >= 70 ? 'success' : 'info',
      });
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not run AI adaptation right now. Your answers are preserved.');
      setAdaptError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      adaptingRef.current = false;
      setAdapting(false);
    }
  };

  const launchActivity = (target: LearningPathStage['activities'][number]['target']) => {
    if (!artifact || !activeStage) return;
    const contextText = `${artifact.topic} — ${activeStage.title}\n\n${activeStage.explanation}\n\nObjectives:\n${activeStage.objectives.join('\n')}`;
    if (target === 'tutor') {
      go('tutor');
      return;
    }
    if (target === 'practice') {
      openPracticeFromMaterial({
        topic: `${artifact.topic}: ${activeStage.title}`,
        subject: artifact.subject,
        sourceText: contextText,
        language: artifact.language,
      });
      return;
    }
    const tabMap = {
      summary: 'Smart Summary',
      flashcards: 'Flashcards',
      infographic: 'Infographics',
      teachback: 'Teach-Back',
    } as const;
    openTool({
      targetTab: tabMap[target],
      topic: `${artifact.topic} — ${activeStage.title}`,
      subject: artifact.subject,
      sourceText: contextText,
      sourceTitle: activeStage.title,
      language: artifact.language,
      autoGenerate: target !== 'teachback',
    });
  };

  const schedulePathTopic = async () => {
    if (!artifact) return;
    const list = await loadRevisionSchedule();
    const item = createInitialScheduleItem({
      topic: artifact.topic,
      subject: artifact.subject,
      initialScore: pct || 75,
      sourceKind: 'learning-path',
      sourceMaterialId: artifact.id,
    });
    await persistRevisionSchedule([item, ...list]);
    toast({ text: `Scheduled "${artifact.topic}" for revision on ${item.nextReviewAt}`, tone: 'success' });
  };

  const activityIcon = (target: LearningPathStage['activities'][number]['target']) => {
    switch (target) {
      case 'tutor': return <GraduationCap size={13} />;
      case 'summary': return <FileText size={13} />;
      case 'flashcards': return <Layers size={13} />;
      case 'infographic': return <Images size={13} />;
      case 'teachback': return <Mic size={13} />;
      case 'practice': return <ClipboardList size={13} />;
    }
  };

  return (
    <div className="space-y-5">
      <div className="card p-5 md:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-extrabold flex items-center gap-2">
            <Route size={19} className="text-primary-300" /> AI Adaptive Learning Path
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Dynamic 7-stage mastery roadmap tailored to your starting level, with interactive practice and adaptive stage guidance.
          </p>
        </div>

        <div>
          <label className="label">What do you already know? (optional)</label>
          <input
            className="input !py-2 text-xs"
            placeholder="e.g. I know basic fractions, never studied derivatives yet, or struggling with verb tenses…"
            value={currentKnowledge}
            onChange={e => setCurrentKnowledge(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => generate()} disabled={busy}>
            {busy ? <><Loader2 size={16} className="animate-spin" /> Building 7-Stage Roadmap…</> : <><Sparkles size={16} /> Generate Learning Path</>}
          </button>
          {artifact && (
            <button type="button" className="btn-ghost text-xs" onClick={() => generate()} disabled={busy}>
              <RefreshCcw size={13} /> Regenerate
            </button>
          )}
        </div>
        {error && (
          <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-error-300 flex items-center gap-2"><AlertTriangle size={14} className="shrink-0" /> {error}</p>
            <button type="button" className="btn-secondary text-xs !py-1.5" onClick={() => generate()} disabled={busy}>
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        )}
      </div>

      {artifact && (
        <div className="space-y-5 animate-fadeUp" dir={isRtlLanguage(artifact.language) ? 'rtl' : 'ltr'}>
          {/* Roadmap Progress Header */}
          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap gap-2 mb-1">
                  <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30">{artifact.subject}</span>
                  <span className="chip surface-sub text-ink-muted">{completedCount} / {totalStages} stages completed</span>
                </div>
                <h3 className="text-lg font-extrabold">{artifact.title}</h3>
              </div>
              <button type="button" className="btn-ghost text-xs" onClick={schedulePathTopic}>
                Schedule Revision
              </button>
            </div>
            <Progress value={pct} tone={pct === 100 ? 'success' : 'violet'} showLabel />

            {/* Visual Stepped Roadmap Track */}
            <div className="pt-2 overflow-x-auto scrollbar-thin">
              <div className="flex items-stretch gap-2 min-w-[760px] pb-1">
                {artifact.stages.map((st, idx) => {
                  const isActive = idx === selectedIdx;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => { setSelectedIdx(idx); setCheckedStageId(null); }}
                      className={`flex-1 text-left rounded-xl border p-3 transition-all relative ${
                        isActive
                          ? 'border-primary-300 bg-primary-500/20 shadow-glow'
                          : st.completed
                            ? 'border-success-500/40 bg-success-500/10'
                            : 'surface-sub hover:border-primary-300/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[10px] font-extrabold uppercase tracking-wide text-primary-300">
                          Stage {idx + 1}
                        </span>
                        {st.completed && <CheckCircle2 size={14} className="text-success-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] font-semibold text-ink-muted truncate">{st.tier}</p>
                      <p className="text-xs font-bold text-ink-text line-clamp-2 mt-0.5">{st.title}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Active Stage Workspace */}
          {activeStage && (
            <div className="card p-5 md:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b hairline">
                <div>
                  <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30 text-[11px]">
                    Stage {selectedIdx + 1} · {activeStage.tier}
                  </span>
                  <h4 className="mt-2 text-xl font-extrabold">{activeStage.title}</h4>
                </div>
                <button
                  type="button"
                  onClick={() => toggleStageComplete(activeStage.id)}
                  className={`btn text-xs !px-3.5 !py-1.5 ${
                    activeStage.completed ? 'bg-success-500/20 text-success-300 border border-success-500/40' : 'btn-ghost'
                  }`}
                >
                  <CheckCircle2 size={14} /> {activeStage.completed ? 'Completed (Revisit anytime)' : 'Mark Stage Complete'}
                </button>
              </div>

              {activeStage.adaptiveNote && (
                <div className="rounded-xl border border-warning-400/35 bg-warning-500/10 p-3.5 text-xs space-y-1">
                  <p className="font-bold text-warning-300 flex items-center gap-1.5">
                    <AlertTriangle size={13} /> Personalized Adaptive Guidance
                  </p>
                  <p className="text-ink-body leading-relaxed">{activeStage.adaptiveNote}</p>
                </div>
              )}

              <div className="text-sm leading-relaxed">
                <TutorMarkdown content={activeStage.explanation} />
              </div>

              {/* Objectives */}
              <div className="surface-sub p-4 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wide text-primary-300">Learning Objectives</p>
                <ul className="space-y-1.5 text-xs text-ink-body">
                  {activeStage.objectives.map((obj, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 size={13} className="text-primary-300 shrink-0 mt-0.5" />
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Recommended Cross-Tool Activities */}
              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wide text-ink-muted">Recommended Activities for This Stage</p>
                <div className="flex flex-wrap gap-2">
                  {activeStage.activities.map((act, i) => (
                    <button
                      key={i}
                      type="button"
                      className="btn-secondary text-xs !px-3.5 !py-1.5"
                      onClick={() => launchActivity(act.target)}
                    >
                      {activityIcon(act.target)} {act.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Stage Practice Questions */}
              {activeStage.practiceQuestions?.length > 0 && (
                <div className="space-y-3 pt-3 border-t hairline">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-primary-300">
                    Stage Mastery Check
                  </p>
                  {activeStage.practiceQuestions.map((q, qi) => (
                    <div key={q.id} className="surface-sub p-4 space-y-2.5">
                      <p className="text-sm font-bold">{qi + 1}. {q.prompt}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(q.options ?? []).map((opt, oi) => {
                          const picked = answers[q.id] === opt;
                          const isChecked = checkedStageId === activeStage.id;
                          const isRight = isChecked && opt === q.answer;
                          const isWrong = isChecked && picked && opt !== q.answer;
                          return (
                            <button
                              key={oi}
                              type="button"
                              onClick={() => setAnswers(a => ({ ...a, [q.id]: opt }))}
                              className={`text-left rounded-xl border p-2.5 text-xs transition-colors ${
                                isRight
                                  ? 'border-success-400 bg-success-500/20 text-success-300 font-semibold'
                                  : isWrong
                                    ? 'border-error-400 bg-error-500/20 text-error-300'
                                    : picked
                                      ? 'border-primary-300 bg-primary-500/20 text-ink-text font-semibold'
                                      : 'hairline hover:border-primary-300/40'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {checkedStageId === activeStage.id && (
                        <p className="text-xs text-ink-muted">{q.explanation}</p>
                      )}
                    </div>
                  ))}
                  {adaptError && (
                    <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 space-y-2">
                      <p className="text-xs text-error-300 flex items-start gap-2">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                        <span>{adaptError}</span>
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn-secondary text-xs !py-1.5" onClick={() => checkStageQuizAndAdapt(false)} disabled={adapting}>
                          <RefreshCw size={12} /> Retry Adaptive Check
                        </button>
                        <button type="button" className="btn-ghost text-xs !py-1.5" onClick={() => checkStageQuizAndAdapt(true)} disabled={adapting}>
                          Save score locally without AI
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      onClick={() => checkStageQuizAndAdapt(false)}
                      disabled={adapting}
                    >
                      {adapting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                      Check &amp; Adapt Next Stage
                    </button>
                    {selectedIdx < artifact.stages.length - 1 && (
                      <button
                        type="button"
                        className="btn-ghost text-xs"
                        onClick={() => { setSelectedIdx(i => i + 1); setCheckedStageId(null); setAdaptError(null); }}
                      >
                        Next Stage <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Recommended Next Topic Banner */}
              {artifact.recommendedNextTopic && (
                <div className="rounded-xl border border-success-500/30 bg-success-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-wide text-success-300">Recommended Next Topic</p>
                    <p className="text-sm font-bold text-ink-text">{artifact.recommendedNextTopic}</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={() => {
                      onTopicChange?.(artifact.recommendedNextTopic!);
                      generate(artifact.recommendedNextTopic!);
                    }}
                    disabled={busy}
                  >
                    Start Next Learning Path <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
