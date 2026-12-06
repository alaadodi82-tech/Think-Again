import { useEffect, useRef, useState } from 'react';
import { X, Lightbulb, Send, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { evaluateAnswer, type Evaluation, type LabQuestion } from '@/lib/lab-engine';
import { useApp } from '@/context/AppContext';
import { buildProfilePayload, postAiJson } from '@/lib/ai-client';

interface Props {
  question: LabQuestion;
  language?: string;
  onClose: () => void;
  onAnswered: (correct: boolean) => void;
}

export default function QuestionPanel({ question, language, onClose, onAnswered }: Props) {
  const { profile } = useApp();
  const [answer, setAnswer] = useState('');
  const [choice, setChoice] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [result, setResult] = useState<Evaluation | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async () => {
    const given = question.type === 'mc' ? (choice ?? '') : answer;
    if (!given.trim() || evaluating) return;

    if (question.type === 'short') {
      setEvaluating(true);
      try {
        const evalRes = await postAiJson<Evaluation>('/api/ai/lab/evaluate', {
          question: question.question,
          expectedAnswer: question.answer,
          userAnswer: given,
          whyCorrect: question.whyCorrect,
          misconception: question.misconception,
          language,
          profile: buildProfilePayload(profile),
        });
        setResult(evalRes);
        setAttempts(a => a + 1);
        if (evalRes.correct) onAnswered(true);
        return;
      } catch {
        // Fallback to local evaluation only if endpoint fails
      } finally {
        setEvaluating(false);
      }
    }

    const evaluation = evaluateAnswer(question, given);
    setResult(evaluation);
    setAttempts(a => a + 1);
    if (evaluation.correct) onAnswered(true);
  };

  const retry = () => {
    setResult(null);
    setAnswer('');
    setChoice(null);
    setShowHint(true);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[80] px-3 pb-4 sm:px-6 sm:pb-6 flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-xl card border-2 border-primary-300/40 shadow-2xl shadow-primary-500/10 p-5 animate-fadeUp relative">
        <button className="absolute top-3 right-3 btn-ghost !p-1.5" onClick={onClose} aria-label="Close question"><X size={16} /></button>

        <p className="text-[10px] font-bold uppercase tracking-wide text-primary-300 mb-1.5">
          Thinking challenge · because {question.triggerLabel}
        </p>
        <h3 className="font-bold text-sm leading-relaxed pr-8">{question.question}</h3>

        {!result && (
          <div className="mt-4 space-y-3">
            {question.type === 'mc' && question.choices && (
              <div className="space-y-2">
                {question.choices.map(c => (
                  <button
                    key={c}
                    className={`w-full text-left text-xs rounded-xl px-3 py-2.5 border transition-colors ${
                      choice === c
                        ? 'bg-primary-500/25 border-primary-300/60 text-ink-body'
                        : 'bg-ink-bg2 border-white/10 text-ink-muted hover:border-primary-300/40'
                    }`}
                    onClick={() => setChoice(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
            {question.type === 'numeric' && (
              <input
                ref={inputRef}
                className="input text-sm"
                inputMode="decimal"
                placeholder="Type your number…"
                value={answer}
                onChange={e => setAnswer(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submit()}
              />
            )}
            {question.type === 'short' && (
              <input
                ref={inputRef}
                className="input text-sm"
                placeholder="Write your answer in your own words…"
                value={answer}
                onChange={e => setAnswer(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submit()}
              />
            )}

            <div className="flex items-center gap-2">
              <button className="btn-primary text-xs flex-1" disabled={(question.type === 'mc' ? !choice : !answer.trim()) || evaluating} onClick={submit}>
                {evaluating ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} {evaluating ? 'Checking…' : 'Submit answer'}
              </button>
              <button className="btn-ghost text-xs" onClick={() => setShowHint(s => !s)}>
                <Lightbulb size={13} /> {showHint ? 'Hide hint' : 'Hint'}
              </button>
            </div>
            {showHint && <p className="text-xs text-warning-300 flex gap-1.5"><Lightbulb size={13} className="shrink-0 mt-0.5" />{question.hint}</p>}
          </div>
        )}

        {result && (
          <div className="mt-4 space-y-3 animate-fadeUp">
            <div className={`rounded-xl border p-3 ${result.correct ? 'bg-success-500/10 border-success-500/30' : 'bg-error-500/10 border-error-500/30'}`}>
              <p className={`text-xs font-bold flex items-center gap-1.5 ${result.correct ? 'text-success-300' : 'text-error-300'}`}>
                {result.correct ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                {result.correct ? 'Correct — here is why' : attempts >= 2 ? 'Let’s work through it' : 'Not quite yet'}
              </p>
              <p className="text-xs text-ink-body mt-1.5 leading-relaxed">{result.message}</p>
            </div>
            <div className="flex items-center gap-2">
              {result.correct ? (
                <button className="btn-primary text-xs flex-1" onClick={onClose}>Continue exploring</button>
              ) : (
                <>
                  <button className="btn-primary text-xs flex-1" onClick={retry}><Lightbulb size={13} /> Think again</button>
                  <button className="btn-ghost text-xs" onClick={onClose}>Skip for now</button>
                </>
              )}
            </div>
            <p className="text-[10px] text-ink-muted flex items-center gap-1.5">
              <Loader2 size={10} className="opacity-0" />
              {result.correct ? 'Logged to your progress' : `Attempt ${attempts} — your next try can include the hint`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
