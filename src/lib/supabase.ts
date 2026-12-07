import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function makeClient(): SupabaseClient | null {
  if (!url || !anonKey) return null;
  try {
    return createClient(url, anonKey);
  } catch {
    return null;
  }
}

export const supabase = makeClient();

export interface StudentProfile {
  id: string;
  user_id: string;
  full_name: string;
  nickname: string;
  age: number;
  grade: string;
  country: string;
  curriculum: string;
  subjects: string[];
  language: string;
  focus_mode: boolean;
  theme: string;
  email_notifications: boolean;
  product_updates: boolean;
  avatar_color: string;
  created_at: string;
  updated_at: string;
}

export interface ActivityRecord {
  id: string;
  kind: 'lesson' | 'quiz' | 'experiment' | 'detective' | 'teachback' | 'revision' | 'achievement';
  title: string;
  subject: string | null;
  score: number | null;
  created_at: string;
}

export interface MapProgressItem {
  id: string;
  status: 'locked' | 'learning' | 'mastered' | 'revision';
  mastery: number;
}

export interface AuthCapabilities {
  backend: 'supabase' | 'server';
  googleConfigured: boolean;
  resetEmailConfigured: boolean;
}

export function buildDefaultProfile(userId = 'guest-student'): StudentProfile {
  const now = new Date().toISOString();
  return {
    id: 'default-profile',
    user_id: userId,
    full_name: 'Student',
    nickname: 'Student',
    age: 14,
    grade: 'Grade 9',
    country: 'Saudi Arabia',
    curriculum: 'British Curriculum / IGCSE',
    subjects: ['Physics', 'Biology', 'Chemistry', 'Mathematics'],
    language: 'en',
    focus_mode: false,
    theme: 'dark',
    email_notifications: true,
    product_updates: false,
    avatar_color: 'violet',
    created_at: now,
    updated_at: now,
  };
}

export function requireDb(): SupabaseClient {
  if (!supabase) throw new Error('Supabase backend is not configured in this environment');
  return supabase;
}

/* --------------------- Express backend client helpers --------------------- */

interface BackendUser {
  id: string;
  email: string;
  fullName?: string;
  provider?: 'email' | 'google' | 'both';
  emailVerified?: boolean;
  hasPassword?: boolean;
  createdAt?: string;
}

function toAppUser(u: BackendUser): User {
  return {
    id: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email,
    email_confirmed_at: u.emailVerified !== false ? new Date().toISOString() : undefined,
    app_metadata: { provider: u.provider ?? 'email' },
    user_metadata: {
      full_name: u.fullName ?? u.email.split('@')[0],
      has_password: u.hasPassword ?? true,
    },
    created_at: u.createdAt ?? new Date().toISOString(),
  } as User;
}

const GUEST_USER = toAppUser({
  id: 'guest-student',
  email: 'student@thinkagain.local',
  fullName: 'Student',
  provider: 'email',
  hasPassword: false,
});

const authListeners = new Set<(user: User | null) => void>();
let cachedSessionUser: User | null | undefined;
let lastCapabilities: AuthCapabilities = {
  backend: supabase ? 'supabase' : 'server',
  googleConfigured: Boolean(supabase),
  resetEmailConfigured: Boolean(supabase),
};

function notifyAuthListeners(user: User | null): void {
  cachedSessionUser = user;
  authListeners.forEach(cb => cb(user));
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('X-Requested-With', 'ThinkAgain');
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers,
  });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(res.ok ? 'Invalid response from server.' : `Request failed (${res.status}).`);
    }
  }
  if (!res.ok) {
    const msg = typeof parsed.error === 'string' && parsed.error.trim()
      ? parsed.error
      : `Request failed (${res.status}).`;
    throw new Error(msg);
  }
  return parsed as T;
}

/* ------------------------------ auth ------------------------------ */

export async function getAuthCapabilities(): Promise<AuthCapabilities> {
  if (supabase) {
    lastCapabilities = { backend: 'supabase', googleConfigured: true, resetEmailConfigured: true };
    return lastCapabilities;
  }
  try {
    const data = await apiJson<{ user: BackendUser | null; googleConfigured?: boolean; resetEmailConfigured?: boolean }>('/api/auth/session');
    lastCapabilities = {
      backend: 'server',
      googleConfigured: Boolean(data.googleConfigured),
      resetEmailConfigured: Boolean(data.resetEmailConfigured),
    };
    notifyAuthListeners(data.user ? toAppUser(data.user) : GUEST_USER);
  } catch {
    /* keep last capabilities */
  }
  return lastCapabilities;
}

export async function getSessionUser(): Promise<User | null> {
  if (!supabase) {
    try {
      const data = await apiJson<{ user: BackendUser | null; googleConfigured?: boolean; resetEmailConfigured?: boolean }>('/api/auth/session');
      lastCapabilities = {
        backend: 'server',
        googleConfigured: Boolean(data.googleConfigured),
        resetEmailConfigured: Boolean(data.resetEmailConfigured),
      };
      const user = data.user ? toAppUser(data.user) : GUEST_USER;
      cachedSessionUser = user;
      return user;
    } catch {
      return cachedSessionUser ?? GUEST_USER;
    }
  }
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? GUEST_USER;
}

export function onAuthStateChange(cb: (user: User | null) => void): () => void {
  if (!supabase) {
    authListeners.add(cb);
    getSessionUser().then(user => {
      if (authListeners.has(cb)) cb(user ?? GUEST_USER);
    });
    return () => { authListeners.delete(cb); };
  }
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    cb(session?.user ?? GUEST_USER);
  });
  getSessionUser().then(cb);
  return () => data.subscription.unsubscribe();
}

export async function signUpEmail(email: string, password: string, fullName?: string): Promise<{ user: User; needsConfirmation: boolean }> {
  if (!supabase) {
    const res = await apiJson<{ user: BackendUser; needsConfirmation?: boolean }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password, fullName: fullName?.trim() }),
    });
    const user = toAppUser(res.user);
    notifyAuthListeners(user);
    return { user, needsConfirmation: Boolean(res.needsConfirmation) };
  }
  const { data, error } = await requireDb().auth.signUp({
    email,
    password,
    options: fullName ? { data: { full_name: fullName } } : undefined,
  });
  if (error) {
    if (/already registered/i.test(error.message)) throw new Error('This email already has an account — log in instead.');
    if (/invalid email/i.test(error.message)) throw new Error('That email address does not look valid. Check it and try again.');
    if (/password/i.test(error.message) && /short|weak|length/i.test(error.message)) throw new Error('Your password is too weak — use at least 6 characters, ideally with letters and numbers.');
    throw new Error(error.message);
  }
  if (!data.user) throw new Error('Sign-up did not return an account. Try again.');
  return { user: data.user, needsConfirmation: !data.session };
}

export async function resendConfirmationEmail(email: string): Promise<void> {
  if (!supabase) return;
  const { error } = await requireDb().auth.resend({ type: 'signup', email });
  if (error) {
    if (/too many|rate/i.test(error.message)) throw new Error('A confirmation email was just sent. Wait a minute before requesting another.');
    throw new Error(error.message);
  }
}

export async function signInEmail(email: string, password: string): Promise<User> {
  if (!supabase) {
    const res = await apiJson<{ user: BackendUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const user = toAppUser(res.user);
    notifyAuthListeners(user);
    return user;
  }
  const { data, error } = await requireDb().auth.signInWithPassword({ email, password });
  if (error) {
    if (/invalid login credentials/i.test(error.message)) throw new Error('Wrong email or password. Check them and try again.');
    if (/not confirmed/i.test(error.message)) throw new Error('This account has not been confirmed yet.');
    throw new Error(error.message);
  }
  return data.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  if (!supabase) {
    await apiJson<{ sent: boolean }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim() }),
    });
    return;
  }
  const { error } = await requireDb().auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  });
  if (error) throw new Error(error.message);
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<User | null> {
  if (!supabase) {
    const res = await apiJson<{ ok: boolean; user: BackendUser }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
    const user = toAppUser(res.user);
    notifyAuthListeners(user);
    return user;
  }
  const { data, error } = await requireDb().auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
  return data.user;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  if (!supabase) {
    const res = await apiJson<{ ok: boolean; user: BackendUser }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    notifyAuthListeners(toAppUser(res.user));
    return;
  }
  const { error } = await requireDb().auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
}

export async function signOut(): Promise<void> {
  if (!supabase) {
    await apiJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    notifyAuthListeners(null);
    return;
  }
  await supabase.auth.signOut();
}

export async function signInWithGoogle(): Promise<void> {
  if (!supabase) {
    const { url: authUrl } = await apiJson<{ url: string }>(
      `/api/auth/google/url?origin=${encodeURIComponent(window.location.origin)}`,
    );

    const width = 540;
    const height = 660;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

    const popup = window.open(
      authUrl,
      'thinkagain_google_auth',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`,
    );
    if (!popup) {
      throw new Error('Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.');
    }

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        window.removeEventListener('message', onMessage);
        window.clearInterval(pollTimer);
      };

      const pollTimer = window.setInterval(() => {
        if (popup.closed && !settled) {
          settled = true;
          cleanup();
          reject(new Error('Google sign-in was cancelled. You can try again or log in with email and password.'));
        }
      }, 400);

      const onMessage = async (event: MessageEvent) => {
        const origin = event.origin || '';
        const allowedOrigin =
          origin === window.location.origin ||
          origin.endsWith('.run.app') ||
          origin.includes('localhost') ||
          origin.includes('127.0.0.1');
        if (!allowedOrigin) return;

        const data = event.data as { type?: string; exchangeCode?: string; error?: string } | null;
        if (!data || typeof data !== 'object') return;

        if (data.type === 'THINKAGAIN_GOOGLE_AUTH_ERROR') {
          settled = true;
          cleanup();
          reject(new Error(data.error || 'Google sign-in failed.'));
          return;
        }

        if (data.type === 'THINKAGAIN_GOOGLE_AUTH' && data.exchangeCode) {
          settled = true;
          cleanup();
          try {
            const res = await apiJson<{ user: BackendUser }>('/api/auth/google/claim', {
              method: 'POST',
              body: JSON.stringify({ exchangeCode: data.exchangeCode }),
            });
            notifyAuthListeners(toAppUser(res.user));
            resolve();
          } catch (err) {
            reject(err instanceof Error ? err : new Error('Could not complete Google sign-in.'));
          }
        }
      };

      window.addEventListener('message', onMessage);
    });
    return;
  }

  const db = requireDb();

  const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();

  if (inFrame) {
    let topOrigin = window.location.origin;
    try { topOrigin = window.top?.location.origin ?? topOrigin; } catch { /* cross-origin top; keep own origin */ }
    const { data, error } = await db.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: topOrigin, skipBrowserRedirect: true },
    });
    if (error) throw mapGoogleError(error.message);
    if (!data?.url) throw new Error('Could not start Google sign-in. Please try again.');
    const win = window.open(data.url, '_blank', 'noopener');
    if (!win) throw new Error('Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.');
    return;
  }

  const { error } = await db.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  if (error) throw mapGoogleError(error.message);
}

function mapGoogleError(message: string): Error {
  if (/already|exists|associated/i.test(message)) {
    return new Error('This email already has a ThinkAgain account with a password. Log in with your email and password instead — your progress stays with the same account.');
  }
  if (/provider|unsupported|disabled|400|invalid/i.test(message)) {
    return new Error('Google sign-in needs OAuth configuration in the project authentication settings. Please configure Google OAuth or log in with email and password.');
  }
  if (/failed to fetch|network|fetch/i.test(message)) {
    return new Error('Could not reach the authentication server. Check your internet connection and try again.');
  }
  return new Error(message);
}

/* --------------------------- profile (per user) --------------------------- */

export async function loadProfile(userId: string): Promise<StudentProfile | null> {
  if (!supabase) {
    const res = await apiJson<{ profile: StudentProfile | null }>('/api/user/profile');
    return res.profile;
  }
  const { data, error } = await requireDb()
    .from('thinkagain_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error('Could not load your profile');
  return (data as StudentProfile) ?? null;
}

export async function createProfile(userId: string, email: string, data: Partial<StudentProfile>): Promise<StudentProfile> {
  const row = {
    user_id: userId,
    full_name: data.nickname ?? data.full_name ?? email.split('@')[0],
    nickname: data.nickname ?? data.full_name ?? email.split('@')[0],
    age: data.age ?? 14,
    grade: data.grade ?? 'Grade 9',
    country: data.country ?? 'Saudi Arabia',
    curriculum: data.curriculum ?? 'British Curriculum / IGCSE',
    subjects: data.subjects ?? ['Physics', 'Biology'],
    language: data.language ?? 'en',
    focus_mode: data.focus_mode ?? false,
    theme: data.theme ?? 'dark',
    email_notifications: true,
    product_updates: false,
    avatar_color: 'violet',
  };
  if (!supabase) {
    const res = await apiJson<{ profile: StudentProfile }>('/api/user/profile', {
      method: 'POST',
      body: JSON.stringify(row),
    });
    return res.profile;
  }
  const { data: saved, error } = await requireDb()
    .from('thinkagain_profiles')
    .upsert(row, { onConflict: 'user_id' })
    .select()
    .single();
  if (error) throw new Error(`Could not create your profile: ${error.message}`);
  return saved as StudentProfile;
}

export async function saveProfile(userId: string, patch: Partial<StudentProfile>): Promise<StudentProfile> {
  if (!supabase) {
    const res = await apiJson<{ profile: StudentProfile }>('/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return res.profile;
  }
  const { data, error } = await requireDb()
    .from('thinkagain_profiles')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .select()
    .single();
  if (error) throw new Error('Could not save your changes');
  return data as StudentProfile;
}

/* --------------------------- activities (per user) --------------------------- */

export async function loadActivities(): Promise<ActivityRecord[]> {
  if (!supabase) {
    const res = await apiJson<{ activities: ActivityRecord[] }>('/api/user/activities');
    return res.activities ?? [];
  }
  const { data, error } = await requireDb()
    .from('thinkagain_activities')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error('Could not load your activity');
  return (data ?? []) as ActivityRecord[];
}

export async function addActivity(a: Omit<ActivityRecord, 'id' | 'created_at'>): Promise<void> {
  if (!supabase) {
    await apiJson<{ activity: ActivityRecord }>('/api/user/activities', {
      method: 'POST',
      body: JSON.stringify(a),
    });
    return;
  }
  const { error } = await requireDb().from('thinkagain_activities').insert(a);
  if (error) throw new Error('Could not record your activity');
}

/* --------------------- learning map progress (per user) --------------------- */

export async function loadUserMapProgress(userId: string): Promise<MapProgressItem[]> {
  if (!supabase) {
    const res = await apiJson<{ items: MapProgressItem[] }>('/api/user/map-progress');
    return res.items ?? [];
  }
  const rows = await loadGeneratedMaps();
  const row = rows.find(r => r.mode === 'core-map-progress');
  if (row && Array.isArray(row.payload)) {
    return row.payload as MapProgressItem[];
  }
  try {
    const raw = window.localStorage.getItem(`thinkagain_map_progress_${userId}`);
    return raw ? (JSON.parse(raw) as MapProgressItem[]) : [];
  } catch {
    return [];
  }
}

export async function saveUserMapProgress(userId: string, items: MapProgressItem[]): Promise<void> {
  if (!supabase) {
    await apiJson<{ items: MapProgressItem[] }>('/api/user/map-progress', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
    return;
  }
  try {
    window.localStorage.setItem(`thinkagain_map_progress_${userId}`, JSON.stringify(items));
  } catch {
    /* ignore */
  }
}

/* ------------------- generated artifacts (per user) ------------------- */

export interface SavedMap {
  id: string; topic: string; mode: string; grade: string; curriculum: string;
  payload: unknown; created_at: string;
}
export interface SavedExperiment {
  id: string; topic: string; subject: string; difficulty: string;
  grade: string; curriculum: string; payload: unknown; created_at: string;
}

export async function saveGeneratedMap(topic: string, mode: string, grade: string, curriculum: string, payload: unknown): Promise<SavedMap | null> {
  if (!supabase) {
    const res = await apiJson<{ item: SavedMap }>('/api/user/maps', {
      method: 'POST',
      body: JSON.stringify({ topic, mode, grade, curriculum, payload }),
    });
    return res.item;
  }
  const { data, error } = await requireDb()
    .from('generated_maps')
    .insert({ topic, mode, grade, curriculum, payload })
    .select()
    .single();
  if (error) return null;
  return data as SavedMap;
}

export async function loadGeneratedMaps(): Promise<SavedMap[]> {
  if (!supabase) {
    const res = await apiJson<{ items: SavedMap[] }>('/api/user/maps');
    return res.items ?? [];
  }
  const { data, error } = await requireDb()
    .from('generated_maps').select('*').order('created_at', { ascending: false }).limit(20);
  if (error) return [];
  return (data ?? []) as SavedMap[];
}

export async function deleteGeneratedMap(id: string): Promise<void> {
  if (!supabase) {
    await apiJson<{ ok: boolean }>(`/api/user/maps/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return;
  }
  await requireDb().from('generated_maps').delete().eq('id', id);
}

export async function saveGeneratedExperiment(topic: string, subject: string, difficulty: string, grade: string, curriculum: string, payload: unknown): Promise<SavedExperiment | null> {
  if (!supabase) {
    const res = await apiJson<{ item: SavedExperiment }>('/api/user/experiments', {
      method: 'POST',
      body: JSON.stringify({ topic, subject, difficulty, grade, curriculum, payload }),
    });
    return res.item;
  }
  const { data, error } = await requireDb()
    .from('generated_experiments')
    .insert({ topic, subject, difficulty, grade, curriculum, payload })
    .select()
    .single();
  if (error) return null;
  return data as SavedExperiment;
}

export async function loadGeneratedExperiments(): Promise<SavedExperiment[]> {
  if (!supabase) {
    const res = await apiJson<{ items: SavedExperiment[] }>('/api/user/experiments');
    return res.items ?? [];
  }
  const { data, error } = await requireDb()
    .from('generated_experiments').select('*').order('created_at', { ascending: false }).limit(20);
  if (error) return [];
  return (data ?? []) as SavedExperiment[];
}

/* ------------------------ document chunks (per user) ------------------------ */

export interface DocChunk {
  id: string;
  textbook_id: string;
  chunk_index: number;
  page_start: number;
  page_end: number;
  chapter: string | null;
  content: string;
}

export async function saveChunks(
  textbookId: string,
  chunks: Omit<DocChunk, 'id'>[],
  opts?: { append?: boolean },
): Promise<void> {
  if (!chunks.length) return;
  if (!supabase) {
    await apiJson<{ ok: boolean }>(`/api/user/textbooks/${encodeURIComponent(textbookId)}/chunks`, {
      method: 'PUT',
      body: JSON.stringify({ chunks, append: Boolean(opts?.append) }),
    });
    return;
  }
  const { error } = await requireDb().from('doc_chunks').insert(chunks);
  if (error) throw new Error(`Could not index the document text: ${error.message}`);
}

export async function loadChunks(textbookId: string): Promise<DocChunk[]> {
  if (!supabase) {
    const res = await apiJson<{ items: DocChunk[] }>(`/api/user/textbooks/${encodeURIComponent(textbookId)}/chunks`);
    return res.items ?? [];
  }
  const { data, error } = await requireDb()
    .from('doc_chunks')
    .select('*')
    .eq('textbook_id', textbookId)
    .order('chunk_index', { ascending: true });
  if (error) throw new Error('Could not load the indexed document text');
  return (data ?? []) as DocChunk[];
}

export async function deleteChunks(textbookId: string): Promise<void> {
  if (!supabase) {
    await apiJson<{ ok: boolean }>(`/api/user/textbooks/${encodeURIComponent(textbookId)}/chunks`, {
      method: 'DELETE',
    });
    return;
  }
  await requireDb().from('doc_chunks').delete().eq('textbook_id', textbookId);
}
