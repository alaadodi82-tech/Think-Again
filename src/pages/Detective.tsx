import { useEffect, useRef, useState } from 'react';
import {
  Search, ShieldCheck, Scale, FileSearch, Award, ArrowRight,
  CheckCircle2, XCircle, Target, Lightbulb, Loader2, AlertTriangle, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, Progress } from '@/components/ui';
import { Donut } from '@/components/charts';
import { scoreInvestigation, subjectOptions, type DetectiveCase } from '@/lib/content';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import { buildAvailableSubjects, languageOptions } from '@/lib/i18n';

interface DetectiveCaseExtended extends DetectiveCase {
  tips?: string[];
}

interface DetectiveApiResponse {
  needsClarification: boolean;
  clarificationQuestion?: string;
  subject: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  intro: string;
  statements: { id: string; text: string; isMistake: boolean }[];
  mistakes: { id: string; wrong: string; correct: string; explanation: string }[];
  tips?: string[];
}

export default function Detective() {
  const { profile, logActivity, toast, tr } = useApp();
  const [subjectChoice, setSubjectChoice] = useState('auto');
  const [customSubject, setCustomSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [lang, setLang] = useState(profile?.language ?? 'en');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [count, setCount] = useState(3);
  const [phase, setPhase] = useState<'setup' | 'investigate' | 'results'>('setup');
  const [activeCase, setActiveCase] = useState<DetectiveCaseExtended | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [report, setReport] = useState<ReturnType<typeof scoreInvestigation> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);

  useEffect(() => {
    if (profile?.language) setLang(profile.language);
  }, [profile?.language]);

  const availableSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);
  const resolvedSubject = subjectChoice === 'custom' ? customSubject.trim() : subjectChoice;

  const start = async () => {
    if (loadingRef.current) return;
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
      setError('Enter any topic to investigate first.');
      return;
    }
    if (subjectChoice === 'custom' && !customSubject.trim()) {
      setError('Enter your custom subject or choose Auto-detect.');
      return;
    }

    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const data = await postAiJson<DetectiveApiResponse>('/api/ai/detective', {
        topic: cleanTopic,
        subject: resolvedSubject === 'auto' ? undefined : resolvedSubject,
        difficulty,
        count,
        language: lang,
        profile: buildProfilePayload(profile),
      });

      if (data.needsClarification) {
        setError(data.clarificationQuestion || 'Please clarify which subject or aspect of this topic you want to investigate.');
        return;
      }

      setActiveCase({
        subject: data.subject || resolvedSubject,
        topic: data.topic || cleanTopic,
        difficulty: data.difficulty ?? difficulty,
        intro: data.intro || '',
        statements: Array.isArray(data.statements) ? data.statements : [],
        mistakes: Array.isArray(data.mistakes) ? data.mistakes : [],
        tips: Array.isArray(data.tips) ? data.tips : undefined,
      });
      setSelected([]);
      setPhase('investigate');
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not build detective case.');
      setError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  const submit = () => {
    if (!activeCase) return;
    if (selected.length === 0) {
      toast({ text: 'Highlight at least one statement you believe is wrong', tone: 'error' });
      return;
    }
    const r = scoreInvestigation(activeCase, selected);
    setReport(r);
    setPhase('results');
    logActivity({
      kind: 'detective',
      title: `Detective case: ${activeCase.topic} — found ${r.found.length}/${activeCase.mistakes.length} mistakes`,
      subject: activeCase.subject,
      score: r.accuracy,
    });
  };

  const toggle = (id: string) =>
    setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('nav.detective', 'Be the Detective')}
        subtitle={tr('detective.subtitle')}
        icon={<Search size={22} />}
      />

      {phase === 'setup' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card p-6 md:p-8">
            <h2 className="text-xl font-bold">The challenge</h2>
            <p className="mt-2 text-sm text-ink-muted max-w-xl">
              ThinkAgain writes an academic explanation in any subject — with deliberately planted errors.
              Read carefully, highlight every statement you believe is wrong, then submit your investigation.
            </p>
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="md:col-span-2">
                <label className="label">{tr('common.topic', 'Topic')} *</label>
                <input
                  className="input"
                  value={topic}
                  onChange={e => { setTopic(e.target.value); setError(null); }}
                  onKeyDown={e => { if (e.key === 'Enter' && !loading) start(); }}
                  placeholder="e.g. Quadratic equations, World War I, Arabic grammar, French verbs, Ionic bonding…"
                  disabled={loading}
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {['Quadratic equations', 'World War I', 'Present perfect tense', 'أنواع الخبر', 'Ionic bonding'].map(s => (
                    <button key={s} type="button" onClick={() => { setTopic(s); setError(null); }} className="chip bg-white/5 border border-white/10 text-ink-muted hover:border-primary-300/40 text-[11px]">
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
                  <option value="custom">Custom subject…</option>
                </select>
                {subjectChoice === 'custom' && (
                  <input className="input mt-2 text-xs" placeholder="Enter custom subject…" value={customSubject} onChange={e => setCustomSubject(e.target.value)} />
                )}
              </div>

              <div>
                <label className="label">{tr('common.language', 'Language')}</label>
                <select className="select" value={lang} onChange={e => setLang(e.target.value)} disabled={loading}>
                  {languageOptions.map(l => <option key={l.code} value={l.code}>{l.nativeLabel}</option>)}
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
              <div>
                <label className="label">Number of planted mistakes</label>
                <select className="select" value={count} onChange={e => setCount(Number(e.target.value))} disabled={loading}>
                  {[2, 3, 4].map(n => <option key={n} value={n}>{n} mistakes</option>)}
                </select>
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-error-300 flex items-center gap-2"><AlertTriangle size={15} className="shrink-0" /> {error}</p>
                <button type="button" className="btn-secondary text-xs !py-1.5" onClick={start} disabled={loading}>
                  <RefreshCw size={12} /> Retry
                </button>
              </div>
            )}

            <button className="btn-primary mt-8 px-8 py-3" onClick={start} disabled={loading}>
              {loading ? <><Loader2 size={17} className="animate-spin" /> Preparing case file…</> : <>Start Investigation <ArrowRight size={18} /></>}
            </button>
          </div>

          <div className="card p-6 flex flex-col items-center justify-center text-center">
            <div className="w-20 h-20 rounded-full bg-primary-500/15 border-2 border-primary-300/40 grid place-items-center text-primary-300 animate-float">
              <Search size={36} />
            </div>
            <h3 className="mt-4 font-bold">Detective ranks</h3>
            <div className="mt-3 w-full space-y-2 text-sm">
              {[
                { rank: 'Rookie', need: '0–49 pts' },
                { rank: 'Inspector', need: '50–149 pts' },
                { rank: 'Chief Detective', need: '150+ pts' },
              ].map(r => (
                <div key={r.rank} className="flex justify-between rounded-lg bg-ink-bg2 border border-white/10 px-3 py-2">
                  <span className="font-semibold">{r.rank}</span>
                  <span className="text-ink-muted text-xs">{r.need}</span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-ink-muted">Catch errors to rank up. False accusations cost you points — read carefully.</p>
          </div>
        </div>
      )}

      {phase === 'investigate' && activeCase && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card p-6 md:p-8">
            <div className="flex items-center gap-3 mb-4">
              <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30"><FileSearch size={13} /> Case file</span>
              <span className="chip bg-white/5 text-ink-muted border border-white/10">{activeCase.difficulty}</span>
              <span className="chip bg-white/5 text-ink-muted border border-white/10">{activeCase.subject}</span>
            </div>
            <h2 className="text-xl font-bold">{activeCase.topic}</h2>
            <p className="text-sm text-ink-muted mt-1">{activeCase.intro}</p>
            <div className="mt-6 space-y-3">
              {activeCase.statements.map((s, i) => {
                const on = selected.includes(s.id);
                return (
                  <button
                    key={s.id}
                    onClick={() => toggle(s.id)}
                    className={`w-full text-left rounded-xl border p-4 transition-all ${
                      on ? 'border-error-400/60 bg-error-500/10' : 'border-white/10 bg-ink-bg2 hover:border-primary-300/40'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className={`mt-0.5 grid place-items-center w-6 h-6 rounded-lg text-xs font-bold shrink-0 ${on ? 'bg-error-500 text-white' : 'bg-white/10 text-ink-muted'}`}>
                        {on ? <XCircle size={14} /> : i + 1}
                      </span>
                      <p className="text-sm text-ink-body">{s.text}</p>
                    </div>
                    {on && <p className="mt-2 text-xs text-error-300 font-semibold ml-9">Marked as suspicious evidence</p>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-6">
            <div className="card p-6">
              <h3 className="font-bold flex items-center gap-2"><Scale size={17} className="text-primary-300" /> Evidence board</h3>
              <p className="mt-2 text-sm text-ink-muted">Statements accused: <span className="font-bold text-ink-text">{selected.length}</span></p>
              <p className="text-xs text-ink-muted mt-1">Tip: the passage contains {activeCase.mistakes.length} planted mistakes.</p>
              <button className="btn-primary w-full mt-5" onClick={submit}>Submit Investigation <ShieldCheck size={16} /></button>
              <button className="btn-ghost w-full mt-2 text-xs" onClick={() => { setPhase('setup'); setSelected([]); }}>Abandon case</button>
            </div>
            <div className="card p-6">
              <h3 className="font-bold text-sm">Scoring</h3>
              <ul className="mt-3 space-y-2 text-sm text-ink-muted">
                <li className="flex gap-2"><CheckCircle2 size={15} className="text-success-400 shrink-0" /> +100 points per real mistake caught</li>
                <li className="flex gap-2"><XCircle size={15} className="text-error-400 shrink-0" /> −25 points per false accusation</li>
                <li className="flex gap-2"><Target size={15} className="text-primary-300 shrink-0" /> Accuracy blends precision and recall</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {phase === 'results' && activeCase && report && (
        <div className="space-y-6 animate-fadeUp">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="card p-6 text-center">
              <Donut value={report.accuracy} label="Investigation accuracy" />
              <p className="mt-3 text-sm text-ink-muted">Score: <span className="font-bold text-ink-text">{report.score} pts</span></p>
              <p className="text-xs text-ink-muted mt-1">{report.found.length} of {activeCase.mistakes.length} mistakes caught</p>
            </div>

            <div className="lg:col-span-2 space-y-4">
              <div className="card p-6">
                <h3 className="font-bold flex items-center gap-2 mb-4"><Search size={17} className="text-success-400" /> Errors you caught</h3>
                {report.found.length === 0 ? (
                  <p className="text-sm text-ink-muted">No real mistakes caught this time. Study the explanations below and try a new case.</p>
                ) : report.found.map(m => (
                  <div key={m.id} className="rounded-xl bg-success-500/10 border border-success-500/30 p-4 mb-3">
                    <p className="text-sm font-semibold text-success-300">{m.wrong}</p>
                    <p className="mt-1 text-sm text-ink-body"><span className="font-bold">Correct: </span>{m.correct}</p>
                    <p className="mt-1 text-xs text-ink-muted">{m.explanation}</p>
                  </div>
                ))}
              </div>

              {report.missed.length > 0 && (
                <div className="card p-6">
                  <h3 className="font-bold flex items-center gap-2 mb-4"><XCircle size={17} className="text-error-400" /> Mistakes that slipped past</h3>
                  {report.missed.map(m => (
                    <div key={m.id} className="rounded-xl bg-error-500/10 border border-error-500/30 p-4 mb-3">
                      <p className="text-sm font-semibold text-error-300">{m.wrong}</p>
                      <p className="mt-1 text-sm text-ink-body"><span className="font-bold">Correct: </span>{m.correct}</p>
                      <p className="mt-1 text-xs text-ink-muted">{m.explanation}</p>
                    </div>
                  ))}
                </div>
              )}

              {report.falsePositives.length > 0 && (
                <div className="card p-6">
                  <h3 className="font-bold flex items-center gap-2 mb-3"><Lightbulb size={17} className="text-warning-400" /> False accusations</h3>
                  <p className="text-sm text-ink-muted">You flagged {report.falsePositives.length} statement{report.falsePositives.length > 1 ? 's' : ''} that were actually accurate in {activeCase.subject}. Verify each claim against the core rules of {activeCase.topic} before accusing.</p>
                </div>
              )}
            </div>
          </div>

          <div className="card p-6">
            <h3 className="font-bold flex items-center gap-2 mb-4"><Award size={18} className="text-primary-300" /> Investigation Summary — {activeCase.topic} ({activeCase.subject})</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1"><span>Detection accuracy</span><span>{report.accuracy}%</span></div>
                  <Progress value={report.accuracy} />
                </div>
                {(activeCase.tips ?? []).map(tip => (
                  <p key={tip} className="text-sm text-ink-body">· {tip}</p>
                ))}
              </div>
              <div className="flex gap-2">
                <button className="btn-primary flex-1 text-xs" onClick={() => { setPhase('setup'); setSelected([]); }}>New Case</button>
                <button className="btn-ghost flex-1 text-xs" onClick={() => setPhase('setup')}>Back to setup</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
