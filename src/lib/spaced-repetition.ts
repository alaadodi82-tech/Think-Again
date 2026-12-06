export interface RevisionPerformanceEntry {
  date: string;
  score: number; // 0-100
  notes?: string;
}

export interface RevisionScheduleItem {
  id: string;
  topic: string;
  subject: string;
  completedAt: string;
  lastReviewedAt: string | null;
  nextReviewAt: string; // ISO date string (YYYY-MM-DD or full ISO)
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  lastScore: number;
  status: 'active' | 'completed';
  needsExtraPractice: boolean;
  sourceKind?: string;
  sourceMaterialId?: string;
  history: RevisionPerformanceEntry[];
  created_at: string;
}

export type RevisionBucket = 'overdue' | 'today' | 'upcoming' | 'completed';

export function toLocalDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toLocalDateKey(dt);
}

/**
 * Deterministic SM-2-inspired spaced-repetition scheduler.
 * - Score >= 85 (strong understanding): expands interval cleanly & raises ease factor.
 * - Score 60-84 (partial understanding): shorter interval so topic returns sooner.
 * - Score < 60 (struggled / repeated mistakes): resets interval to 1 day (or today if repeated lapses), flags extra practice.
 */
export function computeNextSchedule(
  item: Pick<RevisionScheduleItem, 'intervalDays' | 'easeFactor' | 'repetitions' | 'lapses'>,
  scorePercent: number,
  todayKey = toLocalDateKey(new Date()),
): {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  nextReviewAt: string;
  needsExtraPractice: boolean;
} {
  const clampedScore = Math.max(0, Math.min(100, Math.round(scorePercent)));
  let ease = item.easeFactor || 2.5;
  let reps = item.repetitions || 0;
  let lapses = item.lapses || 0;
  let interval = item.intervalDays || 1;
  let needsExtraPractice = false;

  if (clampedScore >= 85) {
    reps += 1;
    ease = Math.min(2.8, Number((ease + 0.1).toFixed(2)));
    if (reps === 1) interval = 2;
    else if (reps === 2) interval = 6;
    else interval = Math.min(90, Math.round(interval * ease));
  } else if (clampedScore >= 60) {
    reps = Math.max(1, reps);
    ease = Math.max(1.5, Number((ease - 0.1).toFixed(2)));
    interval = reps <= 1 ? 1 : Math.max(2, Math.min(21, Math.round(interval * 1.2)));
    needsExtraPractice = clampedScore < 72;
  } else {
    // Struggled or answered incorrectly repeatedly: bring back urgently + flag extra practice
    lapses += 1;
    reps = 0;
    ease = Math.max(1.3, Number((ease - 0.25).toFixed(2)));
    interval = lapses >= 2 ? 1 : 1;
    needsExtraPractice = true;
  }

  return {
    intervalDays: interval,
    easeFactor: ease,
    repetitions: reps,
    lapses,
    nextReviewAt: addDaysToDateKey(todayKey, interval),
    needsExtraPractice,
  };
}

export function createInitialScheduleItem(params: {
  topic: string;
  subject: string;
  initialScore?: number;
  sourceKind?: string;
  sourceMaterialId?: string;
}): RevisionScheduleItem {
  const todayKey = toLocalDateKey(new Date());
  const score = params.initialScore ?? 75;
  const calc = computeNextSchedule(
    { intervalDays: 1, easeFactor: 2.5, repetitions: 0, lapses: 0 },
    score,
    todayKey,
  );
  // If student just struggled (<60), schedule for today so it triggers immediate review; otherwise calc.nextReviewAt
  const nextReviewAt = score < 60 ? todayKey : calc.nextReviewAt;
  const nowIso = new Date().toISOString();

  return {
    id: crypto.randomUUID(),
    topic: params.topic.trim(),
    subject: params.subject.trim() || 'General Studies',
    completedAt: todayKey,
    lastReviewedAt: null,
    nextReviewAt,
    intervalDays: calc.intervalDays,
    easeFactor: calc.easeFactor,
    repetitions: calc.repetitions,
    lapses: calc.lapses,
    lastScore: score,
    status: 'active',
    needsExtraPractice: calc.needsExtraPractice,
    sourceKind: params.sourceKind,
    sourceMaterialId: params.sourceMaterialId,
    history: [{ date: todayKey, score, notes: 'Added to revision schedule' }],
    created_at: nowIso,
  };
}

export function classifyRevisionItem(item: RevisionScheduleItem, todayKey = toLocalDateKey(new Date())): RevisionBucket {
  if (item.status === 'completed') return 'completed';
  const dueKey = item.nextReviewAt.slice(0, 10);
  if (dueKey < todayKey) return 'overdue';
  if (dueKey === todayKey) return 'today';
  return 'upcoming';
}
