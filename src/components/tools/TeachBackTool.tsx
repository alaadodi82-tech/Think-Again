import { useEffect, useRef, useState } from 'react';
import {
  Mic, MicOff, Sparkles, Loader2, CheckCircle2, AlertTriangle, HelpCircle,
  RotateCcw, TrendingUp, CalendarClock, Send, BookOpen, RefreshCw,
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
  type AnySavedArtifact,
  type SavedTeachBackArtifact,
  type TeachBackAttempt,
} from '@/lib/study-store';

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechCtor(): SpeechCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function speechLocale(lang: string): string {
  const c = lang.toLowerCase();
  if (c.startsWith('ar')) return 'ar-SA';
  if (c.startsWith('fr')) return 'fr-FR';
  if (c.startsWith('es')) return 'es-ES';
  if (c.startsWith('de')) return 'de-DE';
  return 'en-US';
}

interface TeachBackToolProps {
  topic: string;
  subject: string;
  language: string;
  sourceText: string;
  sourceTitle: string;
  savedMaterials: AnySavedArtifact[];
  initialArtifact?: SavedTeachBackArtifact | null;
  onTopicPicked?: (topic: string, subject: string, sourceText: string) => void;
  onSaved?: (artifact: SavedTeachBackArtifact) => void;
}

export function TeachBackTool({
  topic,
  subject,
  language,
  sourceText,
  sourceTitle,
  savedMaterials,
  initialArtifact,
  onTopicPicked,
  onSaved,
}: TeachBackToolProps) {
  const { profile, toast, logActivity } = useApp();

  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [introBusy, setIntroBusy] = useState(false);
  const [intro, setIntro] = useState<{
    detectedSubject: string;
    briefIntro: string;
    keyConceptsToCover: string[];
    promptQuestion: string;
  } | null>(null);

  const [explanation, setExplanation] = useState('');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const voiceSupported = typeof window !== 'undefined' && getSpeechCtor() !== null;

  const [evalBusy, setEvalBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<'intro' | 'evaluate' | null>(null);
  const [artifact, setArtifact] = useState<SavedTeachBackArtifact | null>(initialArtifact ?? null);

  const [followUpAnswer, setFollowUpAnswer] = useState('');
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [followUpResult, setFollowUpResult] = useState<{
    correct: boolean;
    feedback: string;
    deeperInsight: string;
  } | null>(null);

  const introBusyRef = useRef(false);
  const evalBusyRef = useRef(false);
  const followUpBusyRef = useRef(false);

  useEffect(() => {
    if (initialArtifact) {
      setArtifact(initialArtifact);
      setFollowUpResult(null);
      setFollowUpAnswer('');
    }
  }, [initialArtifact]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const selectableMaterials = savedMaterials.filter(
    m => m.kind === 'summary' || m.kind === 'flashcards' || m.kind === 'infographic',
  );

  const selectSavedMaterial = (id: string) => {
    const found = selectableMaterials.find(m => m.id === id);
    if (!found) return;
    let text = '';
    if (found.kind === 'summary') text = `${found.title}\n${found.fullMarkdown}`;
    else if (found.kind === 'flashcards') text = found.cards.map(c => `${c.front}: ${c.back}`).join('\n');
    else if (found.kind === 'infographic') text = found.nodes.map(n => `${n.title}: ${n.detail}`).join('\n');
    onTopicPicked?.(found.topic, found.subject, text);
    setIntro(null);
    toast({ text: `Loaded "${found.topic}" for Teach-Back`, tone: 'info' });
  };

  const prepareIntro = async () => {
    if (introBusyRef.current) return;
    const clean = topic.trim();
    if (!clean && !sourceText.trim()) {
      setError('Enter a topic or select study material first.');
      setLastFailedAction(null);
      return;
    }
    introBusyRef.current = true;
    setIntroBusy(true);
    setError(null);
    setLastFailedAction(null);
    try {
      const data = await postAiJson<{
        detectedSubject: string;
        briefIntro: string;
        keyConceptsToCover: string[];
        promptQuestion: string;
      }>('/api/tools/teachback/intro', {
        topic: clean || sourceTitle,
        subject: subject === 'auto' ? undefined : subject,
        difficulty,
        sourceText: sourceText.trim() || undefined,
        sourceTitle: sourceTitle.trim() || undefined,
        language,
        profile: buildProfilePayload(profile),
      });
      setIntro(data);
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not prepare Teach-Back prompt.');
      setError(msg);
      setLastFailedAction('intro');
      toast({ text: msg, tone: 'error' });
    } finally {
      introBusyRef.current = false;
      setIntroBusy(false);
    }
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      toast({ text: 'Voice recognition is not supported in this browser — type your explanation below.', tone: 'info' });
      return;
    }
    const rec = new Ctor();
    rec.lang = speechLocale(language);
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = ev => {
      const chunks: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        const alt = ev.results[i][0];
        if (alt?.transcript) chunks.push(alt.transcript);
      }
      if (chunks.length > 0) {
        const spoken = chunks.join(' ').trim();
        setExplanation(prev => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const evaluate = async () => {
    if (evalBusyRef.current) return;
    const cleanTopic = topic.trim() || sourceTitle.trim();
    if (!cleanTopic) {
      setError('Enter a topic first so the AI knows what concept you are teaching.');
      setLastFailedAction(null);
      return;
    }
    if (explanation.trim().length < 20) {
      setError('Explain the concept in at least 2-3 sentences so the AI can evaluate your understanding.');
      setLastFailedAction(null);
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
    }

    evalBusyRef.current = true;
    setEvalBusy(true);
    setError(null);
    setLastFailedAction(null);

    try {
      const prevAttempts = artifact && artifact.topic.toLowerCase() === cleanTopic.toLowerCase()
        ? artifact.attempts
        : [];

      const data = await postAiJson<{
        detectedSubject: string;
        scores: TeachBackAttempt['scores'];
        understoodCorrectly: string[];
        needsImprovement: string[];
        missingConcepts: string[];
        misconceptions: { claim: string; correction: string; explanation: string }[];
        correctedExplanation: string;
        followUpQuestion: { question: string; difficulty: string; hint: string };
      }>('/api/tools/teachback/evaluate', {
        topic: cleanTopic,
        subject: subject === 'auto' ? undefined : subject,
        difficulty,
        studentExplanation: explanation.trim(),
        sourceText: sourceText.trim() || undefined,
        previousAttempts: prevAttempts.map(a => ({
          accuracy: a.scores.accuracy,
          missingConcepts: a.missingConcepts,
        })),
        language,
        profile: buildProfilePayload(profile),
      });

      const attempt: TeachBackAttempt = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        explanation: explanation.trim(),
        difficulty,
        scores: data.scores,
        understoodCorrectly: data.understoodCorrectly ?? [],
        needsImprovement: data.needsImprovement ?? [],
        missingConcepts: data.missingConcepts ?? [],
        misconceptions: data.misconceptions ?? [],
        correctedExplanation: data.correctedExplanation ?? '',
        followUpQuestion: data.followUpQuestion,
      };

      const nextArtifact: SavedTeachBackArtifact =
        artifact && artifact.topic.toLowerCase() === cleanTopic.toLowerCase()
          ? { ...artifact, attempts: [...artifact.attempts, attempt] }
          : {
              id: crypto.randomUUID(),
              kind: 'teachback',
              topic: cleanTopic,
              subject: data.detectedSubject || (subject === 'auto' ? 'General Studies' : subject),
              language,
              attempts: [attempt],
              created_at: new Date().toISOString(),
            };

      await saveStudyArtifact(nextArtifact, { grade: profile?.grade, curriculum: profile?.curriculum });
      setArtifact(nextArtifact);
      setFollowUpResult(null);
      setFollowUpAnswer('');
      setFollowUpError(null);
      onSaved?.(nextArtifact);
      logActivity({
        kind: 'teachback',
        title: `Teach-Back: ${cleanTopic}`,
        subject: nextArtifact.subject,
        score: attempt.scores.accuracy,
      });
      toast({ text: `Evaluation complete — Accuracy ${attempt.scores.accuracy}%`, tone: 'success' });
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not evaluate explanation. Your explanation has been preserved.');
      setError(msg);
      setLastFailedAction('evaluate');
      toast({ text: msg, tone: 'error' });
    } finally {
      evalBusyRef.current = false;
      setEvalBusy(false);
    }
  };

  const submitFollowUp = async () => {
    if (followUpBusyRef.current || !artifact || artifact.attempts.length === 0 || !followUpAnswer.trim()) return;
    const latest = artifact.attempts[artifact.attempts.length - 1];
    followUpBusyRef.current = true;
    setFollowUpBusy(true);
    setFollowUpError(null);
    try {
      const res = await postAiJson<{ correct: boolean; feedback: string; deeperInsight: string }>(
        '/api/tools/teachback/followup',
        {
          topic: artifact.topic,
          subject: artifact.subject,
          followUpQuestion: latest.followUpQuestion.question,
          studentAnswer: followUpAnswer.trim(),
          language,
          profile: buildProfilePayload(profile),
        },
      );
      setFollowUpResult(res);
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not evaluate follow-up. Your answer has been kept — please try again.');
      setFollowUpError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      followUpBusyRef.current = false;
      setFollowUpBusy(false);
    }
  };

  const scheduleFromTeachBack = async () => {
    if (!artifact || artifact.attempts.length === 0) return;
    const latest = artifact.attempts[artifact.attempts.length - 1];
    const avg = Math.round(
      (latest.scores.accuracy + latest.scores.clarity + latest.scores.terminology + latest.scores.completeness) / 4,
    );
    const list = await loadRevisionSchedule();
    const item = createInitialScheduleItem({
      topic: artifact.topic,
      subject: artifact.subject,
      initialScore: avg,
      sourceKind: 'teachback',
      sourceMaterialId: artifact.id,
    });
    await persistRevisionSchedule([item, ...list]);
    toast({ text: `Scheduled "${artifact.topic}" for revision on ${item.nextReviewAt}`, tone: 'success' });
  };

  const latestAttempt = artifact?.attempts[artifact.attempts.length - 1] ?? null;
  const previousAttempt =
    artifact && artifact.attempts.length >= 2 ? artifact.attempts[artifact.attempts.length - 2] : null;

  return (
    <div className="space-y-5">
      <div className="card p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2">
              <Mic size={19} className="text-primary-300" /> Teach-Back Mastery Coach
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Explain a concept in your own words (text or voice). AI evaluates accuracy, clarity, terminology, and misconceptions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectableMaterials.length > 0 && (
              <select
                className="select !w-auto !py-1.5 text-xs"
                defaultValue=""
                onChange={e => {
                  if (e.target.value) selectSavedMaterial(e.target.value);
                }}
              >
                <option value="">Load saved material…</option>
                {selectableMaterials.map(m => (
                  <option key={m.id} value={m.id}>
                    [{m.kind}] {m.topic}
                  </option>
                ))}
              </select>
            )}

            <div className="flex gap-1">
              {(['Easy', 'Medium', 'Hard'] as const).map(d => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`btn text-xs !px-2.5 !py-1.5 ${difficulty === d ? 'bg-primary-500 text-white' : 'btn-ghost'}`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-xs" onClick={prepareIntro} disabled={introBusy}>
            {introBusy ? <Loader2 size={14} className="animate-spin" /> : <BookOpen size={14} />}
            Prepare Brief Intro &amp; Key Hints
          </button>
        </div>

        {intro && (
          <div className="surface-sub p-4 space-y-2.5 animate-fadeUp" dir={isRtlLanguage(language) ? 'rtl' : 'ltr'}>
            <p className="text-xs font-bold text-primary-300">{intro.detectedSubject} · Setup Brief</p>
            <p className="text-sm text-ink-body leading-relaxed">{intro.briefIntro}</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {intro.keyConceptsToCover.map(k => (
                <span key={k} className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30 text-[11px]">
                  {k}
                </span>
              ))}
            </div>
            <p className="text-xs font-semibold text-ink-text pt-1">{intro.promptQuestion}</p>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="label !mb-0">Your own-words explanation</label>
            <button
              type="button"
              onClick={toggleVoice}
              className={`btn text-xs !px-3 !py-1 ${
                listening ? 'bg-error-500 text-white animate-pulse' : 'btn-ghost'
              }`}
              title={voiceSupported ? 'Toggle microphone dictation' : 'Browser speech input unavailable'}
            >
              {listening ? <><MicOff size={13} /> Stop Listening</> : <><Mic size={13} /> Voice Input</>}
            </button>
          </div>
          <textarea
            dir={isRtlLanguage(language) ? 'rtl' : 'ltr'}
            className="input min-h-[140px]"
            placeholder="Teach this concept as if explaining it clearly to a classmate…"
            value={explanation}
            onChange={e => setExplanation(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={evaluate} disabled={evalBusy}>
            {evalBusy ? <><Loader2 size={16} className="animate-spin" /> Evaluating Explanation…</> : <><Sparkles size={16} /> Submit for AI Evaluation</>}
          </button>
          {latestAttempt && (
            <button
              type="button"
              className="btn-ghost text-xs"
              onClick={() => {
                setExplanation('');
                setFollowUpResult(null);
                setFollowUpAnswer('');
              }}
            >
              <RotateCcw size={13} /> Try Repeat Attempt
            </button>
          )}
        </div>
        {error && (
          <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-error-300 flex items-center gap-2"><AlertTriangle size={14} className="shrink-0" /> {error}</p>
            {lastFailedAction && (
              <button
                type="button"
                className="btn-secondary text-xs !py-1.5"
                onClick={lastFailedAction === 'intro' ? prepareIntro : evaluate}
                disabled={introBusy || evalBusy}
              >
                <RefreshCw size={12} /> Retry
              </button>
            )}
          </div>
        )}
      </div>

      {/* Latest Evaluation + Progress Comparison */}
      {artifact && latestAttempt && (
        <div className="space-y-4 animate-fadeUp" dir={isRtlLanguage(artifact.language) ? 'rtl' : 'ltr'}>
          {/* 4 Metric Scores */}
          <div className="card p-5 md:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-base">
                  Evaluation: {artifact.topic} <span className="text-xs text-primary-300">· Attempt #{artifact.attempts.length}</span>
                </h3>
                <p className="text-xs text-ink-muted">{artifact.subject}</p>
              </div>
              <button type="button" className="btn-ghost text-xs !px-3 !py-1.5" onClick={scheduleFromTeachBack}>
                <CalendarClock size={13} /> Add to Revision Schedule
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {([
                ['Accuracy', latestAttempt.scores.accuracy, previousAttempt?.scores.accuracy],
                ['Clarity', latestAttempt.scores.clarity, previousAttempt?.scores.clarity],
                ['Terminology', latestAttempt.scores.terminology, previousAttempt?.scores.terminology],
                ['Completeness', latestAttempt.scores.completeness, previousAttempt?.scores.completeness],
              ] as const).map(([label, val, prev]) => {
                const delta = typeof prev === 'number' ? val - prev : null;
                return (
                  <div key={label} className="surface-sub p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{label}</span>
                      <span>
                        {val}%
                        {delta !== null && delta !== 0 && (
                          <span className={`ml-1.5 text-[11px] ${delta > 0 ? 'text-success-400' : 'text-warning-400'}`}>
                            ({delta > 0 ? `+${delta}` : delta}%)
                          </span>
                        )}
                      </span>
                    </div>
                    <Progress value={val} tone={val >= 75 ? 'success' : val >= 55 ? 'violet' : 'warning'} />
                  </div>
                );
              })}
            </div>

            {artifact.attempts.length > 1 && (
              <div className="rounded-xl border border-primary-300/30 bg-primary-500/10 p-3.5">
                <p className="text-xs font-bold text-primary-300 flex items-center gap-1.5 mb-2">
                  <TrendingUp size={14} /> Progress Across Attempts
                </p>
                <div className="flex flex-wrap gap-2">
                  {artifact.attempts.map((att, idx) => (
                    <span key={att.id} className="chip surface-sub text-[11px]">
                      Attempt {idx + 1}: Accuracy {att.scores.accuracy}% · Completeness {att.scores.completeness}%
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Understood Correctly & Needs Improvement */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="surface-sub p-4 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wide text-success-300 flex items-center gap-1.5">
                  <CheckCircle2 size={14} /> Understood Correctly
                </p>
                {latestAttempt.understoodCorrectly.length === 0 ? (
                  <p className="text-xs text-ink-muted">Keep going — refine your core definition in your next try.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs text-ink-body">
                    {latestAttempt.understoodCorrectly.map((u, i) => <li key={i}>• {u}</li>)}
                  </ul>
                )}
              </div>

              <div className="surface-sub p-4 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wide text-warning-300 flex items-center gap-1.5">
                  <HelpCircle size={14} /> Needs Improvement &amp; Missing Concepts
                </p>
                <ul className="space-y-1.5 text-xs text-ink-body">
                  {latestAttempt.needsImprovement.map((n, i) => <li key={`imp-${i}`}>• {n}</li>)}
                  {latestAttempt.missingConcepts.map((m, i) => (
                    <li key={`mis-${i}`} className="text-warning-300">• Missing: {m}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Misconceptions with Constructive Why */}
            {latestAttempt.misconceptions.length > 0 && (
              <div className="rounded-xl border border-error-500/35 bg-error-500/10 p-4 space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-wide text-error-300 flex items-center gap-1.5">
                  <AlertTriangle size={14} /> Misconceptions &amp; Why
                </p>
                <div className="space-y-2.5">
                  {latestAttempt.misconceptions.map((mc, i) => (
                    <div key={i} className="surface-sub p-3 text-xs space-y-1">
                      <p className="text-error-300 font-semibold">Statement: “{mc.claim}”</p>
                      <p className="text-success-300 font-semibold">Correction: {mc.correction}</p>
                      <p className="text-ink-body">Why: {mc.explanation}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Model Corrected Explanation */}
            <div className="surface-sub p-4 space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wide text-primary-300">
                Complete Reference Explanation
              </p>
              <div className="text-sm leading-relaxed">
                <TutorMarkdown content={latestAttempt.correctedExplanation} />
              </div>
            </div>

            {/* Interactive Follow-Up Question */}
            {latestAttempt.followUpQuestion?.question && (
              <div className="rounded-xl border border-primary-300/35 bg-primary-500/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-primary-300">
                    Follow-Up Challenge ({latestAttempt.followUpQuestion.difficulty})
                  </p>
                  {latestAttempt.followUpQuestion.hint && (
                    <span className="text-[11px] text-ink-muted">Hint: {latestAttempt.followUpQuestion.hint}</span>
                  )}
                </div>
                <p className="text-sm font-semibold text-ink-text">{latestAttempt.followUpQuestion.question}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    className="input !py-2 text-xs flex-1"
                    placeholder="Answer this follow-up question…"
                    value={followUpAnswer}
                    onChange={e => setFollowUpAnswer(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !followUpBusy) submitFollowUp(); }}
                  />
                  <button
                    type="button"
                    className="btn-primary text-xs !px-4"
                    onClick={submitFollowUp}
                    disabled={followUpBusy || !followUpAnswer.trim()}
                  >
                    {followUpBusy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Check Answer
                  </button>
                </div>

                {followUpError && (
                  <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-error-300 flex items-center gap-2"><AlertTriangle size={14} className="shrink-0" /> {followUpError}</p>
                    <button type="button" className="btn-secondary text-xs !py-1.5" onClick={submitFollowUp} disabled={followUpBusy}>
                      <RefreshCw size={12} /> Retry
                    </button>
                  </div>
                )}

                {followUpResult && (
                  <div className={`surface-sub p-3 text-xs space-y-1 ${followUpResult.correct ? 'border-success-500/40' : 'border-warning-500/40'}`}>
                    <p className={`font-bold ${followUpResult.correct ? 'text-success-300' : 'text-warning-300'}`}>
                      {followUpResult.correct ? 'Great reasoning!' : 'Let’s refine that:'}
                    </p>
                    <p className="text-ink-body">{followUpResult.feedback}</p>
                    <p className="text-primary-300 pt-0.5">Insight: {followUpResult.deeperInsight}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
