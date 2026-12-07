import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Layers, Sparkles, Loader2, Shuffle, RotateCcw, ChevronLeft, ChevronRight,
  CheckCircle2, Flame, Mic, CalendarClock, HelpCircle, AlertTriangle, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Progress } from '@/components/ui';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import { isRtlLanguage } from '@/lib/i18n';
import { createInitialScheduleItem } from '@/lib/spaced-repetition';
import {
  loadRevisionSchedule,
  persistRevisionSchedule,
  saveStudyArtifact,
  type FlashcardItem,
  type SavedFlashcardArtifact,
} from '@/lib/study-store';

const CARD_TYPES = [
  'Definitions',
  'Questions & Answers',
  'Formulas',
  'Comparisons',
  'Vocabulary',
  'Important Facts',
];

interface FlashcardsToolProps {
  topic: string;
  subject: string;
  language: string;
  sourceText: string;
  sourceTitle: string;
  savedSets: SavedFlashcardArtifact[];
  initialArtifact?: SavedFlashcardArtifact | null;
  autoGenerateSignal?: number;
  onSaved?: (artifact: SavedFlashcardArtifact) => void;
}

export function FlashcardsTool({
  topic,
  subject,
  language,
  sourceText,
  sourceTitle,
  savedSets,
  initialArtifact,
  autoGenerateSignal,
  onSaved,
}: FlashcardsToolProps) {
  const { profile, toast, logActivity, openTool } = useApp();

  const [count, setCount] = useState(8);
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [selectedTypes, setSelectedTypes] = useState<string[]>(['Definitions', 'Questions & Answers', 'Important Facts']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeSet, setActiveSet] = useState<SavedFlashcardArtifact | null>(initialArtifact ?? savedSets[0] ?? null);
  const [deckOrder, setDeckOrder] = useState<string[]>([]);
  const [weakOnly, setWeakOnly] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const busyRef = useRef(false);
  const lastAutoSignalRef = useRef<number>(0);

  useEffect(() => {
    if (initialArtifact) {
      setActiveSet(initialArtifact);
      setDeckOrder(initialArtifact.cards.map(c => c.id));
      setWeakOnly(false);
      setCursor(0);
      setFlipped(false);
      setShowHint(false);
    }
  }, [initialArtifact]);

  useEffect(() => {
    if (!activeSet && savedSets.length > 0) {
      setActiveSet(savedSets[0]);
      setDeckOrder(savedSets[0].cards.map(c => c.id));
    }
  }, [savedSets, activeSet]);

  const generate = async () => {
    if (busyRef.current) return;
    const cleanTopic = topic.trim();
    if (!cleanTopic && !sourceText.trim()) {
      setError('Enter a topic or upload/paste study material first.');
      return;
    }
    if (selectedTypes.length === 0) {
      setError('Select at least one flashcard type.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await postAiJson<{
        title: string;
        detectedSubject: string;
        cards: { id: string; type: string; front: string; back: string; hint?: string }[];
      }>('/api/tools/flashcards', {
        topic: cleanTopic || sourceTitle || 'Study Material',
        subject: subject === 'auto' ? undefined : subject,
        count,
        difficulty,
        cardTypes: selectedTypes,
        sourceText: sourceText.trim() || undefined,
        sourceTitle: sourceTitle.trim() || undefined,
        language,
        profile: buildProfilePayload(profile),
      });

      if (!data.cards?.length) throw new Error('No flashcards were returned.');

      const cards: FlashcardItem[] = data.cards.map((c, idx) => ({
        id: c.id || `card-${idx + 1}`,
        type: c.type || 'Concept',
        front: c.front,
        back: c.back,
        hint: c.hint,
        mastery: 'new',
        missCount: 0,
      }));

      const saved: SavedFlashcardArtifact = {
        id: crypto.randomUUID(),
        kind: 'flashcards',
        title: data.title || cleanTopic || sourceTitle || 'Flashcard Set',
        topic: cleanTopic || data.title || sourceTitle || 'Study Material',
        subject: data.detectedSubject || (subject === 'auto' ? 'General Studies' : subject),
        language,
        difficulty,
        cards,
        created_at: new Date().toISOString(),
      };

      await saveStudyArtifact(saved, { grade: profile?.grade, curriculum: profile?.curriculum });
      setActiveSet(saved);
      setDeckOrder(cards.map(c => c.id));
      setWeakOnly(false);
      setCursor(0);
      setFlipped(false);
      setShowHint(false);
      onSaved?.(saved);
      logActivity({ kind: 'lesson', title: `Flashcards: ${saved.title}`, subject: saved.subject });
      toast({ text: `Generated ${cards.length} flashcards for "${saved.title}"`, tone: 'success' });
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not generate flashcards.');
      setError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    if (
      autoGenerateSignal &&
      autoGenerateSignal > 0 &&
      autoGenerateSignal !== lastAutoSignalRef.current &&
      (topic.trim() || sourceText.trim())
    ) {
      lastAutoSignalRef.current = autoGenerateSignal;
      generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerateSignal]);

  const orderedCards = useMemo(() => {
    if (!activeSet) return [];
    const byId = new Map(activeSet.cards.map(c => [c.id, c]));
    const base = deckOrder.length
      ? deckOrder.map(id => byId.get(id)).filter((x): x is FlashcardItem => Boolean(x))
      : activeSet.cards;
    const missing = activeSet.cards.filter(c => !base.some(b => b.id === c.id));
    const full = [...base, ...missing];
    if (!weakOnly) return full;
    const prioritized = full.filter(c => c.mastery !== 'known' || (c.missCount ?? 0) > 0);
    return prioritized.sort((a, b) => (b.missCount ?? 0) - (a.missCount ?? 0));
  }, [activeSet, deckOrder, weakOnly]);

  const safeCursor = Math.min(cursor, Math.max(0, orderedCards.length - 1));
  const currentCard = orderedCards[safeCursor] ?? null;

  const knownCount = activeSet ? activeSet.cards.filter(c => c.mastery === 'known').length : 0;
  const weakCount = activeSet ? activeSet.cards.filter(c => c.mastery === 'practice').length : 0;
  const totalCount = activeSet?.cards.length ?? 0;
  const masteryPct = totalCount > 0 ? Math.round((knownCount / totalCount) * 100) : 0;

  const markCard = async (status: 'known' | 'practice') => {
    if (!activeSet || !currentCard) return;
    const updatedCards = activeSet.cards.map(c =>
      c.id === currentCard.id
        ? {
            ...c,
            mastery: status,
            missCount: status === 'practice' ? (c.missCount ?? 0) + 1 : c.missCount ?? 0,
          }
        : c,
    );
    const updated: SavedFlashcardArtifact = { ...activeSet, cards: updatedCards };
    setActiveSet(updated);
    setFlipped(false);
    setShowHint(false);
    if (orderedCards.length > 1) {
      setCursor(c => (c + 1) % orderedCards.length);
    }
    await saveStudyArtifact(updated, { grade: profile?.grade, curriculum: profile?.curriculum });
    onSaved?.(updated);
  };

  const shuffleDeck = () => {
    if (!activeSet) return;
    const ids = [...activeSet.cards.map(c => c.id)];
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setDeckOrder(ids);
    setCursor(0);
    setFlipped(false);
    setShowHint(false);
    toast({ text: 'Flashcards shuffled', tone: 'info' });
  };

  const restartSession = async () => {
    if (!activeSet) return;
    const resetCards = activeSet.cards.map(c => ({ ...c, mastery: 'new' as const }));
    const updated: SavedFlashcardArtifact = { ...activeSet, cards: resetCards };
    setActiveSet(updated);
    setWeakOnly(false);
    setCursor(0);
    setFlipped(false);
    setShowHint(false);
    await saveStudyArtifact(updated, { grade: profile?.grade, curriculum: profile?.curriculum });
    onSaved?.(updated);
    toast({ text: 'Session reset', tone: 'info' });
  };

  const scheduleSetRevision = async () => {
    if (!activeSet) return;
    const list = await loadRevisionSchedule();
    const item = createInitialScheduleItem({
      topic: activeSet.title,
      subject: activeSet.subject,
      initialScore: masteryPct || 65,
      sourceKind: 'flashcards',
      sourceMaterialId: activeSet.id,
    });
    await persistRevisionSchedule([item, ...list]);
    toast({ text: `Scheduled "${activeSet.title}" for revision on ${item.nextReviewAt}`, tone: 'success' });
  };

  return (
    <div className="space-y-5">
      {/* Generator Controls */}
      <div className="card p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2">
              <Layers size={19} className="text-primary-300" /> AI Flashcards
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Active recall deck with flip animations, weak-card priority mode, and saved decks.
            </p>
          </div>
          {savedSets.length > 0 && (
            <select
              className="select !w-auto !py-1.5 text-xs"
              value={activeSet?.id ?? ''}
              onChange={e => {
                const found = savedSets.find(s => s.id === e.target.value);
                if (found) {
                  setActiveSet(found);
                  setDeckOrder(found.cards.map(c => c.id));
                  setWeakOnly(false);
                  setCursor(0);
                  setFlipped(false);
                  setShowHint(false);
                }
              }}
            >
              {savedSets.map(s => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.cards.length} cards)
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Number of cards: {count}</label>
            <div className="flex gap-1.5">
              {[4, 6, 8, 12, 16].map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={`btn text-xs flex-1 !px-2 !py-1.5 ${count === n ? 'bg-primary-500 text-white' : 'btn-ghost'}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">Difficulty</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Easy', 'Medium', 'Hard'] as const).map(d => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`btn text-xs !py-1.5 ${difficulty === d ? 'bg-primary-500 text-white' : 'btn-ghost'}`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="label">Card types</label>
          <div className="flex flex-wrap gap-1.5">
            {CARD_TYPES.map(ct => {
              const on = selectedTypes.includes(ct);
              return (
                <button
                  key={ct}
                  type="button"
                  onClick={() => setSelectedTypes(prev => (on ? prev.filter(x => x !== ct) : [...prev, ct]))}
                  className={`chip transition-colors ${on ? 'bg-primary-500 text-white' : 'bg-white/5 text-ink-muted border hairline'}`}
                >
                  {ct}
                </button>
              );
            })}
          </div>
        </div>

        <button type="button" className="btn-primary" onClick={generate} disabled={busy}>
          {busy ? <><Loader2 size={16} className="animate-spin" /> Generating Flashcards…</> : <><Sparkles size={16} /> Generate {count} Flashcards</>}
        </button>
        {error && (
          <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-error-300 flex items-center gap-2"><AlertTriangle size={14} className="shrink-0" /> {error}</p>
            <button type="button" className="btn-secondary text-xs !py-1.5" onClick={generate} disabled={busy}>
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        )}
      </div>

      {/* Active Study Deck */}
      {activeSet && (
        <div className="card p-5 md:p-6 space-y-4 animate-fadeUp" dir={isRtlLanguage(activeSet.language) ? 'rtl' : 'ltr'}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base">{activeSet.title}</h3>
              <p className="text-xs text-ink-muted">
                {activeSet.subject} · {activeSet.difficulty} · {knownCount}/{totalCount} mastered
                {weakCount > 0 ? ` · ${weakCount} need practice` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className={`btn text-xs !px-3 !py-1.5 ${weakOnly ? 'bg-warning-500 text-white' : 'btn-ghost'}`}
                onClick={() => {
                  setWeakOnly(v => !v);
                  setCursor(0);
                  setFlipped(false);
                }}
              >
                <Flame size={13} /> {weakOnly ? 'All Cards' : `Practice Weak (${activeSet.cards.filter(c => c.mastery !== 'known').length})`}
              </button>
              <button type="button" className="btn-ghost text-xs !px-3 !py-1.5" onClick={shuffleDeck}>
                <Shuffle size={13} /> Shuffle
              </button>
              <button type="button" className="btn-ghost text-xs !px-3 !py-1.5" onClick={restartSession}>
                <RotateCcw size={13} /> Restart
              </button>
            </div>
          </div>

          <Progress value={masteryPct} tone={masteryPct >= 80 ? 'success' : 'violet'} showLabel />

          {currentCard ? (
            <>
              <div className="relative" style={{ perspective: '1200px' }}>
                <button
                  type="button"
                  onClick={() => setFlipped(f => !f)}
                  className="w-full text-center rounded-2xl border-2 border-primary-300/35 bg-gradient-to-br from-primary-500/15 to-primary-700/10 hover:border-primary-300 p-8 md:p-10 min-h-[220px] flex flex-col items-center justify-center transition-all duration-300"
                >
                  <div className="flex items-center gap-2 mb-3">
                    <span className="chip bg-primary-500/20 text-primary-300 border border-primary-300/30 text-[10px]">
                      {currentCard.type}
                    </span>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      {flipped ? 'Answer' : 'Prompt'} · {safeCursor + 1}/{orderedCards.length}
                    </span>
                  </div>
                  <p className="text-base md:text-lg font-semibold leading-relaxed max-w-2xl text-ink-text">
                    {flipped ? currentCard.back : currentCard.front}
                  </p>
                  <p className="mt-4 text-[11px] text-ink-muted">Click card to flip</p>
                </button>
              </div>

              {currentCard.hint && !flipped && (
                <div className="flex items-center justify-center">
                  {showHint ? (
                    <p className="text-xs text-warning-300 surface-sub px-3 py-1.5">
                      Hint: {currentCard.hint}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowHint(true)}
                      className="text-xs text-ink-muted hover:text-primary-300 flex items-center gap-1"
                    >
                      <HelpCircle size={13} /> Show memory hint
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost !p-2.5"
                  disabled={safeCursor === 0}
                  onClick={() => { setCursor(c => Math.max(0, c - 1)); setFlipped(false); setShowHint(false); }}
                  aria-label="Previous card"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="btn-ghost flex-1 text-xs border-warning-400/30 text-warning-300 hover:bg-warning-500/15"
                  onClick={() => markCard('practice')}
                >
                  Need Practice
                </button>
                <button
                  type="button"
                  className="btn-primary flex-1 text-xs"
                  onClick={() => markCard('known')}
                >
                  <CheckCircle2 size={14} /> Known
                </button>
                <button
                  type="button"
                  className="btn-ghost !p-2.5"
                  disabled={safeCursor >= orderedCards.length - 1}
                  onClick={() => { setCursor(c => Math.min(orderedCards.length - 1, c + 1)); setFlipped(false); setShowHint(false); }}
                  aria-label="Next card"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className="flex gap-1">
                {orderedCards.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Card ${idx + 1}`}
                    onClick={() => { setCursor(idx); setFlipped(false); setShowHint(false); }}
                    className={`h-2 flex-1 rounded-full transition-colors ${
                      c.mastery === 'known'
                        ? 'bg-success-400'
                        : c.mastery === 'practice'
                          ? 'bg-warning-400'
                          : idx === safeCursor
                            ? 'bg-primary-300'
                            : 'bg-primary-300/20'
                    }`}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="surface-sub p-6 text-center space-y-2">
              <p className="text-sm font-bold text-success-300">All cards in this deck are marked Known!</p>
              <button type="button" className="btn-secondary text-xs" onClick={() => setWeakOnly(false)}>
                Show all cards
              </button>
            </div>
          )}

          <div className="pt-3 border-t hairline flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary text-xs !px-3.5 !py-1.5"
              onClick={() => openTool({
                targetTab: 'Teach-Back',
                topic: activeSet.topic,
                subject: activeSet.subject,
                sourceText: activeSet.cards.map(c => `Q: ${c.front}\nA: ${c.back}`).join('\n\n'),
                sourceTitle: activeSet.title,
                language: activeSet.language,
              })}
            >
              <Mic size={13} /> Test with Teach-Back
            </button>
            <button type="button" className="btn-ghost text-xs !px-3.5 !py-1.5" onClick={scheduleSetRevision}>
              <CalendarClock size={13} /> Add to Revision Schedule
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
