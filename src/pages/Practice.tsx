import { useEffect, useRef, useState } from 'react';
import {
  ClipboardList, ChevronLeft, ChevronRight, CheckCircle2, XCircle,
  Target, Lightbulb, Loader2, AlertTriangle, Sparkles, CalendarClock, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, Progress, StatCard } from '@/components/ui';
import { normaliseAnswer, subjectOptions, type QuizQuestion } from '@/lib/content';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import { buildAvailableSubjects, languageOptions, resolveLanguageLabel } from '@/lib/i18n';
import { createInitialScheduleItem } from '@/lib/spaced-repetition';
import { loadRevisionSchedule, persistRevisionSchedule } from '@/lib/study-store';

const types = ['Multiple Choice', 'True or False', 'Short Answer', 'Extended Response', 'Application', 'Exam-Style Questions'];

const SAMPLE_TOPICS = [
  'Fractions and equivalent ratios',
  'Reported speech in English',
  'أنواع الخبر في الجملة الاسمية',
  'Causes of World War I',
  'French food vocabulary',
  'Chemical bonding (ionic & covalent)',
];

interface QuizApiResponse {
  needsClarification: boolean;
  clarificationQuestion?: string;
  suggestedTopics?: string[];
  detectedSubject: string;
  topic: string;
  language: string;
  questions: QuizQuestion[];
}

interface GradeResult {
  id: string;
  correct: boolean;
  feedback: string;
}

export default function Practice() {
  const { profile, logActivity, toast, tr, studyIntent, clearStudyIntent, openTool } = useApp();
  const [subjectChoice, setSubjectChoice] = useState<string>('auto');
  const [customSubject, setCustomSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [sourceMaterial, setSourceMaterial] = useState('');
  const [quizLang, setQuizLang] = useState<string>(profile?.language ?? 'en');
  const [customLang, setCustomLang] = useState('');
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [types_, setTypes_] = useState<string[]>(types.slice(0, 4));
  const [loading, setLoading] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const loadingRef = useRef(false);
  const gradingRef = useRef(false);
  const [clarification, setClarification] = useState<{ question: string; suggestions: string[] } | null>(null);

  const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null);
  const [activeSubject, setActiveSubject] = useState<string>('');
  const [activeTopic, setActiveTopic] = useState<string>('');
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [aiGrades, setAiGrades] = useState<Record<string, GradeResult>>({});
  const [submitted, setSubmitted] = useState(false);

  const availableSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);
  const resolvedSubject = subjectChoice === 'custom' ? customSubject.trim() : subjectChoice;
  const resolvedLanguage = quizLang === 'custom' ? (customLang.trim() || profile?.language || 'en') : quizLang;

  useEffect(() => {
    const p = studyIntent?.practiceQuizParams;
    if (!p) return;
    setTopic(p.topic);
    if (p.subject) {
      const known = availableSubjects.some(s => s.toLowerCase() === p.subject!.toLowerCase());
      if (known) setSubjectChoice(p.subject);
      else {
        setSubjectChoice('custom');
        setCustomSubject(p.subject);
      }
    }
    if (p.language) setQuizLang(p.language);
    if (p.sourceText) setSourceMaterial(p.sourceText);
    clearStudyIntent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studyIntent]);

  const start = async (topicOverride?: string) => {
    if (loadingRef.current) return;
    const cleanTopic = (topicOverride ?? topic).trim();
    if (!cleanTopic) {
      setError('Enter any topic you want to practise first.');
      return;
    }
    if (types_.length === 0) {
      setError('Select at least one question type.');
      return;
    }
    if (subjectChoice === 'custom' && !customSubject.trim()) {
      setError('Enter your custom subject or switch back to Auto-detect.');
      return;
    }

    loadingRef.current = true;
    setLoading(true);
    setError(null);
    setGradeError(null);
    setClarification(null);

    try {
      const data = await postAiJson<QuizApiResponse>('/api/ai/quiz', {
        topic: cleanTopic,
        subject: resolvedSubject === 'auto' ? undefined : resolvedSubject,
        difficulty,
        questionTypes: types_,
        count,
        language: resolvedLanguage,
        sourceText: sourceMaterial.trim() || undefined,
        profile: buildProfilePayload(profile),
      });

      if (data.needsClarification) {
        setClarification({
          question: data.clarificationQuestion || 'This topic could belong to different subjects. Please clarify which one you mean.',
          suggestions: data.suggestedTopics ?? [],
        });
        return;
      }

      if (!data.questions || data.questions.length === 0) {
        throw new Error('No questions were generated. Try rephrasing your topic.');
      }

      setQuiz(data.questions);
      setActiveSubject(data.detectedSubject || resolvedSubject);
      setActiveTopic(data.topic || cleanTopic);
      setIdx(0);
      setAnswers({});
      setAiGrades({});
      setSubmitted(false);
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not generate quiz.');
      setError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  if (!quiz) {
    return (
      <div className="space-y-6">
        <PageHeader title={tr('nav.practice', 'Practice & Assess')} subtitle={tr('practice.subtitle')} icon={<ClipboardList size={22} />} />
        <div className="max-w-2xl card p-6 md:p-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="md:col-span-2">
              <label className="label">{tr('common.topic', 'Topic')} *</label>
              <input
                className="input"
                placeholder="e.g. Solving quadratic equations, Present perfect tense, أنواع الخبر, World War I, Ionic bonding…"
                value={topic}
                onChange={e => { setTopic(e.target.value); setError(null); setClarification(null); }}
                onKeyDown={e => { if (e.key === 'Enter' && !loading) start(); }}
                disabled={loading}
              />
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {SAMPLE_TOPICS.map(s => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => { setTopic(s); setError(null); setClarification(null); }}
                    className="chip bg-white/5 border border-white/10 text-ink-muted hover:border-primary-300/40 hover:text-ink-body text-[11px] transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="label">{tr('common.subject', 'Subject')} (optional)</label>
              <select className="select" value={subjectChoice} onChange={e => setSubjectChoice(e.target.value)} disabled={loading}>
                <option value="auto">{tr('common.autoDetect', 'Auto-detect subject')}</option>
                {availableSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                <option value="custom">Other / Custom subject…</option>
              </select>
              {subjectChoice === 'custom' && (
                <input
                  className="input mt-2 text-xs"
                  placeholder="Enter any subject (e.g. Psychology, Latin, Philosophy…)"
                  value={customSubject}
                  onChange={e => setCustomSubject(e.target.value)}
                />
              )}
            </div>

            <div>
              <label className="label">{tr('common.language', 'Quiz language')}</label>
              <select className="select" value={quizLang} onChange={e => setQuizLang(e.target.value)} disabled={loading}>
                {languageOptions.map(l => <option key={l.code} value={l.code}>{l.nativeLabel}</option>)}
                <option value="custom">Other language…</option>
              </select>
              {quizLang === 'custom' && (
                <input
                  className="input mt-2 text-xs"
                  placeholder="e.g. Italian, Turkish, Urdu"
                  value={customLang}
                  onChange={e => setCustomLang(e.target.value)}
                />
              )}
            </div>

            <div>
              <label className="label">Number of questions</label>
              <select className="select" value={count} onChange={e => setCount(Number(e.target.value))} disabled={loading}>
                {[3, 5, 8, 10].map(n => <option key={n} value={n}>{n} questions</option>)}
              </select>
            </div>

            <div>
              <label className="label">{tr('common.difficulty', 'Difficulty')}</label>
              <div className="grid grid-cols-3 gap-2">
                {(['Easy', 'Medium', 'Hard'] as const).map(d => (
                  <button key={d} type="button" onClick={() => setDifficulty(d)} disabled={loading} className={`btn text-xs ${difficulty === d ? 'bg-primary-500 text-white' : 'border border-white/15 text-ink-muted hover:bg-white/5'}`}>{d}</button>
                ))}
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="label">Question types</label>
              <div className="flex flex-wrap gap-2">
                {types.map(tp => {
                  const on = types_.includes(tp);
                  return (
                    <button key={tp} type="button" onClick={() => setTypes_(prev => on ? prev.filter(x => x !== tp) : [...prev, tp])}
                      className={`chip ${on ? 'bg-primary-500 text-white' : 'bg-white/5 text-ink-muted border border-white/10'}`}>{tp}</button>
                  );
                })}
              </div>
            </div>
          </div>

          {clarification && (
            <div className="mt-5 rounded-xl bg-warning-500/10 border border-warning-500/30 p-4 space-y-2.5 animate-fadeUp">
              <p className="text-sm text-warning-300 font-semibold flex items-start gap-2">
                <Sparkles size={16} className="shrink-0 mt-0.5" />
                {clarification.question}
              </p>
              {clarification.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {clarification.suggestions.map(s => (
                    <button
                      key={s}
                      type="button"
                      className="chip bg-primary-500/20 text-primary-200 border border-primary-300/40 hover:bg-primary-500 hover:text-white transition-colors"
                      onClick={() => { setTopic(s); start(s); }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-error-300 flex items-center gap-2">
                <AlertTriangle size={15} className="shrink-0" /> {error}
              </p>
              <button type="button" className="btn-secondary text-xs !py-1.5" onClick={() => start()} disabled={loading}>
                <RefreshCw size={12} /> Retry
              </button>
            </div>
          )}

          <button className="btn-primary mt-8 px-8 py-3" onClick={() => start()} disabled={loading}>
            {loading ? <><Loader2 size={16} className="animate-spin" /> Generating {difficulty} quiz…</> : 'Generate Quiz'}
          </button>
        </div>
      </div>
    );
  }

  const q = quiz[idx];
  const answeredCount = quiz.filter(x => (answers[x.id] ?? '').trim() !== '').length;

  const isQuestionCorrect = (qq: QuizQuestion): boolean => {
    if (aiGrades[qq.id]) return aiGrades[qq.id].correct;
    return normaliseAnswer(answers[qq.id] ?? '', qq);
  };

  const score = quiz.filter(isQuestionCorrect).length;

  const finish = async (allowLocalFallback = false) => {
    if (gradingRef.current) return;
    const openItems = quiz
      .filter(qq => !qq.options && qq.type !== 'True or False')
      .map(qq => ({
        id: qq.id,
        type: qq.type,
        prompt: qq.prompt,
        modelAnswer: String(qq.answer),
        userAnswer: answers[qq.id] ?? '',
      }));

    if (openItems.length > 0 && !allowLocalFallback) {
      gradingRef.current = true;
      setGrading(true);
      setGradeError(null);
      try {
        const graded = await postAiJson<{ results: GradeResult[] }>('/api/ai/quiz/grade', {
          topic: activeTopic,
          subject: activeSubject,
          language: resolvedLanguage,
          profile: buildProfilePayload(profile),
          items: openItems,
        });
        const map: Record<string, GradeResult> = {};
        for (const r of graded.results ?? []) map[r.id] = r;
        setAiGrades(map);
        const totalOk = quiz.filter(qq => (map[qq.id] ? map[qq.id].correct : normaliseAnswer(answers[qq.id] ?? '', qq))).length;
        setSubmitted(true);
        logActivity({ kind: 'quiz', title: `Completed quiz: ${activeTopic}`, subject: activeSubject, score: Math.round((totalOk / quiz.length) * 100) });
        toast({ text: `Quiz submitted: ${totalOk}/${quiz.length} correct`, tone: 'success' });
      } catch (err) {
        const msg = formatAiErrorMessage(err, 'Could not grade open-ended answers with AI right now. Your answers have been preserved.');
        setGradeError(msg);
        toast({ text: msg, tone: 'error' });
      } finally {
        gradingRef.current = false;
        setGrading(false);
      }
      return;
    }

    setGradeError(null);
    setSubmitted(true);
    logActivity({ kind: 'quiz', title: `Completed quiz: ${activeTopic}`, subject: activeSubject, score: Math.round((score / quiz.length) * 100) });
    toast({ text: `Quiz submitted: ${score}/${quiz.length} correct`, tone: 'success' });
  };

  if (submitted) {
    return (
      <div className="space-y-6">
        <PageHeader title="Quiz Results" subtitle={`${activeTopic} · ${activeSubject} · ${resolveLanguageLabel(resolvedLanguage)}`} icon={<CheckCircle2 size={22} />} />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard label="Score" value={`${Math.round((score / quiz.length) * 100)}%`} sub={`${score} of ${quiz.length} correct`} tone={score / quiz.length >= 0.7 ? 'success' : 'warning'} />
          <StatCard label="Correct" value={String(score)} tone="success" />
          <StatCard label="Incorrect" value={String(quiz.length - score)} tone="error" />
        </div>

        <div className="space-y-4">
          {quiz.map((qq, i) => {
            const ok = isQuestionCorrect(qq);
            const aiFb = aiGrades[qq.id]?.feedback;
            return (
              <div key={qq.id} className={`card p-5 border-l-4 ${ok ? 'border-l-success-400' : 'border-l-error-400'}`}>
                <div className="flex items-start gap-3">
                  {ok ? <CheckCircle2 size={20} className="text-success-400 shrink-0 mt-0.5" /> : <XCircle size={20} className="text-error-400 shrink-0 mt-0.5" />}
                  <div className="min-w-0">
                    <p className="text-xs text-ink-muted">{i + 1} · {qq.type} · {qq.subject ?? activeSubject}</p>
                    <p className="mt-1 font-semibold text-sm">{qq.prompt}</p>
                    <p className="mt-2 text-sm">
                      <span className="text-ink-muted">Your answer: </span>
                      <span className={ok ? 'text-success-300' : 'text-error-300'}>
                        {typeof qq.answer === 'number' && answers[qq.id] !== undefined && answers[qq.id] !== ''
                          ? (qq.options?.[Number(answers[qq.id])] ?? answers[qq.id])
                          : (answers[qq.id] || '—')}
                      </span>
                    </p>
                    {!ok && <p className="text-sm"><span className="text-ink-muted">Correct: </span><span className="text-success-300">{typeof qq.answer === 'number' ? qq.options?.[qq.answer] : qq.answer}</span></p>}
                    {aiFb && <p className="mt-1.5 text-xs text-primary-200">{aiFb}</p>}
                    <p className="mt-2 text-xs text-ink-muted"><Lightbulb size={12} className="inline mr-1 text-warning-400" />{qq.explanation}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="card p-6">
          <h3 className="font-bold flex items-center gap-2 mb-3"><Target size={17} className="text-primary-300" /> Identified weaknesses &amp; next steps</h3>
          <p className="text-sm text-ink-muted">
            {score / quiz.length < 0.7
              ? `Your answers suggest ${activeTopic} (${activeSubject}) needs another pass — especially the points you missed. Review with the AI Tutor, then retake a shorter quiz.`
              : `Strong performance on ${activeTopic} (${activeSubject}). Ready to explore deeper or build a Learning Map for the next concept.`}
          </p>
          <div className="mt-4 flex gap-2 flex-wrap">
            <button className="btn-secondary text-xs" onClick={() => setQuiz(null)}>New quiz</button>
            <button
              className="btn-primary text-xs"
              onClick={async () => {
                const pct = Math.round((score / quiz.length) * 100);
                const list = await loadRevisionSchedule();
                const item = createInitialScheduleItem({
                  topic: activeTopic,
                  subject: activeSubject,
                  initialScore: pct,
                  sourceKind: 'quiz',
                });
                await persistRevisionSchedule([item, ...list]);
                toast({ text: `Scheduled "${activeTopic}" for spaced revision (${item.nextReviewAt})`, tone: 'success' });
                openTool({ targetTab: 'Revision Scheduler' });
              }}
            >
              <CalendarClock size={14} /> Add to Revision Schedule
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title={tr('nav.practice', 'Practice & Assess')} subtitle={`${activeTopic} · ${activeSubject} · ${difficulty}`} icon={<ClipboardList size={22} />} />
      <div className="card p-6 md:p-8">
        <div className="flex items-center justify-between mb-4">
          <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30">{q.type}</span>
          <span className="text-xs text-ink-muted">Question {idx + 1} of {quiz.length} · {answeredCount} answered</span>
        </div>
        <Progress value={((idx + 1) / quiz.length) * 100} />

        <h2 className="mt-6 text-lg font-bold">{q.prompt}</h2>

        <div className="mt-5 space-y-2.5">
          {q.options && q.options.length > 0 ? q.options.map((opt, oi) => {
            const on = answers[q.id] === String(oi);
            return (
              <button key={`${q.id}-${oi}`} onClick={() => setAnswers(a => ({ ...a, [q.id]: String(oi) }))}
                className={`w-full text-left rounded-xl border p-3.5 text-sm transition-all ${on ? 'border-primary-400 bg-primary-500/15 text-ink-text font-semibold' : 'border-white/10 bg-ink-bg2 hover:border-primary-300/40'}`}>
                <span className={`inline-grid place-items-center w-6 h-6 rounded-lg mr-2.5 text-xs font-bold ${on ? 'bg-primary-500 text-white' : 'bg-white/10 text-ink-muted'}`}>{String.fromCharCode(65 + oi)}</span>
                {opt}
              </button>
            );
          }) : q.type === 'True or False' ? (
            <div className="flex gap-2">
              {[
                { val: 'True', label: resolvedLanguage === 'ar' ? 'صحيح (True)' : resolvedLanguage === 'fr' ? 'Vrai (True)' : resolvedLanguage === 'es' ? 'Verdadero (True)' : resolvedLanguage === 'de' ? 'Wahr (True)' : 'True' },
                { val: 'False', label: resolvedLanguage === 'ar' ? 'خطأ (False)' : resolvedLanguage === 'fr' ? 'Faux (False)' : resolvedLanguage === 'es' ? 'Falso (False)' : resolvedLanguage === 'de' ? 'Falsch (False)' : 'False' },
              ].map(v => (
                <button key={v.val} onClick={() => setAnswers(a => ({ ...a, [q.id]: v.val }))}
                  className={`btn flex-1 ${answers[q.id] === v.val ? 'bg-primary-500 text-white' : 'border border-white/15 text-ink-muted hover:bg-white/5'}`}>{v.label}</button>
              ))}
            </div>
          ) : (
            <textarea className="input min-h-[110px]" placeholder="Write your answer…" value={answers[q.id] ?? ''} onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))} />
          )}
        </div>

        {gradeError && (
          <div className="mt-5 rounded-xl bg-error-500/10 border border-error-500/30 p-3.5 space-y-2.5">
            <p className="text-xs text-error-300 flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>{gradeError}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary text-xs !py-1.5" onClick={() => finish(false)} disabled={grading}>
                <RefreshCw size={12} /> Retry AI Grading
              </button>
              <button type="button" className="btn-ghost text-xs !py-1.5" onClick={() => finish(true)} disabled={grading}>
                Submit with basic local check instead
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-between mt-8">
          <button className="btn-ghost" disabled={idx === 0 || grading} onClick={() => setIdx(i => i - 1)}><ChevronLeft size={16} /> Previous</button>
          {idx < quiz.length - 1 ? (
            <button className="btn-primary" onClick={() => setIdx(i => i + 1)}>Next <ChevronRight size={16} /></button>
          ) : (
            <button className="btn-primary" onClick={() => finish(false)} disabled={grading}>
              {grading ? <><Loader2 size={16} className="animate-spin" /> Grading…</> : <>Submit Quiz <CheckCircle2 size={16} /></>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
