import { useCallback, useEffect, useState } from 'react';
import {
  FlaskConical, Wand2, Loader2, AlertTriangle, ArrowRight, Target, Trophy,
  Sparkles, RotateCcw, CheckCircle2, XCircle, BookOpenCheck, Repeat,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, Progress } from '@/components/ui';
import LabStage, { type LabAction } from '@/components/LabStage';
import QuestionPanel from '@/components/QuestionPanel';
import { subjectOptions } from '@/lib/content';
import { type LabScene, type LabQuestion, type SceneKind } from '@/lib/lab-engine';
import { saveGeneratedExperiment, loadGeneratedExperiments } from '@/lib/supabase';
import { buildProfilePayload, postAiJson } from '@/lib/ai-client';
import { buildAvailableSubjects, languageOptions } from '@/lib/i18n';

type Phase = 'intro' | 'playing' | 'done';

interface LabApiResponse extends LabScene {
  needsClarification?: boolean;
  clarificationQuestion?: string;
}

const VALID_KINDS: SceneKind[] = ['motion', 'circuit', 'cell', 'molecules', 'geometry', 'cycle', 'market', 'sorting'];

export default function Laboratory() {
  const { profile, logActivity, toast, tr, go, activities } = useApp();
  const [topic, setTopic] = useState('');
  const [subjectChoice, setSubjectChoice] = useState('auto');
  const [lang, setLang] = useState(profile?.language ?? 'en');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [clarify, setClarify] = useState<string | null>(null);
  const [scene, setScene] = useState<LabScene | null>(null);
  const [vars, setVars] = useState<Record<string, number>>({});
  const [phase, setPhase] = useState<Phase>('intro');
  const [activeQuestion, setActiveQuestion] = useState<LabQuestion | null>(null);
  const [firedQuestions, setFiredQuestions] = useState<string[]>([]);
  const [answered, setAnswered] = useState<Record<string, boolean>>({});
  const [mistakes, setMistakes] = useState<LabQuestion[]>([]);
  const [xp, setXp] = useState(0);
  const [muted, setMuted] = useState(false);
  const [savedExps, setSavedExps] = useState<{ id: string; topic: string; subject: string; created_at: string }[]>([]);

  useEffect(() => { loadGeneratedExperiments().then(setSavedExps).catch(() => undefined); }, []);
  useEffect(() => { if (profile?.language) setLang(profile.language); }, [profile?.language]);

  const totalQuestions = scene?.questions.length ?? 0;
  const solvedCount = Object.values(answered).filter(Boolean).length;
  const allSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);

  const generate = async (overrideTopic?: string) => {
    const clean = (overrideTopic ?? topic).trim();
    if (clean.length < 2) {
      setClarify('Enter a topic first — for example, "ionic bonding", "fractions & scaling", "World War I timeline", or "series circuits".');
      setGenError(null);
      return;
    }

    setClarify(null);
    setGenerating(true);
    setGenError(null);

    try {
      const data = await postAiJson<LabApiResponse>('/api/ai/lab', {
        topic: clean,
        subject: subjectChoice === 'auto' ? undefined : subjectChoice,
        language: lang,
        profile: buildProfilePayload(profile),
      });

      if (data.needsClarification) {
        setClarify(data.clarificationQuestion || 'Please be slightly more specific so I can build the interactive experiment around your exact topic.');
        return;
      }

      const safeKind: SceneKind = VALID_KINDS.includes(data.kind) ? data.kind : 'cycle';
      const normalizedScene: LabScene = {
        ...data,
        kind: safeKind,
        variables: Array.isArray(data.variables) ? data.variables : [],
        objects: Array.isArray(data.objects) ? data.objects : [],
        questions: Array.isArray(data.questions) ? data.questions : [],
        concepts: Array.isArray(data.concepts) ? data.concepts : [],
        objectives: Array.isArray(data.objectives) ? data.objectives : [],
        limitations: data.limitations ?? null,
      };

      setScene(normalizedScene);
      setVars(Object.fromEntries(normalizedScene.variables.map(v => [v.name, v.initial])));
      setPhase('playing');
      setFiredQuestions([]);
      setAnswered({});
      setMistakes([]);
      setXp(0);
      setActiveQuestion(null);
      logActivity({ kind: 'experiment', title: `Started lab: ${normalizedScene.topic}`, subject: normalizedScene.subject });
      const saved = await saveGeneratedExperiment(normalizedScene.topic, normalizedScene.subject, 'Auto', profile?.grade ?? '', profile?.curriculum ?? '', normalizedScene);
      if (saved) setSavedExps(prev => [saved as never, ...prev].slice(0, 8));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Building the lab failed. Try rephrasing your topic.';
      setGenError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      setGenerating(false);
    }
  };

  const fireQuestionFor = useCallback((action: LabAction) => {
    if (!scene) return;
    const objectId = action.type === 'drop' || action.type === 'drag' || action.type === 'rotate'
      ? action.objectId
      : null;
    const specific = action.type === 'drop'
      ? `drop:${action.objectId.replace(/\d+$/, '')}`
      : action.type === 'drag'
        ? `drag:${objectId}`
        : action.type === 'rotate'
          ? `rotate:${objectId}`
          : action.type === 'slider'
            ? `slider:${action.name}`
            : `swap:${objectId}`;
    const wildcard = specific.replace(/:[^:]+$/, ':*');
    let candidates = scene.questions.filter(q =>
      !firedQuestions.includes(q.id) && !answered[q.id] && (q.trigger === specific || q.trigger === wildcard));
    if (candidates.length === 0) {
      candidates = scene.questions.filter(q => !firedQuestions.includes(q.id) && !answered[q.id]).slice(0, 1);
    }
    if (candidates.length > 0) {
      setActiveQuestion(candidates[0]);
      setFiredQuestions(f => [...f, candidates[0].id]);
    }
  }, [scene, firedQuestions, answered]);

  const onStageAction = useCallback((a: LabAction) => {
    fireQuestionFor(a);
  }, [fireQuestionFor]);

  const onAnswered = (correct: boolean) => {
    if (!activeQuestion) return;
    if (correct) {
      setAnswered(prev => ({ ...prev, [activeQuestion.id]: true }));
      setXp(x => x + 10);
      toast({ text: `+10 XP — ${(activeQuestion.concept ?? '').replace(/-/g, ' ')} strengthened`, tone: 'success' });
    } else {
      setMistakes(prev => prev.some(m => m.id === activeQuestion.id) ? prev : [...prev, activeQuestion]);
    }
  };

  const finish = () => {
    if (!scene) return;
    const score = totalQuestions ? Math.round((solvedCount / totalQuestions) * 100) : 100;
    logActivity({ kind: 'experiment', title: `Completed lab: ${scene.topic}`, subject: scene.subject, score });
    logActivity({ kind: 'achievement', title: `Lab explorer: ${scene.topic}`, subject: scene.subject });
    toast({ text: xp >= 30 ? 'Great session — experiment logged with strong results!' : 'Session logged. Revisit the tricky parts soon!', tone: 'success' });
    setPhase('done');
  };

  const replayLab = () => {
    if (!scene) return;
    setVars(Object.fromEntries(scene.variables.map(v => [v.name, v.initial])));
    setFiredQuestions([]);
    setAnswered({});
    setMistakes([]);
    setXp(0);
    setActiveQuestion(null);
    setPhase('playing');
  };

  const resetAll = () => {
    setScene(null); setTopic(''); setPhase('intro'); setActiveQuestion(null);
    setFiredQuestions([]); setAnswered({}); setMistakes([]); setXp(0);
  };

  if (phase === 'intro' || !scene) {
    const weak = activities.filter(a => a.kind === 'experiment' && (a.score ?? 100) < 60).slice(0, 3);
    return (
      <div className="space-y-6">
        <PageHeader title={tr('nav.lab', 'Virtual Laboratory')} icon={<FlaskConical size={22} />} />

        <div className="max-w-3xl mx-auto text-center pt-6 pb-2 animate-fadeUp">
          <div className="mx-auto w-16 h-16 rounded-3xl bg-primary-500/20 border border-primary-300/30 grid place-items-center text-primary-300 mb-5 animate-float">
            <FlaskConical size={30} />
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold">What would you like to investigate today?</h1>
          <p className="mt-3 text-ink-muted">Type any topic across any subject — the lab builds an interactive challenge around <span className="text-primary-300 font-semibold">exactly that topic</span> in your chosen language.</p>
        </div>

        <div className="max-w-3xl mx-auto card p-6 md:p-8 animate-fadeUp">
          <input
            className="input !py-4 !text-base"
            placeholder='e.g. "Chemical bonding" · "Fractions & area scaling" · "Sorting algorithms" · "World War I timeline"'
            value={topic}
            onChange={e => { setTopic(e.target.value); setGenError(null); setClarify(null); }}
            onKeyDown={e => e.key === 'Enter' && !generating && generate()}
            disabled={generating}
          />
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">{tr('common.subject', 'Subject')} (optional)</label>
              <select className="select !py-2 text-xs" value={subjectChoice} onChange={e => setSubjectChoice(e.target.value)} disabled={generating}>
                <option value="auto">{tr('common.autoDetect', 'Auto-detect subject')}</option>
                {allSubjects.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{tr('common.language', 'Language')}</label>
              <select className="select !py-2 text-xs" value={lang} onChange={e => setLang(e.target.value)} disabled={generating}>
                {languageOptions.map(l => <option key={l.code} value={l.code}>{l.nativeLabel}</option>)}
              </select>
            </div>
          </div>
          {genError && <p className="mt-3 text-sm text-error-300 flex items-center gap-2"><AlertTriangle size={15} /> {genError}</p>}
          {clarify && (
            <div className="mt-3 rounded-xl bg-warning-500/10 border border-warning-500/30 p-3">
              <p className="text-xs text-warning-300 flex gap-2"><AlertTriangle size={15} className="shrink-0 mt-0.5" />{clarify}</p>
            </div>
          )}

          <button className="btn-primary w-full mt-5 px-6" onClick={() => generate()} disabled={generating}>
            {generating ? <><Loader2 size={17} className="animate-spin" /> Building your lab…</> : <><Wand2 size={17} /> Build My Interactive Lab</>}
          </button>
          <p className="mt-3 text-xs text-ink-muted">
            Difficulty adapts to your {profile?.grade ?? 'grade'} ({profile?.curriculum ?? 'curriculum'}) in {languageOptions.find(l => l.code === lang)?.name ?? lang}.
          </p>

          <div className="mt-6 flex flex-wrap gap-2 justify-center">
            {['Series circuits', 'Chemical bonding', 'Sorting algorithms', 'Rotations in geometry', 'Supply and demand', 'The water cycle'].map(s => (
              <button key={s} className="chip bg-ink-bg2 border border-white/10 text-ink-muted hover:border-primary-300/40 hover:text-ink-body transition-colors"
                onClick={() => { setTopic(s); setGenError(null); setClarify(null); }}>
                {s}
              </button>
            ))}
          </div>
        </div>

        {savedExps.length > 0 && (
          <div className="max-w-3xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted mb-3">Rebuild a recent lab</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {savedExps.slice(0, 6).map(e => (
                <button key={e.id} className="card card-hover p-4 text-left" onClick={() => { setTopic(e.topic); setClarify(null); setGenError(null); generate(e.topic); }}>
                  <p className="text-sm font-semibold">{e.topic}</p>
                  <p className="text-xs text-ink-muted mt-0.5">{e.subject} · {new Date(e.created_at).toLocaleDateString()}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {weak.length > 0 && (
          <div className="max-w-3xl mx-auto card p-5 border-warning-500/30">
            <p className="text-sm font-bold text-warning-300 flex items-center gap-2"><Repeat size={15} /> Recommended revision</p>
            <p className="text-xs text-ink-muted mt-1">You found these labs hard — a second run would help:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {weak.map(a => (
                <button key={a.id} className="chip bg-warning-500/10 text-warning-300 border border-warning-500/30" onClick={() => { const tClean = a.title.replace(/^Started lab: /, ''); setTopic(tClean); setClarify(null); }}>
                  {a.title.replace(/^Started lab: /, '')}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (phase === 'done') {
    const score = totalQuestions ? Math.round((solvedCount / totalQuestions) * 100) : 100;
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <PageHeader title="Lab complete" subtitle={`${scene.topic} · ${scene.subject} · ${scene.level}`} icon={<Trophy size={22} />} />
        <div className="card p-8 text-center animate-fadeUp">
          <div className="mx-auto w-16 h-16 rounded-3xl bg-success-500/15 border border-success-500/30 grid place-items-center text-success-300 mb-4">
            <Trophy size={28} />
          </div>
          <h2 className="text-2xl font-extrabold">{score >= 80 ? 'Outstanding exploration!' : score >= 50 ? 'Solid investigation!' : 'A good start — revision will cement it'}</h2>
          <p className="mt-2 text-sm text-ink-muted">{solvedCount} of {totalQuestions} challenges solved · {xp} XP earned</p>
          <div className="mt-5 max-w-sm mx-auto"><Progress value={score} tone={score >= 80 ? 'success' : score >= 50 ? 'violet' : 'warning'} /></div>

          <div className="mt-6 text-left space-y-2">
            <p className="text-sm font-bold flex items-center gap-2"><BookOpenCheck size={16} className="text-primary-300" /> Concepts you practised</p>
            {scene.concepts.map(c => (
              <p key={c} className="text-xs text-ink-muted flex items-center gap-2">
                {answered && solvedCount > 0 ? <CheckCircle2 size={13} className="text-success-400" /> : <XCircle size={13} className="text-ink-muted" />}
                {(c ?? '').replace(/-/g, ' ')}
              </p>
            ))}
            {mistakes.length > 0 && (
              <>
                <p className="text-sm font-bold text-warning-300 pt-2 flex items-center gap-2"><AlertTriangle size={15} /> Worth revising (you found these hard)</p>
                {mistakes.map(m => (
                  <button key={m.id} className="text-xs text-warning-300 hover:underline block" onClick={() => { go('tutor'); }}>
                    {(m.concept ?? '').replace(/-/g, ' ')} — ask the AI Tutor about it
                  </button>
                ))}
              </>
            )}
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <button className="btn-primary" onClick={replayLab}><Repeat size={15} /> Replay this lab</button>
            <button className="btn-secondary" onClick={resetAll}><ArrowRight size={15} /> New topic</button>
          </div>
        </div>
      </div>
    );
  }

  const heat = scene.variables.length
    ? Math.min(1, (vars[scene.variables[0].name] ?? 0) / Math.max(1, scene.variables[0].max))
    : 0.5;

  return (
    <div className="space-y-6">
      <PageHeader title={scene.title} subtitle={`${scene.topic} · ${scene.subject} · ${scene.level}`} icon={<FlaskConical size={22} />} />

      <div className="card p-5 flex flex-wrap items-center gap-4 justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold flex items-center gap-2"><Target size={15} className="text-primary-300" /> Mission</p>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">{scene.mission}</p>
        </div>
        <div className="w-40 shrink-0">
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted mb-1">Challenges solved</p>
          <Progress value={totalQuestions ? (solvedCount / totalQuestions) * 100 : 0} />
          <p className="text-[10px] text-ink-muted mt-1">{solvedCount}/{totalQuestions} · {xp} XP</p>
        </div>
      </div>

      {scene.limitations && (
        <div className="card p-4 border-warning-500/30">
          <p className="text-xs text-warning-300 flex gap-2"><AlertTriangle size={14} className="shrink-0 mt-0.5" /> Model note: {scene.limitations}</p>
        </div>
      )}

      <LabStage
        scene={scene}
        vars={vars}
        heat={heat}
        onAction={onStageAction}
        onVarChange={(name, v) => setVars(old => ({ ...old, [name]: v }))}
        muted={muted}
        onToggleMute={() => setMuted(m => !m)}
      />

      <div className="card p-5">
        <h3 className="font-bold text-sm flex items-center gap-2 mb-2"><Sparkles size={15} className="text-primary-300" /> What you have discovered so far</h3>
        <p className="text-sm text-ink-muted">
          {solvedCount === 0
            ? 'Interact with the scene — drag, rotate, or change a control. When you do something important, a thinking challenge appears right here about that exact action.'
            : `You solved ${solvedCount} challenge${solvedCount > 1 ? 's' : ''} in ${scene.topic}. Keep exploring — each new action can unlock another challenge.`}
        </p>
      </div>

      <div className="flex gap-2">
        <button className="btn-secondary text-xs" onClick={finish}><Trophy size={14} /> Finish &amp; see my results</button>
        <button className="btn-ghost text-xs" onClick={resetAll}><RotateCcw size={14} /> Change topic</button>
      </div>

      {activeQuestion && (
        <QuestionPanel
          question={activeQuestion}
          language={lang}
          onClose={() => setActiveQuestion(null)}
          onAnswered={correct => onAnswered(correct)}
        />
      )}
    </div>
  );
}
