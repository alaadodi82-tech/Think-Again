import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChange, loadProfile, createProfile, saveProfile, loadActivities, addActivity,
  signOut as supabaseSignOut, type StudentProfile, type ActivityRecord,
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
  sessionUser: { id: string; email: string } | null;
  authLoading: boolean;
  signOut: () => Promise<void>;
  profile: StudentProfile | null;
  profileLoading: boolean;
  saveOnboarding: (data: OnboardingData) => Promise<void>;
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

export interface OnboardingData {
  nickname: string;
  age: number;
  grade: string;
  country: string;
  curriculum: string;
  subjects: string[];
  language: string;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<Page>('dashboard');
  const [sessionUser, setSessionUser] = useState<{ id: string; email: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(true);
  const [map, setMap] = useState<MapNode[]>(learningMap);
  const [mapAnchor, setMapAnchor] = useState<string | null>(null);
  const [studyIntent, setStudyIntent] = useState<StudyLaunchIntent | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  // Real auth session — survives refresh (Supabase persists the session).
  useEffect(() => {
    const unsub = onAuthStateChange(user => {
      setSessionUser(user ? { id: user.id, email: user.email ?? '' } : null);
      setAuthLoading(false);
      if (!user) {
        setProfile(null);
        setProfileLoading(false);
        setActivities([]);
        setActivitiesLoading(false);
      }
    });
    return unsub;
  }, []);

  // Load per-user data whenever the signed-in user changes.
  useEffect(() => {
    if (!sessionUser) return;
    setProfileLoading(true);
    setActivitiesLoading(true);
    (async () => {
      try {
        const p = await loadProfile(sessionUser.id);
        setProfile(p);
      } catch {
        setProfile(null);
      } finally {
        setProfileLoading(false);
      }
      try {
        const acts = await loadActivities();
        setActivities(acts);
      } catch {
        setActivities([]);
      } finally {
        setActivitiesLoading(false);
      }
    })();
  }, [sessionUser]);

  const theme = (profile?.theme as 'dark' | 'light') ?? 'dark';
  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    const langCode = profile?.language?.trim() || 'en';
    document.documentElement.lang = langCode;
    document.documentElement.dir = isRtlLanguage(langCode) ? 'rtl' : 'ltr';
  }, [theme, profile?.language]);

  const toast = useCallback((m: ToastMsg) => {
    const id = ++toastId.current;
    setToasts(t => [...t, { id, text: m.text, tone: m.tone ?? 'info' }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3800);
  }, []);

  const saveOnboarding = useCallback(async (data: OnboardingData) => {
    if (!sessionUser) throw new Error('You must be signed in');
    const saved = await createProfile(sessionUser.id, sessionUser.email, {
      nickname: data.nickname,
      age: data.age,
      grade: data.grade,
      country: data.country,
      curriculum: data.curriculum,
      subjects: data.subjects,
      language: data.language,
    });
    setProfile(saved);
  }, [sessionUser]);

  const updateProfile = useCallback(async (patch: Partial<StudentProfile>) => {
    if (!sessionUser || !profile) return;
    setProfile(p => (p ? { ...p, ...patch } : p));
    try {
      const saved = await saveProfile(sessionUser.id, patch);
      setProfile(saved);
    } catch {
      toast({ text: 'Could not save your change', tone: 'error' });
    }
  }, [sessionUser, profile, toast]);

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
    setMap(prev => prev.map(n => {
      if (n.id !== id) return n;
      const mastery = status === 'mastered' ? 90 : status === 'learning' ? 55 : status === 'revision' ? 40 : 0;
      return { ...n, status, mastery };
    }));
  }, []);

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

  const signOut = useCallback(async () => {
    await supabaseSignOut();
    setProfile(null);
    setActivities([]);
    setPage('dashboard');
  }, []);

  const toggleTheme = useCallback(() => {
    setProfile(p => {
      if (!p) return p;
      const next = p.theme === 'dark' ? 'light' : 'dark';
      saveProfile(sessionUser!.id, { theme: next }).catch(() => undefined);
      return { ...p, theme: next };
    });
  }, [sessionUser]);

  const toggleFocusMode = useCallback(() => {
    setProfile(p => {
      if (!p) return p;
      saveProfile(sessionUser!.id, { focus_mode: !p.focus_mode }).catch(() => undefined);
      return { ...p, focus_mode: !p.focus_mode };
    });
  }, [sessionUser]);

  const t = useCallback((en: string, ar: string) => (isRtlLanguage(profile?.language) ? ar : en), [profile?.language]);
  const tr = useCallback((key: string, fallback?: string) => translateUi(key, profile?.language, fallback), [profile?.language]);

  const value = useMemo<Ctx>(() => ({
    page, go, studyIntent, openTool, openPracticeFromMaterial, clearStudyIntent,
    sessionUser, authLoading, signOut,
    profile, profileLoading, saveOnboarding, updateProfile,
    activities, logActivity, activitiesLoading,
    map, setNodeStatus, mapAnchor,
    theme, toggleTheme,
    focusMode: profile?.focus_mode ?? false,
    toggleFocusMode,
    playful: !(profile?.focus_mode ?? false),
    t, tr, toast, toasts,
  }), [page, go, studyIntent, openTool, openPracticeFromMaterial, clearStudyIntent, sessionUser, authLoading, signOut, profile, profileLoading, saveOnboarding, updateProfile, activities, logActivity, activitiesLoading, map, setNodeStatus, mapAnchor, theme, toggleTheme, toggleFocusMode, t, tr, toast, toasts]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
