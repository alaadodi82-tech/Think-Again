import { getSessionUser, loadGeneratedMaps, saveGeneratedMap, deleteGeneratedMap } from '@/lib/supabase';
import type { RevisionScheduleItem } from '@/lib/spaced-repetition';

export type StudyArtifactKind =
  | 'summary'
  | 'flashcards'
  | 'infographic'
  | 'teachback'
  | 'revision'
  | 'learning-path';

export interface SavedSummaryArtifact {
  id: string;
  kind: 'summary';
  title: string;
  topic: string;
  subject: string;
  language: string;
  length: 'Short' | 'Medium' | 'Detailed';
  introduction: string;
  sections: { heading: string; subheading?: string; bodyMarkdown: string; keyPoints: string[] }[];
  definitions: { term: string; definition: string }[];
  formulas: { label: string; expression: string; note: string }[];
  comparisons: { itemA: string; itemB: string; difference: string }[];
  examples: string[];
  highlights: string[];
  keyTakeaways: string[];
  fullMarkdown: string;
  sourceName?: string;
  created_at: string;
}

export interface FlashcardItem {
  id: string;
  type: string;
  front: string;
  back: string;
  hint?: string;
  mastery?: 'new' | 'known' | 'practice';
  missCount?: number;
}

export interface SavedFlashcardArtifact {
  id: string;
  kind: 'flashcards';
  title: string;
  topic: string;
  subject: string;
  language: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  cards: FlashcardItem[];
  created_at: string;
}

export type InfographicLayout =
  | 'timeline'
  | 'cycle'
  | 'comparison'
  | 'classification'
  | 'cause-effect'
  | 'hierarchy';

export interface InfographicNode {
  id: string;
  badge: string;
  title: string;
  detail: string;
  metric?: string;
  iconKind?: string;
  group?: string;
  parentId?: string;
}

export interface SavedInfographicArtifact {
  id: string;
  kind: 'infographic';
  title: string;
  subtitle: string;
  topic: string;
  subject: string;
  language: string;
  layout: InfographicLayout;
  centerLabel: string;
  nodes: InfographicNode[];
  connections: { from: string; to: string; label?: string }[];
  formulasOrRules: string[];
  takeaway: string;
  created_at: string;
}

export interface TeachBackAttempt {
  id: string;
  timestamp: string;
  explanation: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  scores: {
    accuracy: number;
    clarity: number;
    terminology: number;
    completeness: number;
  };
  understoodCorrectly: string[];
  needsImprovement: string[];
  missingConcepts: string[];
  misconceptions: { claim: string; correction: string; explanation: string }[];
  correctedExplanation: string;
  followUpQuestion: { question: string; difficulty: string; hint: string };
}

export interface SavedTeachBackArtifact {
  id: string;
  kind: 'teachback';
  topic: string;
  subject: string;
  language: string;
  attempts: TeachBackAttempt[];
  created_at: string;
}

export interface LearningPathStage {
  id: string;
  tier: string;
  title: string;
  explanation: string;
  objectives: string[];
  activities: {
    label: string;
    target: 'tutor' | 'summary' | 'flashcards' | 'infographic' | 'teachback' | 'practice';
  }[];
  practiceQuestions: {
    id: string;
    prompt: string;
    options?: string[];
    answer: string;
    explanation: string;
  }[];
  completed?: boolean;
  lastScore?: number;
  adaptiveNote?: string;
}

export interface SavedLearningPathArtifact {
  id: string;
  kind: 'learning-path';
  title: string;
  topic: string;
  subject: string;
  language: string;
  currentKnowledge?: string;
  recommendedNextTopic?: string;
  stages: LearningPathStage[];
  created_at: string;
}

export type AnySavedArtifact =
  | SavedSummaryArtifact
  | SavedFlashcardArtifact
  | SavedInfographicArtifact
  | SavedTeachBackArtifact
  | SavedLearningPathArtifact;

const STORAGE_PREFIX = 'thinkagain_study_artifacts_v1';
const REVISION_PREFIX = 'thinkagain_revision_schedule_v1';

async function currentUid(): Promise<string> {
  const user = await getSessionUser().catch(() => null);
  return user?.id ?? 'local-user';
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key: string, val: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* ignore storage quota errors */
  }
}

const MODE_PREFIX = 'study-tool:';

export async function loadStudyArtifacts(): Promise<AnySavedArtifact[]> {
  const uid = await currentUid();
  const local = readLocal<AnySavedArtifact[]>(`${STORAGE_PREFIX}_${uid}`, []);
  try {
    const remote = await loadGeneratedMaps();
    const remoteArtifacts: AnySavedArtifact[] = [];
    for (const row of remote) {
      if (!row.mode.startsWith(MODE_PREFIX)) continue;
      const p = row.payload as AnySavedArtifact | null;
      if (p && typeof p === 'object' && 'kind' in p) {
        remoteArtifacts.push({ ...p, id: p.id || row.id, created_at: p.created_at || row.created_at });
      }
    }
    const merged = new Map<string, AnySavedArtifact>();
    for (const item of [...remoteArtifacts, ...local]) {
      if (!merged.has(item.id)) merged.set(item.id, item);
    }
    const list = Array.from(merged.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    writeLocal(`${STORAGE_PREFIX}_${uid}`, list.slice(0, 60));
    return list;
  } catch {
    return local;
  }
}

export async function saveStudyArtifact<T extends AnySavedArtifact>(
  artifact: T,
  meta?: { grade?: string; curriculum?: string },
): Promise<T> {
  const uid = await currentUid();
  const key = `${STORAGE_PREFIX}_${uid}`;
  const current = readLocal<AnySavedArtifact[]>(key, []);
  const next = [artifact, ...current.filter(x => x.id !== artifact.id)].slice(0, 60);
  writeLocal(key, next);

  // Also persist remotely in generated_maps (owner-scoped RLS)
  try {
    const existingRemote = await loadGeneratedMaps();
    for (const row of existingRemote) {
      if (!row.mode.startsWith(MODE_PREFIX)) continue;
      const p = row.payload as { id?: string } | null;
      if (p?.id === artifact.id) {
        await deleteGeneratedMap(row.id).catch(() => undefined);
      }
    }
    await saveGeneratedMap(
      artifact.topic,
      `${MODE_PREFIX}${artifact.kind}`,
      meta?.grade ?? '',
      meta?.curriculum ?? '',
      artifact,
    );
  } catch {
    /* local cache already persisted */
  }
  return artifact;
}

export async function deleteStudyArtifact(id: string): Promise<void> {
  const uid = await currentUid();
  const key = `${STORAGE_PREFIX}_${uid}`;
  const current = readLocal<AnySavedArtifact[]>(key, []).filter(x => x.id !== id);
  writeLocal(key, current);

  try {
    const existingRemote = await loadGeneratedMaps();
    for (const row of existingRemote) {
      if (!row.mode.startsWith(MODE_PREFIX)) continue;
      const p = row.payload as { id?: string } | null;
      if (p?.id === id || row.id === id) {
        await deleteGeneratedMap(row.id).catch(() => undefined);
      }
    }
  } catch {
    /* ignore */
  }
}

/* --------------------- Revision Schedule Persistence --------------------- */

export async function loadRevisionSchedule(): Promise<RevisionScheduleItem[]> {
  const uid = await currentUid();
  const local = readLocal<RevisionScheduleItem[]>(`${REVISION_PREFIX}_${uid}`, []);
  try {
    const remote = await loadGeneratedMaps();
    const row = remote.find(r => r.mode === `${MODE_PREFIX}revision-schedule`);
    const remoteList = Array.isArray(row?.payload) ? (row.payload as RevisionScheduleItem[]) : [];
    if (remoteList.length > 0 && local.length === 0) {
      writeLocal(`${REVISION_PREFIX}_${uid}`, remoteList);
      return remoteList;
    }
    // Prefer whichever has more recent updates
    const merged = new Map<string, RevisionScheduleItem>();
    for (const item of [...local, ...remoteList]) {
      const prev = merged.get(item.id);
      if (!prev || (item.history?.length ?? 0) >= (prev.history?.length ?? 0)) {
        merged.set(item.id, item);
      }
    }
    const list = Array.from(merged.values()).sort(
      (a, b) => a.nextReviewAt.localeCompare(b.nextReviewAt),
    );
    writeLocal(`${REVISION_PREFIX}_${uid}`, list);
    return list;
  } catch {
    return local;
  }
}

export async function persistRevisionSchedule(items: RevisionScheduleItem[]): Promise<RevisionScheduleItem[]> {
  const uid = await currentUid();
  writeLocal(`${REVISION_PREFIX}_${uid}`, items);
  try {
    const remote = await loadGeneratedMaps();
    for (const row of remote) {
      if (row.mode === `${MODE_PREFIX}revision-schedule`) {
        await deleteGeneratedMap(row.id).catch(() => undefined);
      }
    }
    await saveGeneratedMap('Revision Schedule', `${MODE_PREFIX}revision-schedule`, '', '', items);
  } catch {
    /* local cache already persisted */
  }
  return items;
}
