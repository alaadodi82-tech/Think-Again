import { useEffect, useRef, useState } from 'react';
import { Lightbulb, Send, CheckCircle2, AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { evaluateAnswerLocally, type Evaluation, type LabQuestion } from '@/lib/lab-engine';
import { useApp } from '@/context/AppContext';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';

interface Props {
  topic: string;
  subject: string;
  objectName: string;
  question: LabQuestion | null;
  loading: boolean;
  error: string | null;
  language?: string;
  onRetryGenerate: () => void;
  onAnswered: (question: LabQuestion, correct: boolean) => void;
  onAskAnother: () => void;
}

export default function QuestionPanel({
  topic,
  subject,
  objectName,
  question,
  loading,
  error,
  language,
  onRetryGenerate,
  onAnswered,
  onAskAnother,
}: Props) {
  const { profile } = useApp();
  const [answer, setAnswer] = useState('');
  const [choice, setChoice] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [result, setResult] = useState<Evaluation | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const evaluatingRef = useRef(false);

  useEffect(() => {
    setAnswer('');
    setChoice(null);
    setShowHint(false);
    setResult(null);
    setAttempts(0);
    setEvalError(null);
  }, [question?.id]);

  if (loading) {
    return (
      <div className="rounded-xl bg-ink-bg2 border border-white/10 p-4 flex items-center gap-3">
        <Loader2 size={18} className="animate-spin text-primary-300 shrink-0" />
        <div className="text-xs text-ink-muted">
          Generating a tailored question about <span className="text-ink-body font-semibold">{objectName}</span>…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-4 space-y-2.5">
        <p className="text-xs text-error-300 flex items-start gap-2">
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </p>
        <button type="button" className="btn-secondary text-xs !py-1.5" onClick={onRetryGenerate}>
          <RefreshCw size={13} /> Try generating question again
        </button>
      </div>
    );
  }

  if (!question) {
    return null;
  }

  const submit = async () => {
    const given = question.type === 'mc' ? (choice ?? '') : answer;
    if (!given.trim() || evaluatingRef.current) return;

    if (question.type === 'mc') {
      const localEval = evaluateAnswerLocally(question, given);
      setEvalError(null);
      setResult(localEval);
      setAttempts(a => a + 1);
      onAnswered(question, localEval.correct);
      return;
    }

    evaluatingRef.current = true;
    setEvaluating(true);
    setEvalError(null);
    try {
      const evalRes = await postAiJson<Evaluation>('/api/ai/lab/evaluate', {
        topic,
        subject,
        objectName: question.objectName,
        question: question.question,
        questionType: question.type,
        expectedAnswer: question.answer,
        userAnswer: given,
        whyCorrect: question.whyCorrect,
        misconception: question.misconception,
        language,
        profile: buildProfilePayload(profile),
      });
      setResult(evalRes);
      setAttempts(a => a + 1);
      onAnswered(question, evalRes.correct);
    } catch (err) {
      setEvalError(formatAiErrorMessage(err, 'Could not evaluate your answer right now. Your answer is preserved — please try again.'));
    } finally {
      evaluatingRef.current = false;
      setEvaluating(false);
    }
  };

  const retry = () => {
    setResult(null);
    setAnswer('');
    setChoice(null);
    setShowHint(true);
  };

  return (
    <div className="space-y-3 pt-3 border-t hairline">
      <div className="space-y-1">
        <p className="text-[11px] font-semibold text-primary-300">
          Question about {question.objectName}
        </p>
        <h4 className="font-bold text-sm leading-relaxed text-ink-text">{question.question}</h4>
      </div>

      {!result && (
        <div className="space-y-2.5">
          {question.type === 'mc' && question.choices && (
            <div className="space-y-2">
              {question.choices.map(c => (
                <button
                  key={c}
                  type="button"
                  className={`w-full text-left text-xs rounded-xl px-3.5 py-2.5 border transition-colors min-h-[40px] ${
                    choice === c
                      ? 'bg-primary-500/25 border-primary-300 text-ink-text font-semibold'
                      : 'bg-ink-bg2 border hairline text-ink-body hover:border-primary-300/40'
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
              className="input text-sm"
              inputMode="decimal"
              placeholder="Enter your numeric answer…"
              value={answer}
              onChange={e => setAnswer(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submit()}
            />
          )}

          {question.type === 'short' && (
            <textarea
              rows={2}
              className="input text-sm resize-none"
              placeholder={`Explain in your own words (${question.objectName})…`}
              value={answer}
              onChange={e => setAnswer(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-primary text-xs flex-1 min-h-[40px]"
              disabled={(question.type === 'mc' ? !choice : !answer.trim()) || evaluating}
              onClick={submit}
            >
              {evaluating ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {evaluating ? 'Checking…' : 'Check answer'}
            </button>
            <button
              type="button"
              className="btn-ghost text-xs min-h-[40px]"
              onClick={() => setShowHint(s => !s)}
            >
              <Lightbulb size={14} /> {showHint ? 'Hide hint' : 'Hint'}
            </button>
          </div>

          {evalError && (
            <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 space-y-2">
              <p className="text-xs text-error-300 flex items-start gap-2">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{evalError}</span>
              </p>
              <button type="button" className="btn-secondary text-xs !py-1.5" onClick={submit} disabled={evaluating}>
                <RefreshCw size={12} /> Retry Check
              </button>
            </div>
          )}

          {showHint && (
            <p className="text-xs text-warning-300 flex gap-1.5 leading-relaxed">
              <Lightbulb size={13} className="shrink-0 mt-0.5" />
              <span>{question.hint}</span>
            </p>
          )}
        </div>
      )}

      {result && (
        <div className="space-y-3 animate-fadeUp">
          <div
            className={`rounded-xl border p-3.5 ${
              result.correct
                ? 'bg-success-500/10 border-success-500/30'
                : result.closeMatch
                  ? 'bg-warning-500/10 border-warning-500/30'
                  : 'bg-error-500/10 border-error-500/30'
            }`}
          >
            <p
              className={`text-xs font-bold flex items-center gap-1.5 ${
                result.correct ? 'text-success-300' : result.closeMatch ? 'text-warning-300' : 'text-error-300'
              }`}
            >
              {result.correct ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
              {result.correct
                ? 'Correct'
                : result.closeMatch
                  ? 'Very close'
                  : attempts >= 2
                    ? 'Let’s review this'
                    : 'Not quite'}
            </p>
            <p className="text-xs text-ink-body mt-1.5 leading-relaxed">{result.message}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!result.correct && (
              <button type="button" className="btn-primary text-xs flex-1 min-h-[40px]" onClick={retry}>
                <Lightbulb size={13} /> Try again
              </button>
            )}
            <button
              type="button"
              className={`${result.correct ? 'btn-secondary flex-1' : 'btn-ghost'} text-xs min-h-[40px]`}
              onClick={onAskAnother}
            >
              <RefreshCw size={13} /> New question about {question.objectName}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
