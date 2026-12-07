import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock, Plus, Sparkles, Loader2, CheckCircle2, Clock, AlertTriangle,
  ChevronLeft, ChevronRight, Trash2, Calendar, Play, Layers, FileText, ClipboardList, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import TutorMarkdown from '@/components/TutorMarkdown';
import { StatCard } from '@/components/ui';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import {
  classifyRevisionItem,
  computeNextSchedule,
  createInitialScheduleItem,
  toLocalDateKey,
  type RevisionScheduleItem,
} from '@/lib/spaced-repetition';
import { loadRevisionSchedule, persistRevisionSchedule } from '@/lib/study-store';

type FilterTab = 'Today' | 'Overdue' | 'Upcoming' | 'Completed' | 'Calendar' | 'All';

interface RevisionSessionPayload {
  subject: string;
  shortSummary: string;
  flashcards: { front: string; back: string }[];
  questions: {
    id: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }[];
}

interface RevisionSchedulerToolProps {
  topic: string;
  subject: string;
  language: string;
}

export function RevisionSchedulerTool({ topic, subject, language }: RevisionSchedulerToolProps) {
  const { profile, toast, logActivity } = useApp();
  const [items, setItems] = useState<RevisionScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FilterTab>('Today');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [search, setSearch] = useState('');

  // Quick manual add
  const [addOpen, setAddOpen] = useState(false);
  const [newTopic, setNewTopic] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newScore, setNewScore] = useState(75);

  // Calendar view state
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState(() => toLocalDateKey(new Date()));

  // Active AI revision session state
  const [sessionItem, setSessionItem] = useState<RevisionScheduleItem | null>(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionData, setSessionData] = useState<RevisionSessionPayload | null>(null);
  const [sessionMode, setSessionMode] = useState<'summary' | 'flashcards' | 'quiz'>('summary');
  const [cardFlip, setCardFlip] = useState<Record<number, boolean>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const sessionBusyRef = useRef(false);

  const todayKey = toLocalDateKey(new Date());

  useEffect(() => {
    loadRevisionSchedule()
      .then(list => setItems(list))
      .finally(() => setLoading(false));
  }, []);

  const updateAndSave = async (next: RevisionScheduleItem[]) => {
    setItems(next);
    await persistRevisionSchedule(next);
  };

  const addTopic = async () => {
    const cleanTopic = (newTopic || topic).trim();
    if (!cleanTopic) {
      toast({ text: 'Enter a topic name to schedule.', tone: 'error' });
      return;
    }
    const cleanSub = (newSubject || (subject === 'auto' ? '' : subject) || profile?.subjects[0] || 'General Studies').trim();
    const item = createInitialScheduleItem({
      topic: cleanTopic,
      subject: cleanSub,
      initialScore: newScore,
      sourceKind: 'manual',
    });
    await updateAndSave([item, ...items]);
    setNewTopic('');
    setNewSubject('');
    setAddOpen(false);
    toast({ text: `Scheduled "${item.topic}" for ${item.nextReviewAt}`, tone: 'success' });
  };

  const startSession = async (item: RevisionScheduleItem) => {
    if (sessionBusyRef.current) return;
    sessionBusyRef.current = true;
    setSessionItem(item);
    setSessionBusy(true);
    setSessionError(null);
    setSessionData(null);
    setSessionMode('summary');
    setCardFlip({});
    setQuizAnswers({});
    setQuizSubmitted(false);
    try {
      const data = await postAiJson<RevisionSessionPayload>('/api/tools/revision/session', {
        topic: item.topic,
        subject: item.subject,
        lastScore: item.lastScore,
        needsExtraPractice: item.needsExtraPractice,
        language,
        profile: buildProfilePayload(profile),
      });
      setSessionData(data);
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not prepare revision session. Please try again.');
      setSessionError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      sessionBusyRef.current = false;
      setSessionBusy(false);
    }
  };

  const submitRevisionQuiz = async () => {
    if (!sessionItem || !sessionData) return;
    const qs = sessionData.questions;
    const correct = qs.filter(q => quizAnswers[q.id] === q.correctIndex).length;
    const score = qs.length ? Math.round((correct / qs.length) * 100) : 80;
    const calc = computeNextSchedule(sessionItem, score, todayKey);

    const updated = items.map(it =>
      it.id === sessionItem.id
        ? {
            ...it,
            lastReviewedAt: todayKey,
            lastScore: score,
            intervalDays: calc.intervalDays,
            easeFactor: calc.easeFactor,
            repetitions: calc.repetitions,
            lapses: calc.lapses,
            nextReviewAt: calc.nextReviewAt,
            needsExtraPractice: calc.needsExtraPractice,
            history: [...it.history, { date: todayKey, score, notes: `Revision quiz (${correct}/${qs.length})` }],
          }
        : it,
    );
    await updateAndSave(updated);
    setQuizSubmitted(true);
    logActivity({ kind: 'quiz', title: `Revision check: ${sessionItem.topic}`, subject: sessionItem.subject, score });
    toast({
      text: `Score ${score}% — Next revision adapted to ${calc.nextReviewAt} (${calc.intervalDays}d interval)`,
      tone: score >= 70 ? 'success' : 'info',
    });
  };

  const markCompleted = async (id: string) => {
    const next = items.map(it =>
      it.id === id ? { ...it, status: it.status === 'completed' ? ('active' as const) : ('completed' as const) } : it,
    );
    await updateAndSave(next);
  };

  const rescheduleDate = async (id: string, dateKey: string) => {
    if (!dateKey) return;
    const next = items.map(it => (it.id === id ? { ...it, nextReviewAt: dateKey, status: 'active' as const } : it));
    await updateAndSave(next);
    toast({ text: `Rescheduled to ${dateKey}`, tone: 'info' });
  };

  const removeItem = async (id: string) => {
    await updateAndSave(items.filter(it => it.id !== id));
    if (sessionItem?.id === id) setSessionItem(null);
  };

  const subjects = useMemo(() => {
    const set = new Set<string>(items.map(i => i.subject));
    return ['All', ...Array.from(set)];
  }, [items]);

  const counts = useMemo(() => {
    let overdue = 0;
    let today = 0;
    let upcoming = 0;
    let completed = 0;
    for (const it of items) {
      const b = classifyRevisionItem(it, todayKey);
      if (b === 'overdue') overdue++;
      else if (b === 'today') today++;
      else if (b === 'upcoming') upcoming++;
      else completed++;
    }
    return { overdue, today, upcoming, completed };
  }, [items, todayKey]);

  const filteredItems = useMemo(() => {
    return items.filter(it => {
      if (subjectFilter !== 'All' && it.subject !== subjectFilter) return false;
      if (search.trim() && !`${it.topic} ${it.subject}`.toLowerCase().includes(search.trim().toLowerCase())) return false;
      const bucket = classifyRevisionItem(it, todayKey);
      if (tab === 'Today') return bucket === 'today';
      if (tab === 'Overdue') return bucket === 'overdue';
      if (tab === 'Upcoming') return bucket === 'upcoming';
      if (tab === 'Completed') return bucket === 'completed';
      if (tab === 'Calendar') return it.nextReviewAt.slice(0, 10) === selectedDayKey;
      return true;
    });
  }, [items, subjectFilter, search, tab, todayKey, selectedDayKey]);

  // Calendar grid builder
  const calendarDays = useMemo(() => {
    const y = calMonth.getFullYear();
    const m = calMonth.getMonth();
    const firstWeekday = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const cells: { key: string | null; day: number | null }[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push({ key: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(y, m, d);
      cells.push({ key: toLocalDateKey(dt), day: d });
    }
    return cells;
  }, [calMonth]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, RevisionScheduleItem[]>();
    for (const it of items) {
      if (it.status === 'completed') continue;
      const k = it.nextReviewAt.slice(0, 10);
      const arr = map.get(k) ?? [];
      arr.push(it);
      map.set(k, arr);
    }
    return map;
  }, [items]);

  return (
    <div className="space-y-5">
      {/* Stats Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Due Today" value={String(counts.today)} tone="violet" sub="Ready for review" />
        <StatCard label="Overdue" value={String(counts.overdue)} tone={counts.overdue > 0 ? 'error' : 'success'} sub="Priority catch-up" />
        <StatCard label="Upcoming" value={String(counts.upcoming)} tone="warning" sub="Scheduled ahead" />
        <StatCard label="Completed" value={String(counts.completed)} tone="success" sub="Mastered topics" />
      </div>

      {/* Controls & Filters */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2">
              <CalendarClock size={19} className="text-primary-300" /> Smart Spaced-Repetition Scheduler
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Adapts review intervals automatically from your quiz &amp; Teach-Back performance.
            </p>
          </div>
          <button type="button" className="btn-primary text-xs" onClick={() => setAddOpen(v => !v)}>
            <Plus size={14} /> Schedule Topic
          </button>
        </div>

        {addOpen && (
          <div className="surface-sub p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end animate-fadeUp">
            <div>
              <label className="label">Topic</label>
              <input
                className="input !py-2 text-xs"
                placeholder={topic || 'e.g. Quadratic Formula'}
                value={newTopic}
                onChange={e => setNewTopic(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Subject</label>
              <input
                className="input !py-2 text-xs"
                placeholder={subject !== 'auto' ? subject : 'e.g. Mathematics'}
                value={newSubject}
                onChange={e => setNewSubject(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Initial Confidence ({newScore}%)</label>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={newScore}
                onChange={e => setNewScore(Number(e.target.value))}
                className="w-full accent-primary-500"
              />
            </div>
            <button type="button" className="btn-primary text-xs" onClick={addTopic}>
              Add to Schedule
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['Today', 'Overdue', 'Upcoming', 'Calendar', 'Completed', 'All'] as FilterTab[]).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  tab === t ? 'bg-primary-500 text-white shadow-glow' : 'surface-sub text-ink-muted hover:text-ink-text'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              className="select !w-auto !py-1.5 text-xs"
              value={subjectFilter}
              onChange={e => setSubjectFilter(e.target.value)}
            >
              {subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <input
              className="input !w-44 !py-1.5 text-xs"
              placeholder="Filter topics…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Interactive Calendar */}
      {tab === 'Calendar' && (
        <div className="card p-5 space-y-4 animate-fadeUp">
          <div className="flex items-center justify-between">
            <button
              type="button"
              className="btn-ghost !p-2"
              onClick={() => setCalMonth(m => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
            >
              <ChevronLeft size={16} />
            </button>
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Calendar size={15} className="text-primary-300" />
              {calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </h3>
            <button
              type="button"
              className="btn-ghost !p-2"
              onClick={() => setCalMonth(m => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-ink-muted">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell, i) => {
              if (!cell.key || !cell.day) return <div key={`empty-${i}`} className="h-14" />;
              const dueHere = itemsByDate.get(cell.key) ?? [];
              const isSelected = cell.key === selectedDayKey;
              const isToday = cell.key === todayKey;
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedDayKey(cell.key!)}
                  className={`h-14 rounded-xl border p-1.5 flex flex-col items-center justify-between text-xs transition-all ${
                    isSelected
                      ? 'border-primary-300 bg-primary-500/20 font-bold'
                      : isToday
                        ? 'border-success-400/50 surface-sub'
                        : 'hairline surface-sub hover:border-primary-300/40'
                  }`}
                >
                  <span>{cell.day}</span>
                  {dueHere.length > 0 && (
                    <span className="chip !px-1.5 !py-0 text-[10px] bg-primary-500 text-white">
                      {dueHere.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-ink-muted">
            Showing topics scheduled for <strong className="text-ink-text">{selectedDayKey}</strong>:
          </p>
        </div>
      )}

      {/* Active AI Revision Session Drawer */}
      {sessionItem && (
        <div className="card p-5 md:p-6 border-primary-300/50 space-y-4 animate-fadeUp">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b hairline">
            <div>
              <p className="text-xs font-bold text-primary-300 uppercase tracking-wide">Active Revision Session</p>
              <h3 className="text-lg font-extrabold">{sessionItem.topic} · {sessionItem.subject}</h3>
            </div>
            <button type="button" className="btn-ghost text-xs" onClick={() => setSessionItem(null)}>Close Session</button>
          </div>

          {sessionBusy ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-ink-muted">
              <Loader2 size={18} className="animate-spin text-primary-300" /> Preparing personalized refresher…
            </div>
          ) : sessionError || !sessionData ? (
            <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-4 space-y-3">
              <p className="text-xs text-error-300 flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                <span>{sessionError || 'Could not load revision session.'}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary text-xs !py-1.5" onClick={() => startSession(sessionItem)}>
                  <RefreshCw size={12} /> Retry Session
                </button>
                <button type="button" className="btn-ghost text-xs !py-1.5" onClick={() => setSessionItem(null)}>
                  Close
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSessionMode('summary')}
                  className={`btn text-xs !px-3.5 !py-1.5 ${sessionMode === 'summary' ? 'bg-primary-500 text-white' : 'btn-ghost'}`}
                >
                  <FileText size={13} /> 1. Short Summary
                </button>
                <button
                  type="button"
                  onClick={() => setSessionMode('flashcards')}
                  className={`btn text-xs !px-3.5 !py-1.5 ${sessionMode === 'flashcards' ? 'bg-primary-500 text-white' : 'btn-ghost'}`}
                >
                  <Layers size={13} /> 2. Quick Flashcards ({sessionData.flashcards.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSessionMode('quiz')}
                  className={`btn text-xs !px-3.5 !py-1.5 ${sessionMode === 'quiz' ? 'bg-primary-500 text-white' : 'btn-ghost'}`}
                >
                  <ClipboardList size={13} /> 3. Knowledge Check ({sessionData.questions.length})
                </button>
              </div>

              {sessionMode === 'summary' && (
                <div className="surface-sub p-4 text-sm leading-relaxed">
                  <TutorMarkdown content={sessionData.shortSummary} />
                </div>
              )}

              {sessionMode === 'flashcards' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sessionData.flashcards.map((fc, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setCardFlip(f => ({ ...f, [i]: !f[i] }))}
                      className="surface-sub p-4 text-left hover:border-primary-300/50 transition-colors min-h-[110px]"
                    >
                      <p className="text-[11px] font-bold uppercase text-primary-300 mb-1">
                        {cardFlip[i] ? 'Answer (tap to flip)' : 'Prompt (tap to flip)'}
                      </p>
                      <p className="text-sm text-ink-text">{cardFlip[i] ? fc.back : fc.front}</p>
                    </button>
                  ))}
                </div>
              )}

              {sessionMode === 'quiz' && (
                <div className="space-y-4">
                  {sessionData.questions.map((q, qi) => (
                    <div key={q.id} className="surface-sub p-4 space-y-2.5">
                      <p className="text-sm font-bold">{qi + 1}. {q.prompt}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oi) => {
                          const picked = quizAnswers[q.id] === oi;
                          const isRight = quizSubmitted && oi === q.correctIndex;
                          const isWrong = quizSubmitted && picked && oi !== q.correctIndex;
                          return (
                            <button
                              key={oi}
                              type="button"
                              disabled={quizSubmitted}
                              onClick={() => setQuizAnswers(a => ({ ...a, [q.id]: oi }))}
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
                      {quizSubmitted && <p className="text-xs text-ink-muted">{q.explanation}</p>}
                    </div>
                  ))}
                  {!quizSubmitted && (
                    <button type="button" className="btn-primary text-xs" onClick={submitRevisionQuiz}>
                      <Sparkles size={14} /> Submit Check &amp; Update Next Review Interval
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Scheduled Topics List */}
      <div className="space-y-3">
        {loading ? (
          <div className="card p-6 text-xs text-ink-muted flex items-center gap-2">
            <Loader2 size={14} className="animate-spin" /> Loading revision schedule…
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="card p-8 text-center space-y-2">
            <p className="font-bold text-sm">No topics in “{tab}”</p>
            <p className="text-xs text-ink-muted">
              Complete a Smart Summary, Flashcards deck, Quiz, or Teach-Back session and click “Schedule Revision”, or add any topic above.
            </p>
          </div>
        ) : (
          filteredItems.map(item => {
            const bucket = classifyRevisionItem(item, todayKey);
            return (
              <div key={item.id} className="card p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm">{item.topic}</span>
                    <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30 text-[11px]">
                      {item.subject}
                    </span>
                    <span
                      className={`chip text-[11px] ${
                        bucket === 'overdue'
                          ? 'bg-error-500/15 text-error-300 border border-error-500/30'
                          : bucket === 'today'
                            ? 'bg-warning-500/15 text-warning-300 border border-warning-500/30'
                            : bucket === 'completed'
                              ? 'bg-success-500/15 text-success-300 border border-success-500/30'
                              : 'surface-sub text-ink-muted'
                      }`}
                    >
                      {bucket === 'overdue' && <AlertTriangle size={11} />}
                      {bucket === 'today' && <Clock size={11} />}
                      {bucket === 'completed' && <CheckCircle2 size={11} />}
                      {bucket === 'overdue' ? 'Overdue' : bucket === 'today' ? 'Due Today' : bucket === 'completed' ? 'Completed' : `Due ${item.nextReviewAt}`}
                    </span>
                    {item.needsExtraPractice && (
                      <span className="chip bg-error-500/15 text-error-300 border border-error-500/30 text-[10px]">
                        Extra Practice Flagged
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted">
                    Interval: {item.intervalDays}d · Ease: {item.easeFactor.toFixed(2)} · Last score: {item.lastScore}% · Next review: {item.nextReviewAt}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="btn-primary text-xs !px-3.5 !py-1.5" onClick={() => startSession(item)}>
                    <Play size={13} /> Start Revision
                  </button>
                  <input
                    type="date"
                    aria-label="Manual reschedule date"
                    className="input !w-auto !py-1 !px-2 text-[11px]"
                    value={item.nextReviewAt.slice(0, 10)}
                    onChange={e => rescheduleDate(item.id, e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-ghost text-xs !px-2.5 !py-1.5"
                    onClick={() => markCompleted(item.id)}
                  >
                    <CheckCircle2 size={13} /> {item.status === 'completed' ? 'Reopen' : 'Done'}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete schedule item"
                    className="btn-ghost !p-1.5 text-ink-muted hover:text-error-300"
                    onClick={() => removeItem(item.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
