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

export function requireDb(): SupabaseClient {
  if (!supabase) throw new Error('Backend is not configured in this environment');
  return supabase;
}

/* --------------------- local fallback store (no Supabase) --------------------- */

const memStore = new Map<string, string>();
function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memStore.get(key) ?? null;
  } catch {
    return memStore.get(key) ?? null;
  }
}
function lsSet(key: string, val: string): void {
  memStore.set(key, val);
  try {
    window.localStorage.setItem(key, val);
  } catch {
    /* ignore quota errors */
  }
}
function lsJson<T>(key: string, fallback: T): T {
  const raw = lsGet(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface MockAccount {
  id: string;
  email: string;
  password: string;
  fullName?: string;
}

const MOCK_USERS_KEY = 'thinkagain_mock_users';
const MOCK_SESSION_KEY = 'thinkagain_mock_session';
const MOCK_PROFILES_KEY = 'thinkagain_mock_profiles';
const MOCK_CHUNKS_MAP = new Map<string, DocChunk[]>();
const authListeners = new Set<(user: User | null) => void>();

function toMockUser(acc: { id: string; email: string; fullName?: string }): User {
  return {
    id: acc.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: acc.email,
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: 'email' },
    user_metadata: acc.fullName ? { full_name: acc.fullName } : {},
    created_at: new Date().toISOString(),
  } as User;
}

function getMockSession(): User | null {
  const saved = lsJson<{ id: string; email: string; fullName?: string } | null>(MOCK_SESSION_KEY, null);
  return saved ? toMockUser(saved) : null;
}

function setMockSession(acc: { id: string; email: string; fullName?: string } | null): User | null {
  lsSet(MOCK_SESSION_KEY, JSON.stringify(acc));
  const user = acc ? toMockUser(acc) : null;
  authListeners.forEach(cb => cb(user));
  return user;
}

function mockUid(): string {
  return getMockSession()?.id ?? 'local-user';
}

/* ------------------------------ auth ------------------------------ */

export async function getSessionUser(): Promise<User | null> {
  if (!supabase) return getMockSession();
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

export function onAuthStateChange(cb: (user: User | null) => void): () => void {
  if (!supabase) {
    authListeners.add(cb);
    cb(getMockSession());
    return () => { authListeners.delete(cb); };
  }
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    cb(session?.user ?? null);
  });
  getSessionUser().then(cb);
  return () => data.subscription.unsubscribe();
}

export async function signUpEmail(email: string, password: string, fullName?: string): Promise<{ user: User; needsConfirmation: boolean }> {
  if (!supabase) {
    const users = lsJson<Record<string, MockAccount>>(MOCK_USERS_KEY, {});
    const key = email.toLowerCase();
    if (users[key]) throw new Error('This email already has an account — sign in instead.');
    const acc: MockAccount = { id: crypto.randomUUID(), email: key, password, fullName };
    users[key] = acc;
    lsSet(MOCK_USERS_KEY, JSON.stringify(users));
    const user = setMockSession(acc)!;
    return { user, needsConfirmation: false };
  }
  const { data, error } = await requireDb().auth.signUp({
    email,
    password,
    options: fullName ? { data: { full_name: fullName } } : undefined,
  });
  if (error) {
    if (/already registered/i.test(error.message)) throw new Error('This email already has an account — sign in instead.');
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
    const users = lsJson<Record<string, MockAccount>>(MOCK_USERS_KEY, {});
    const key = email.toLowerCase();
    let acc = users[key];
    if (acc && acc.password !== password) {
      throw new Error('Wrong email or password. Check them and try again.');
    }
    if (!acc) {
      acc = { id: crypto.randomUUID(), email: key, password, fullName: key.split('@')[0] };
      users[key] = acc;
      lsSet(MOCK_USERS_KEY, JSON.stringify(users));
    }
    return setMockSession(acc)!;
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
  if (!supabase) return;
  const { error } = await requireDb().auth.resetPasswordForEmail(email);
  if (error) throw new Error(error.message);
}

export async function signOut(): Promise<void> {
  if (!supabase) {
    setMockSession(null);
    return;
  }
  await supabase.auth.signOut();
}

export async function signInWithGoogle(): Promise<void> {
  if (!supabase) {
    setMockSession({
      id: 'local-google-user',
      email: 'student@thinkagain.local',
      fullName: 'Layla',
    });
    return;
  }

  const db = requireDb();

  // Inside an embedded preview frame, Google refuses to render the account-chooser
  // ("refused to connect"). Run the OAuth flow in a separate top-level tab instead.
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
    return new Error('This email already has a ThinkAgain account with a password. Sign in with your email and password instead — your progress stays with the same account.');
  }
  if (/provider|unsupported|disabled|400|invalid/i.test(message)) {
    return new Error('Google sign-in is not available right now — it still needs to be switched on in the project\'s authentication settings. Please sign in with email and password for the moment.');
  }
  if (/failed to fetch|network|fetch/i.test(message)) {
    return new Error('Could not reach the authentication server. Check your internet connection and try again.');
  }
  return new Error(message);
}

/* --------------------------- profile (per user) --------------------------- */

export async function loadProfile(userId: string): Promise<StudentProfile | null> {
  if (!supabase) {
    const map = lsJson<Record<string, StudentProfile>>(MOCK_PROFILES_KEY, {});
    return map[userId] ?? null;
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
    const now = new Date().toISOString();
    const saved: StudentProfile = {
      id: crypto.randomUUID(),
      ...row,
      created_at: now,
      updated_at: now,
    };
    const map = lsJson<Record<string, StudentProfile>>(MOCK_PROFILES_KEY, {});
    map[userId] = saved;
    lsSet(MOCK_PROFILES_KEY, JSON.stringify(map));
    return saved;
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
    const map = lsJson<Record<string, StudentProfile>>(MOCK_PROFILES_KEY, {});
    const existing = map[userId];
    if (!existing) throw new Error('Profile not found');
    const updated: StudentProfile = {
      ...existing,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    map[userId] = updated;
    lsSet(MOCK_PROFILES_KEY, JSON.stringify(map));
    return updated;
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
    const key = `thinkagain_mock_activities_${mockUid()}`;
    const existing = lsJson<ActivityRecord[] | null>(key, null);
    if (existing) return existing;
    const seeded: ActivityRecord[] = [
      { id: crypto.randomUUID(), kind: 'lesson', title: 'Biology — Cell Respiration', subject: 'Biology', score: null, created_at: new Date().toISOString() },
      { id: crypto.randomUUID(), kind: 'quiz', title: 'Quick check: Plant Systems', subject: 'Biology', score: 80, created_at: new Date(Date.now() - 86400000).toISOString() },
    ];
    lsSet(key, JSON.stringify(seeded));
    return seeded;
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
    const key = `thinkagain_mock_activities_${mockUid()}`;
    const list = await loadActivities();
    const rec: ActivityRecord = {
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      ...a,
    };
    lsSet(key, JSON.stringify([rec, ...list].slice(0, 100)));
    return;
  }
  const { error } = await requireDb().from('thinkagain_activities').insert(a);
  if (error) throw new Error('Could not record your activity');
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
    const key = `thinkagain_mock_maps_${mockUid()}`;
    const list = lsJson<SavedMap[]>(key, []);
    const item: SavedMap = { id: crypto.randomUUID(), topic, mode, grade, curriculum, payload, created_at: new Date().toISOString() };
    lsSet(key, JSON.stringify([item, ...list].slice(0, 20)));
    return item;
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
    return lsJson<SavedMap[]>(`thinkagain_mock_maps_${mockUid()}`, []);
  }
  const { data, error } = await requireDb()
    .from('generated_maps').select('*').order('created_at', { ascending: false }).limit(20);
  if (error) return [];
  return (data ?? []) as SavedMap[];
}

export async function deleteGeneratedMap(id: string): Promise<void> {
  if (!supabase) {
    const key = `thinkagain_mock_maps_${mockUid()}`;
    const list = lsJson<SavedMap[]>(key, []).filter(x => x.id !== id);
    lsSet(key, JSON.stringify(list));
    return;
  }
  await requireDb().from('generated_maps').delete().eq('id', id);
}

export async function saveGeneratedExperiment(topic: string, subject: string, difficulty: string, grade: string, curriculum: string, payload: unknown): Promise<SavedExperiment | null> {
  if (!supabase) {
    const key = `thinkagain_mock_experiments_${mockUid()}`;
    const list = lsJson<SavedExperiment[]>(key, []);
    const item: SavedExperiment = { id: crypto.randomUUID(), topic, subject, difficulty, grade, curriculum, payload, created_at: new Date().toISOString() };
    lsSet(key, JSON.stringify([item, ...list].slice(0, 20)));
    return item;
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
    return lsJson<SavedExperiment[]>(`thinkagain_mock_experiments_${mockUid()}`, []);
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

export async function saveChunks(textbookId: string, chunks: Omit<DocChunk, 'id'>[]): Promise<void> {
  if (!chunks.length) return;
  if (!supabase) {
    const withIds: DocChunk[] = chunks.map(c => ({ ...c, id: crypto.randomUUID() }));
    MOCK_CHUNKS_MAP.set(textbookId, withIds);
    return;
  }
  const { error } = await requireDb().from('doc_chunks').insert(chunks);
  if (error) throw new Error(`Could not index the document text: ${error.message}`);
}

export async function loadChunks(textbookId: string): Promise<DocChunk[]> {
  if (!supabase) {
    return MOCK_CHUNKS_MAP.get(textbookId) ?? [];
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
    MOCK_CHUNKS_MAP.delete(textbookId);
    return;
  }
  await requireDb().from('doc_chunks').delete().eq('textbook_id', textbookId);
}
