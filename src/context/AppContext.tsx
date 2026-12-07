import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChange, loadProfile, createProfile, saveProfile,
  loadActivities, addActivity, loadUserMapProgress, saveUserMapProgress,
  buildDefaultProfile, type StudentProfile, type ActivityRecord,
} from '@/lib/supabase';
import { learningMap, type MapNode, type NodeStatus } from '@/lib/content';
import { isRtlLanguage, translateUi } from '@/lib/i18n';

export type Page =
  | 'dashboard' | 'tutor' | 'map' | 'lab' | 'detective' | 'practice'
  | 'progress' | 'textbooks' | 'tools' | 'settings';

export interface Toast { id: number; text: string; tone: 'success' | 'error' | 'info' }

interface ToastMsg { text: string; tone?: Toast['tone'] }

export type StudyToolTab =
  | 'Smart Summary'
  | 'Flashcards'
  | 'Infographics'
  | 'Teach-Back'
  | 'Revision Scheduler'
  | 'Learning Path'
  | 'Saved Library';

export interface StudyLaunchIntent {
  targetTab?: StudyToolTab;
  topic?: string;
  subject?: string;
  sourceText?: string;
  sourceTitle?: string;
  language?: string;
  autoGenerate?: boolean;
  artifactId?: string;
  practiceQuizParams?: {
    topic: string;
    subject?: string;
    sourceText?: string;
    language?: string;
  };
}

interface Ctx {
  page: Page;
  go: (p: Page, anchor?: string) => void;
  studyIntent: StudyLaunchIntent | null;
  openTool: (intent: StudyLaunchIntent) => void;
  openPracticeFromMaterial: (params: NonNullable<StudyLaunchIntent['practiceQuizParams']>) => void;
  clearStudyIntent: () => void;
  sessionUser: { id: string; email: string };
  profile: StudentProfile;
  updateProfile: (patch: Partial<StudentProfile>) => Promise<void>;
  activities: ActivityRecord[];
  logActivity: (a: { kind: ActivityRecord['kind']; title: string; subject?: string; score?: number }) => Promise<void>;
  activitiesLoading: boolean;
  map: MapNode[];
  setNodeStatus: (id: string, status: NodeStatus) => void;
  mapAnchor: string | null;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  focusMode: boolean;
  toggleFocusMode: () => void;
  playful: boolean;
  t: (en: string, ar: string) => string;
  tr: (key: string, fallback?: string) => string;
  toast: (m: ToastMsg) => void;
  toasts: Toast[];
}

const LOCAL_PROFILE_KEY = 'thinkagain_workspace_profile_v1';

function readCachedProfile(): StudentProfile | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudentProfile> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const defaults = buildDefaultProfile();
    return {
      ...defaults,
      ...parsed,
      subjects: Array.isArray(parsed.subjects) ? parsed.subjects : defaults.subjects,
      language: typeof parsed.language === 'string' && parsed.language.trim() ? parsed.language : defaults.language,
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : defaults.theme,
      focus_mode: typeof parsed.focus_mode === 'boolean' ? parsed.focus_mode : defaults.focus_mode,
    };
  } catch {
    return null;
  }
}

function writeCachedProfile(p: StudentProfile): void {
  try {
    window.localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* ignore quota errors */
  }
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<Page>('dashboard');
  const [sessionUser, setSessionUser] = useState<{ id: string; email: string }>({
    id: 'guest-student',
    email: 'student@thinkagain.local',
  });
  const [profile, setProfile] = useState<StudentProfile>(() => readCachedProfile() ?? buildDefaultProfile());
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(true);
  const [map, setMap] = useState<MapNode[]>(learningMap);
  const [mapAnchor, setMapAnchor] = useState<string | null>(null);
  const [studyIntent, setStudyIntent] = useState<StudyLaunchIntent | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  // Automatic workspace session — persists via HttpOnly cookie without a login screen.
  useEffect(() => {
    const unsub = onAuthStateChange(user => {
      if (user) {
        setSessionUser({ id: user.id, email: user.email ?? 'student@thinkagain.local' });
      }
    });
    return () => unsub();
  }, []);

  // Load workspace profile, activities, and map progress on mount / session resolution.
  useEffect(() => {
    let cancelled = false;
    setActivitiesLoading(true);
    (async () => {
      try {
        const p = await loadProfile(sessionUser.id);
        if (!cancelled) {
          if (p) {
            setProfile(p);
            writeCachedProfile(p);
          } else {
            const cached = readCachedProfile();
            const initial = cached
              ? { ...cached, user_id: sessionUser.id }
              : buildDefaultProfile(sessionUser.id);
            setProfile(initial);
            createProfile(sessionUser.id, sessionUser.email, initial)
              .then(saved => {
                if (!cancelled) {
                  setProfile(saved);
                  writeCachedProfile(saved);
                }
              })
              .catch(() => undefined);
          }
        }
      } catch {
        /* keep cached/default profile */
      }
      try {
        const acts = await loadActivities();
        if (!cancelled) setActivities(acts);
      } catch {
        if (!cancelled) setActivities([]);
      } finally {
        if (!cancelled) setActivitiesLoading(false);
      }
      try {
        const savedMap = await loadUserMapProgress(sessionUser.id);
        if (!cancelled && savedMap.length > 0) {
          const byId = new Map(savedMap.map(m => [m.id, m]));
          setMap(learningMap.map(node => {
            const hit = byId.get(node.id);
            return hit ? { ...node, status: hit.status, mastery: hit.mastery } : node;
          }));
        }
      } catch {
        /* keep default learning map */
      }
    })();
    return () => { cancelled = true; };
  }, [sessionUser]);

  const theme = (profile.theme as 'dark' | 'light') ?? 'dark';
  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    const langCode = profile.language?.trim() || 'en';
    document.documentElement.lang = langCode;
    document.documentElement.dir = isRtlLanguage(langCode) ? 'rtl' : 'ltr';
  }, [theme, profile.language]);

  const toast = useCallback((m: ToastMsg) => {
    const id = ++toastId.current;
    setToasts(t => [...t, { id, text: m.text, tone: m.tone ?? 'info' }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3800);
  }, []);

  const updateProfile = useCallback(async (patch: Partial<StudentProfile>) => {
    setProfile(prev => {
      const next = { ...prev, ...patch, updated_at: new Date().toISOString() };
      writeCachedProfile(next);
      return next;
    });
    try {
      const saved = await saveProfile(sessionUser.id, patch);
      setProfile(saved);
      writeCachedProfile(saved);
    } catch {
      /* local workspace cache stays updated even if remote save is unavailable */
    }
  }, [sessionUser.id]);

  const logActivity = useCallback(async (a: { kind: ActivityRecord['kind']; title: string; subject?: string; score?: number }) => {
    const local: ActivityRecord = {
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      ...a,
      subject: a.subject ?? null,
      score: a.score ?? null,
    };
    setActivities(prev => [local, ...prev]);
    try {
      await addActivity({ ...a, subject: a.subject ?? null, score: a.score ?? null });
    } catch {
      /* local state keeps working even if the write fails */
    }
  }, []);

  const setNodeStatus = useCallback((id: string, status: NodeStatus) => {
    setMap(prev => {
      const next = prev.map(n => {
        if (n.id !== id) return n;
        const mastery = status === 'mastered' ? 90 : status === 'learning' ? 55 : status === 'revision' ? 40 : 0;
        return { ...n, status, mastery };
      });
      saveUserMapProgress(
        sessionUser.id,
        next.map(n => ({ id: n.id, status: n.status, mastery: n.mastery })),
      ).catch(() => undefined);
      return next;
    });
  }, [sessionUser.id]);

  const go = useCallback((p: Page, anchor?: string) => {
    setPage(p);
    setMapAnchor(anchor ? anchor : null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openTool = useCallback((intent: StudyLaunchIntent) => {
    setStudyIntent(intent);
    setPage('tools');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openPracticeFromMaterial = useCallback((params: NonNullable<StudyLaunchIntent['practiceQuizParams']>) => {
    setStudyIntent({ practiceQuizParams: params });
    setPage('practice');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearStudyIntent = useCallback(() => {
    setStudyIntent(null);
  }, []);

  const toggleTheme = useCallback(() => {
    setProfile(p => {
      const nextTheme = p.theme === 'dark' ? 'light' : 'dark';
      const updated = { ...p, theme: nextTheme, updated_at: new Date().toISOString() };
      writeCachedProfile(updated);
      saveProfile(sessionUser.id, { theme: nextTheme }).catch(() => undefined);
      return updated;
    });
  }, [sessionUser.id]);

  const toggleFocusMode = useCallback(() => {
    setProfile(p => {
      const nextFocus = !p.focus_mode;
      const updated = { ...p, focus_mode: nextFocus, updated_at: new Date().toISOString() };
      writeCachedProfile(updated);
      saveProfile(sessionUser.id, { focus_mode: nextFocus }).catch(() => undefined);
      return updated;
    });
  }, [sessionUser.id]);

  const t = useCallback((en: string, ar: string) => (isRtlLanguage(profile.language) ? ar : en), [profile.language]);
  const tr = useCallback((key: string, fallback?: string) => translateUi(key, profile.language, fallback), [profile.language]);

  const value = useMemo<Ctx>(() => ({
    page, go, studyIntent, openTool, openPracticeFromMaterial, clearStudyIntent,
    sessionUser,
    profile, updateProfile,
    activities, logActivity, activitiesLoading,
    map, setNodeStatus, mapAnchor,
    theme, toggleTheme,
    focusMode: profile.focus_mode ?? false,
    toggleFocusMode,
    playful: !(profile.focus_mode ?? false),
    t, tr, toast, toasts,
  }), [page, go, studyIntent, openTool, openPracticeFromMaterial, clearStudyIntent, sessionUser, profile, updateProfile, activities, logActivity, activitiesLoading, map, setNodeStatus, mapAnchor, theme, toggleTheme, toggleFocusMode, t, tr, toast, toasts]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
