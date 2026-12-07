import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', '.data');
const STORE_PATH = path.join(DATA_DIR, 'thinkagain-store.json');
const BOOKS_DIR = path.join(DATA_DIR, 'textbooks');
const CHUNKS_DIR = path.join(DATA_DIR, 'chunks');
const SESSION_COOKIE = 'ta_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
export const MAX_PDF_UPLOAD_MB = 150;
export const MAX_PDF_UPLOAD_BYTES = MAX_PDF_UPLOAD_MB * 1024 * 1024;
const MAX_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;

export interface AuthUserRecord {
  id: string;
  email: string;
  emailVerified: boolean;
  passwordHash: string | null;
  googleSub: string | null;
  fullName: string;
  provider: 'email' | 'google' | 'both';
  createdAt: string;
  updatedAt: string;
}

interface SessionRecord {
  userId: string;
  createdAt: string;
  expiresAt: number;
}

interface ResetTokenRecord {
  userId: string;
  expiresAt: number;
}

export interface StudentProfileRow {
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

export interface ActivityRow {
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

export interface SavedMapRow {
  id: string;
  topic: string;
  mode: string;
  grade: string;
  curriculum: string;
  payload: unknown;
  created_at: string;
}

export interface SavedExperimentRow {
  id: string;
  topic: string;
  subject: string;
  difficulty: string;
  grade: string;
  curriculum: string;
  payload: unknown;
  created_at: string;
}

export interface TextbookRow {
  id: string;
  user_id: string;
  title: string;
  subject: string;
  grade: string;
  curriculum: string;
  size_bytes: number;
  storage_path: string;
  upload_status: string;
  process_status: 'queued' | 'processing' | 'ready' | 'failed';
  process_error: string | null;
  chapters: number;
  chapter_names: string[];
  content_chars: number;
  last_page: number;
  created_at: string;
}

export interface DocChunkRow {
  id: string;
  textbook_id: string;
  chunk_index: number;
  page_start: number;
  page_end: number;
  chapter: string | null;
  content: string;
}

interface StoreShape {
  users: AuthUserRecord[];
  sessions: Record<string, SessionRecord>;
  resetTokens: Record<string, ResetTokenRecord>;
  profiles: Record<string, StudentProfileRow>;
  activities: Record<string, ActivityRow[]>;
  mapProgress: Record<string, MapProgressItem[]>;
  generatedMaps: Record<string, SavedMapRow[]>;
  generatedExperiments: Record<string, SavedExperimentRow[]>;
  textbooks: Record<string, TextbookRow[]>;
  docChunks: Record<string, Record<string, DocChunkRow[]>>;
}

const emptyStore = (): StoreShape => ({
  users: [],
  sessions: {},
  resetTokens: {},
  profiles: {},
  activities: {},
  mapProgress: {},
  generatedMaps: {},
  generatedExperiments: {},
  textbooks: {},
  docChunks: {},
});

let cachedStore: StoreShape | null = null;

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BOOKS_DIR, { recursive: true });
  fs.mkdirSync(CHUNKS_DIR, { recursive: true });
}

function loadStore(): StoreShape {
  if (cachedStore) return cachedStore;
  ensureDirs();
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreShape>;
      cachedStore = {
        ...emptyStore(),
        ...parsed,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        resetTokens: parsed.resetTokens && typeof parsed.resetTokens === 'object' ? parsed.resetTokens : {},
        profiles: parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
        activities: parsed.activities && typeof parsed.activities === 'object' ? parsed.activities : {},
        mapProgress: parsed.mapProgress && typeof parsed.mapProgress === 'object' ? parsed.mapProgress : {},
        generatedMaps: parsed.generatedMaps && typeof parsed.generatedMaps === 'object' ? parsed.generatedMaps : {},
        generatedExperiments: parsed.generatedExperiments && typeof parsed.generatedExperiments === 'object' ? parsed.generatedExperiments : {},
        textbooks: parsed.textbooks && typeof parsed.textbooks === 'object' ? parsed.textbooks : {},
        docChunks: parsed.docChunks && typeof parsed.docChunks === 'object' ? parsed.docChunks : {},
      };
      return cachedStore;
    }
  } catch (err) {
    console.error('[AuthStore] Could not load store file, initializing clean store:', err);
  }
  cachedStore = emptyStore();
  return cachedStore;
}

function saveStore(store: StoreShape): void {
  ensureDirs();
  const now = Date.now();
  for (const [k, s] of Object.entries(store.sessions)) {
    if (!s || s.expiresAt <= now) delete store.sessions[k];
  }
  for (const [k, r] of Object.entries(store.resetTokens)) {
    if (!r || r.expiresAt <= now) delete store.resetTokens[k];
  }
  const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  if (!raw) return {};
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  return req.secure || proto === 'https' || host.endsWith('.run.app');
}

function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function createSession(req: Request, res: Response, userId: string): string {
  const store = loadStore();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  store.sessions[sha256(rawToken)] = {
    userId,
    createdAt: new Date().toISOString(),
    expiresAt: Date.now() + SESSION_MAX_AGE_SEC * 1000,
  };
  saveStore(store);
  setSessionCookie(req, res, rawToken);
  return rawToken;
}

function getAuthenticatedUser(req: Request): { user: AuthUserRecord; tokenHash: string } | null {
  const store = loadStore();
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const rawToken = cookies[SESSION_COOKIE] || bearer;
  if (!rawToken) return null;

  const tokenHash = sha256(rawToken);
  const session = store.sessions[tokenHash];
  if (!session || session.expiresAt <= Date.now()) {
    if (session) {
      delete store.sessions[tokenHash];
      saveStore(store);
    }
    return null;
  }
  const user = store.users.find(u => u.id === session.userId);
  if (!user) return null;
  return { user, tokenHash };
}

function verifyMutationHeader(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const xrw = String(req.headers['x-requested-with'] || '');
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  let originMatches = false;
  if (origin && host) {
    try {
      originMatches = new URL(origin).host === host;
    } catch {
      originMatches = false;
    }
  }
  if (xrw === 'ThinkAgain' || originMatches || req.headers.authorization?.startsWith('Bearer ')) {
    next();
    return;
  }
  res.status(400).json({ error: 'Missing required request verification header.' });
}

function ensureWorkspaceUser(req: Request, res: Response): AuthUserRecord {
  const found = getAuthenticatedUser(req);
  if (found) return found.user;

  const store = loadStore();
  const now = new Date().toISOString();
  const guestId = crypto.randomUUID();
  const user: AuthUserRecord = {
    id: guestId,
    email: `student-${guestId.slice(0, 8)}@thinkagain.local`,
    emailVerified: true,
    passwordHash: null,
    googleSub: null,
    fullName: 'Student',
    provider: 'email',
    createdAt: now,
    updatedAt: now,
  };
  store.users.push(user);
  saveStore(store);
  createSession(req, res, user.id);
  return user;
}

function requireUser(req: Request, res: Response): AuthUserRecord {
  return ensureWorkspaceUser(req, res);
}

function publicUser(user: AuthUserRecord) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    provider: user.provider,
    emailVerified: user.emailVerified,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
  };
}

function resolveAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const xfHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = xfHost || String(req.headers.host || 'localhost:3000').trim();
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  return `${proto}://${host}`;
}

function googleOAuthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const oauthStates = new Map<string, { openerOrigin: string; redirectUri: string; expiresAt: number }>();
const oauthExchanges = new Map<string, { userId: string; expiresAt: number }>();

function cleanupTransientOauth(): void {
  const now = Date.now();
  for (const [k, v] of oauthStates.entries()) {
    if (v.expiresAt <= now) oauthStates.delete(k);
  }
  for (const [k, v] of oauthExchanges.entries()) {
    if (v.expiresAt <= now) oauthExchanges.delete(k);
  }
}

function safeTextbookFilePath(userId: string, textbookId: string): string {
  const cleanUser = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanBook = textbookId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const userDir = path.resolve(BOOKS_DIR, cleanUser);
  if (!userDir.startsWith(BOOKS_DIR + path.sep)) {
    throw new Error('Invalid user directory');
  }
  fs.mkdirSync(userDir, { recursive: true });
  const target = path.resolve(userDir, `${cleanBook}.pdf`);
  if (!target.startsWith(userDir + path.sep)) {
    throw new Error('Invalid textbook path');
  }
  return target;
}

function safeTextbookPartPath(userId: string, textbookId: string): string {
  const cleanUser = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanBook = textbookId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const userDir = path.resolve(BOOKS_DIR, cleanUser);
  if (!userDir.startsWith(BOOKS_DIR + path.sep)) {
    throw new Error('Invalid user directory');
  }
  fs.mkdirSync(userDir, { recursive: true });
  const target = path.resolve(userDir, `${cleanBook}.pdf.part`);
  if (!target.startsWith(userDir + path.sep)) {
    throw new Error('Invalid textbook part path');
  }
  return target;
}

function safeChunksFilePath(userId: string, textbookId: string): string {
  const cleanUser = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanBook = textbookId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const userDir = path.resolve(CHUNKS_DIR, cleanUser);
  if (!userDir.startsWith(CHUNKS_DIR + path.sep)) {
    throw new Error('Invalid chunks directory');
  }
  fs.mkdirSync(userDir, { recursive: true });
  const target = path.resolve(userDir, `${cleanBook}.json`);
  if (!target.startsWith(userDir + path.sep)) {
    throw new Error('Invalid chunks path');
  }
  return target;
}

function readBookChunks(userId: string, bookId: string, store: StoreShape): DocChunkRow[] {
  try {
    const file = safeChunksFilePath(userId, bookId);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) return parsed as DocChunkRow[];
    }
  } catch {
    /* fallback to legacy store chunks */
  }
  return store.docChunks[userId]?.[bookId] ?? [];
}

function writeBookChunks(userId: string, bookId: string, chunks: DocChunkRow[], store: StoreShape): void {
  const file = safeChunksFilePath(userId, bookId);
  const tmpPath = `${file}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(chunks), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, file);
  if (store.docChunks[userId]?.[bookId]) {
    delete store.docChunks[userId][bookId];
    saveStore(store);
  }
}

function deleteBookChunks(userId: string, bookId: string, store: StoreShape): void {
  try {
    const file = safeChunksFilePath(userId, bookId);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    /* ignore missing chunk file */
  }
  if (store.docChunks[userId]?.[bookId]) {
    delete store.docChunks[userId][bookId];
    saveStore(store);
  }
}

function hasPdfHeader(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  try {
    const probe = Buffer.alloc(1024);
    const bytesRead = fs.readSync(fd, probe, 0, probe.length, 0);
    return probe.subarray(0, bytesRead).includes(Buffer.from('%PDF-'));
  } finally {
    fs.closeSync(fd);
  }
}

export function registerAuthAndUserRoutes(app: Express): void {
  /* ------------------------------ Auth Routes ------------------------------ */

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const user = ensureWorkspaceUser(req, res);
    const g = googleOAuthConfig();
    res.json({
      user: publicUser(user),
      googleConfigured: g.configured,
      resetEmailConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    });
  });

  app.post('/api/auth/signup', verifyMutationHeader, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 80) : '';

    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'That email address does not look valid. Check it and try again.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Use a password between 6 and 128 characters.' });
      return;
    }

    const store = loadStore();
    const existing = store.users.find(u => u.email === email);
    if (existing) {
      res.status(409).json({ error: 'This email already has an account — log in instead.' });
      return;
    }

    const now = new Date().toISOString();
    const user: AuthUserRecord = {
      id: crypto.randomUUID(),
      email,
      emailVerified: true,
      passwordHash: hashPassword(password),
      googleSub: null,
      fullName: fullName || email.split('@')[0],
      provider: 'email',
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(user);
    saveStore(store);

    createSession(req, res, user.id);
    res.status(201).json({ user: publicUser(user), needsConfirmation: false });
  });

  app.post('/api/auth/login', verifyMutationHeader, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const email = normalizeEmail(rawEmail);

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Enter your email and password.' });
      return;
    }

    const store = loadStore();
    const user = store.users.find(u => u.email === email);
    if (!user) {
      res.status(401).json({ error: 'Wrong email or password. Check them and try again.' });
      return;
    }
    if (!user.passwordHash && user.provider === 'google') {
      res.status(401).json({
        error: 'This account uses Google Sign-In. Click "Continue with Google" to log in.',
      });
      return;
    }
    if (!verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Wrong email or password. Check them and try again.' });
      return;
    }

    createSession(req, res, user.id);
    res.json({ user: publicUser(user) });
  });

  app.post('/api/auth/logout', verifyMutationHeader, (req: Request, res: Response) => {
    const auth = getAuthenticatedUser(req);
    if (auth) {
      const store = loadStore();
      delete store.sessions[auth.tokenHash];
      saveStore(store);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
      return;
    }
    const store = loadStore();
    const rec = store.users.find(u => u.id === user.id);
    if (!rec) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (rec.passwordHash && !verifyPassword(currentPassword, rec.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    rec.passwordHash = hashPassword(newPassword);
    rec.provider = rec.googleSub ? 'both' : 'email';
    rec.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ ok: true, user: publicUser(rec) });
  });

  app.post('/api/auth/forgot-password', verifyMutationHeader, async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const email = normalizeEmail(typeof body.email === 'string' ? body.email : '');
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid email address first.' });
      return;
    }

    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (!resendKey) {
      res.status(400).json({
        sent: false,
        needsEmailConfig: true,
        error: 'Automated password reset emails require an email delivery service (RESEND_API_KEY or Supabase Auth) to be configured. If you signed in with Google, use "Continue with Google".',
      });
      return;
    }

    const store = loadStore();
    const user = store.users.find(u => u.email === email);
    if (user) {
      const rawResetToken = crypto.randomBytes(32).toString('base64url');
      store.resetTokens[sha256(rawResetToken)] = {
        userId: user.id,
        expiresAt: Date.now() + 15 * 60 * 1000,
      };
      saveStore(store);

      const resetUrl = `${resolveAppBaseUrl(req)}/?reset_token=${encodeURIComponent(rawResetToken)}`;
      const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'ThinkAgain <onboarding@resend.dev>';
      try {
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [email],
            subject: 'Reset your ThinkAgain password',
            html: `<p>Hi ${escapeHtml(user.fullName)},</p><p>Click the link below to set a new ThinkAgain password (expires in 15 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
          }),
        });
        if (!resp.ok) {
          const text = await resp.text().catch(() => '');
          console.error('[Auth] Resend failed:', resp.status, text.slice(0, 200));
          res.status(500).json({ error: 'Could not send reset email right now. Please try again shortly.' });
          return;
        }
      } catch (err) {
        console.error('[Auth] Reset email error:', err);
        res.status(500).json({ error: 'Could not reach the email delivery service.' });
        return;
      }
    }

    res.json({ sent: true });
  });

  app.post('/api/auth/reset-password', verifyMutationHeader, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!token || newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Provide a valid reset token and a password of at least 6 characters.' });
      return;
    }

    const store = loadStore();
    const tokenHash = sha256(token);
    const entry = store.resetTokens[tokenHash];
    if (!entry || entry.expiresAt <= Date.now()) {
      res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
      return;
    }
    const user = store.users.find(u => u.id === entry.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    user.passwordHash = hashPassword(newPassword);
    user.provider = user.googleSub ? 'both' : 'email';
    user.updatedAt = new Date().toISOString();
    delete store.resetTokens[tokenHash];
    saveStore(store);

    createSession(req, res, user.id);
    res.json({ ok: true, user: publicUser(user) });
  });

  /**
   * One-time safe migration for accounts that previously existed only in browser localStorage
   * before real backend authentication was added. Never overwrites existing server accounts.
   */
  app.post('/api/auth/migrate-local', verifyMutationHeader, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const email = normalizeEmail(typeof body.email === 'string' ? body.email : '');
    const password = typeof body.password === 'string' ? body.password : '';
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 80) : '';
    const legacyId = typeof body.legacyId === 'string' ? body.legacyId.trim() : '';

    if (!isValidEmail(email) || password.length < 1) {
      res.status(400).json({ error: 'Invalid legacy account payload.' });
      return;
    }

    const store = loadStore();
    const existing = store.users.find(u => u.email === email);
    if (existing) {
      if (!verifyPassword(password, existing.passwordHash)) {
        res.status(401).json({ error: 'Wrong email or password. Check them and try again.' });
        return;
      }
      createSession(req, res, existing.id);
      res.json({ user: publicUser(existing), migrated: false });
      return;
    }

    const userId = legacyId || crypto.randomUUID();
    const now = new Date().toISOString();
    const user: AuthUserRecord = {
      id: userId,
      email,
      emailVerified: true,
      passwordHash: hashPassword(password),
      googleSub: null,
      fullName: fullName || email.split('@')[0],
      provider: 'email',
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(user);

    if (body.profile && typeof body.profile === 'object') {
      const p = body.profile as Partial<StudentProfileRow>;
      store.profiles[userId] = {
        id: typeof p.id === 'string' ? p.id : crypto.randomUUID(),
        user_id: userId,
        full_name: typeof p.full_name === 'string' ? p.full_name : user.fullName,
        nickname: typeof p.nickname === 'string' ? p.nickname : user.fullName,
        age: typeof p.age === 'number' ? p.age : 14,
        grade: typeof p.grade === 'string' ? p.grade : 'Grade 9',
        country: typeof p.country === 'string' ? p.country : 'Saudi Arabia',
        curriculum: typeof p.curriculum === 'string' ? p.curriculum : 'British Curriculum / IGCSE',
        subjects: Array.isArray(p.subjects) ? p.subjects.filter((s): s is string => typeof s === 'string') : ['Physics', 'Biology'],
        language: typeof p.language === 'string' ? p.language : 'en',
        focus_mode: Boolean(p.focus_mode),
        theme: p.theme === 'light' ? 'light' : 'dark',
        email_notifications: p.email_notifications ?? true,
        product_updates: p.product_updates ?? false,
        avatar_color: typeof p.avatar_color === 'string' ? p.avatar_color : 'violet',
        created_at: typeof p.created_at === 'string' ? p.created_at : now,
        updated_at: now,
      };
    }

    if (Array.isArray(body.activities)) {
      store.activities[userId] = (body.activities as ActivityRow[]).slice(0, 100);
    }
    if (Array.isArray(body.generatedMaps)) {
      store.generatedMaps[userId] = (body.generatedMaps as SavedMapRow[]).slice(0, 40);
    }
    if (Array.isArray(body.generatedExperiments)) {
      store.generatedExperiments[userId] = (body.generatedExperiments as SavedExperimentRow[]).slice(0, 30);
    }
    saveStore(store);

    createSession(req, res, user.id);
    res.json({ user: publicUser(user), migrated: true });
  });

  /* --------------------------- Google OAuth Routes -------------------------- */

  app.get('/api/auth/google/url', (req: Request, res: Response) => {
    cleanupTransientOauth();
    const g = googleOAuthConfig();
    const baseUrl = resolveAppBaseUrl(req);
    const redirectUri = `${baseUrl}/auth/google/callback`;

    if (!g.configured) {
      res.status(400).json({
        code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
        error: 'Google Sign-In requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to be configured in Settings > Secrets, with the callback URL registered in Google Cloud Console.',
        callbackUrl: redirectUri,
      });
      return;
    }

    const rawOrigin = typeof req.query.origin === 'string' ? req.query.origin.trim() : baseUrl;
    const state = crypto.randomBytes(24).toString('base64url');
    oauthStates.set(state, {
      openerOrigin: rawOrigin || baseUrl,
      redirectUri,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: g.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
    });

    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
  });

  const googleCallbackHandler = async (req: Request, res: Response) => {
    cleanupTransientOauth();
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';

    const stateEntry = state ? oauthStates.get(state) : undefined;
    if (state) oauthStates.delete(state);

    const renderPopupError = (message: string) => {
      const safe = JSON.stringify(message);
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html>
<html><body style="font-family:system-ui;background:#130d24;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center">
<div><h2>Google Sign-In</h2><p>${escapeHtml(message)}</p><script>
if (window.opener) {
  window.opener.postMessage({ type: 'THINKAGAIN_GOOGLE_AUTH_ERROR', error: ${safe} }, '*');
  setTimeout(function () { window.close(); }, 150);
}
</script></div></body></html>`);
    };

    if (oauthError) {
      const friendly = oauthError === 'access_denied'
        ? 'Google sign-in was cancelled. You can try again or log in with email and password.'
        : `Google sign-in failed: ${oauthError}`;
      renderPopupError(friendly);
      return;
    }

    if (!code || !stateEntry || stateEntry.expiresAt <= Date.now()) {
      renderPopupError('Google sign-in session expired or failed verification. Please try again.');
      return;
    }

    const g = googleOAuthConfig();
    if (!g.configured) {
      renderPopupError('Google OAuth credentials are not configured on the server.');
      return;
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: g.clientId,
          client_secret: g.clientSecret,
          redirect_uri: stateEntry.redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string };
      if (!tokenRes.ok || !tokenJson.access_token) {
        renderPopupError(tokenJson.error_description || tokenJson.error || 'Could not exchange Google authorization code.');
        return;
      }

      const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const profile = (await infoRes.json().catch(() => ({}))) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
      };
      if (!infoRes.ok || !profile.sub || !profile.email || !profile.email_verified) {
        renderPopupError('Google did not return a verified email address for this account.');
        return;
      }

      const email = normalizeEmail(profile.email);
      const store = loadStore();
      let user = store.users.find(u => u.googleSub === profile.sub)
        ?? store.users.find(u => u.email === email);

      const now = new Date().toISOString();
      if (user) {
        // Link Google identity to existing account without duplicating
        user.googleSub = profile.sub;
        user.emailVerified = true;
        if (profile.name && (!user.fullName || user.fullName === user.email.split('@')[0])) {
          user.fullName = profile.name.slice(0, 80);
        }
        user.provider = user.passwordHash ? 'both' : 'google';
        user.updatedAt = now;
      } else {
        user = {
          id: crypto.randomUUID(),
          email,
          emailVerified: true,
          passwordHash: null,
          googleSub: profile.sub,
          fullName: (profile.name || email.split('@')[0]).slice(0, 80),
          provider: 'google',
          createdAt: now,
          updatedAt: now,
        };
        store.users.push(user);
      }
      saveStore(store);

      createSession(req, res, user.id);
      const exchangeCode = crypto.randomBytes(24).toString('base64url');
      oauthExchanges.set(exchangeCode, {
        userId: user.id,
        expiresAt: Date.now() + 60 * 1000,
      });

      const targetOrigin = stateEntry.openerOrigin.startsWith('http') ? stateEntry.openerOrigin : '*';
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html>
<html><body style="font-family:system-ui;background:#130d24;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center">
<div><h2>Signed in to ThinkAgain</h2><p>Completing sign-in…</p><script>
(function () {
  var code = ${JSON.stringify(exchangeCode)};
  if (window.opener) {
    try {
      window.opener.postMessage({ type: 'THINKAGAIN_GOOGLE_AUTH', exchangeCode: code }, ${JSON.stringify(targetOrigin)});
    } catch (e) {
      window.opener.postMessage({ type: 'THINKAGAIN_GOOGLE_AUTH', exchangeCode: code }, '*');
    }
    setTimeout(function () { window.close(); }, 120);
  } else {
    window.location.replace('/');
  }
})();
</script></div></body></html>`);
    } catch (err) {
      console.error('[Google OAuth] Callback failure:', err);
      renderPopupError('Could not complete Google sign-in. Please try again.');
    }
  };

  app.get(['/auth/google/callback', '/auth/google/callback/'], googleCallbackHandler);

  app.post('/api/auth/google/claim', verifyMutationHeader, (req: Request, res: Response) => {
    cleanupTransientOauth();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const exchangeCode = typeof body.exchangeCode === 'string' ? body.exchangeCode.trim() : '';
    const entry = exchangeCode ? oauthExchanges.get(exchangeCode) : undefined;
    if (exchangeCode) oauthExchanges.delete(exchangeCode);

    if (!entry || entry.expiresAt <= Date.now()) {
      res.status(401).json({ error: 'Google sign-in confirmation expired. Please try again.' });
      return;
    }

    const store = loadStore();
    const user = store.users.find(u => u.id === entry.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    createSession(req, res, user.id);
    res.json({ user: publicUser(user) });
  });

  /* ----------------------- Per-User Profile & Progress ---------------------- */

  app.get('/api/user/profile', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const store = loadStore();
    res.json({ profile: store.profiles[user.id] ?? null });
  });

  app.post('/api/user/profile', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<StudentProfileRow>;
    const store = loadStore();
    const existing = store.profiles[user.id];
    const now = new Date().toISOString();
    const nickname = (typeof body.nickname === 'string' && body.nickname.trim())
      ? body.nickname.trim().slice(0, 60)
      : (typeof body.full_name === 'string' && body.full_name.trim())
        ? body.full_name.trim().slice(0, 60)
        : user.fullName || user.email.split('@')[0];

    const profile: StudentProfileRow = {
      id: existing?.id ?? crypto.randomUUID(),
      user_id: user.id,
      full_name: (typeof body.full_name === 'string' && body.full_name.trim()) ? body.full_name.trim().slice(0, 80) : nickname,
      nickname,
      age: typeof body.age === 'number' && Number.isFinite(body.age) ? Math.max(6, Math.min(99, Math.round(body.age))) : (existing?.age ?? 14),
      grade: typeof body.grade === 'string' && body.grade.trim() ? body.grade.trim().slice(0, 40) : (existing?.grade ?? 'Grade 9'),
      country: typeof body.country === 'string' && body.country.trim() ? body.country.trim().slice(0, 80) : (existing?.country ?? 'Saudi Arabia'),
      curriculum: typeof body.curriculum === 'string' && body.curriculum.trim() ? body.curriculum.trim().slice(0, 120) : (existing?.curriculum ?? 'British Curriculum / IGCSE'),
      subjects: Array.isArray(body.subjects)
        ? body.subjects.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 30)
        : (existing?.subjects ?? ['Physics', 'Biology']),
      language: typeof body.language === 'string' && body.language.trim() ? body.language.trim().slice(0, 40) : (existing?.language ?? 'en'),
      focus_mode: typeof body.focus_mode === 'boolean' ? body.focus_mode : (existing?.focus_mode ?? false),
      theme: body.theme === 'light' ? 'light' : (existing?.theme ?? 'dark'),
      email_notifications: typeof body.email_notifications === 'boolean' ? body.email_notifications : (existing?.email_notifications ?? true),
      product_updates: typeof body.product_updates === 'boolean' ? body.product_updates : (existing?.product_updates ?? false),
      avatar_color: typeof body.avatar_color === 'string' ? body.avatar_color.slice(0, 30) : (existing?.avatar_color ?? 'violet'),
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };

    store.profiles[user.id] = profile;
    saveStore(store);
    res.json({ profile });
  });

  app.patch('/api/user/profile', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const store = loadStore();
    const now = new Date().toISOString();
    const existing: StudentProfileRow = store.profiles[user.id] ?? {
      id: crypto.randomUUID(),
      user_id: user.id,
      full_name: user.fullName || 'Student',
      nickname: user.fullName || 'Student',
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
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<StudentProfileRow>;
    const updated: StudentProfileRow = {
      ...existing,
      full_name: typeof patch.full_name === 'string' ? patch.full_name.trim().slice(0, 80) : existing.full_name,
      nickname: typeof patch.nickname === 'string' ? patch.nickname.trim().slice(0, 60) : existing.nickname,
      age: typeof patch.age === 'number' && Number.isFinite(patch.age) ? Math.max(6, Math.min(99, Math.round(patch.age))) : existing.age,
      grade: typeof patch.grade === 'string' ? patch.grade.slice(0, 40) : existing.grade,
      country: typeof patch.country === 'string' ? patch.country.slice(0, 80) : existing.country,
      curriculum: typeof patch.curriculum === 'string' ? patch.curriculum.slice(0, 120) : existing.curriculum,
      subjects: Array.isArray(patch.subjects) ? patch.subjects.filter((s): s is string => typeof s === 'string').slice(0, 30) : existing.subjects,
      language: typeof patch.language === 'string' ? patch.language.slice(0, 40) : existing.language,
      focus_mode: typeof patch.focus_mode === 'boolean' ? patch.focus_mode : existing.focus_mode,
      theme: patch.theme === 'light' || patch.theme === 'dark' ? patch.theme : existing.theme,
      email_notifications: typeof patch.email_notifications === 'boolean' ? patch.email_notifications : existing.email_notifications,
      product_updates: typeof patch.product_updates === 'boolean' ? patch.product_updates : existing.product_updates,
      updated_at: now,
    };
    store.profiles[user.id] = updated;
    saveStore(store);
    res.json({ profile: updated });
  });

  app.get('/api/user/activities', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const store = loadStore();
    res.json({ activities: store.activities[user.id] ?? [] });
  });

  app.post('/api/user/activities', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<ActivityRow>;
    const validKinds = new Set(['lesson', 'quiz', 'experiment', 'detective', 'teachback', 'revision', 'achievement']);
    const kind = typeof body.kind === 'string' && validKinds.has(body.kind) ? (body.kind as ActivityRow['kind']) : 'lesson';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
    if (!title) {
      res.status(400).json({ error: 'Activity title is required.' });
      return;
    }
    const row: ActivityRow = {
      id: crypto.randomUUID(),
      kind,
      title,
      subject: typeof body.subject === 'string' ? body.subject.slice(0, 80) : null,
      score: typeof body.score === 'number' && Number.isFinite(body.score) ? body.score : null,
      created_at: new Date().toISOString(),
    };
    const store = loadStore();
    const list = store.activities[user.id] ?? [];
    store.activities[user.id] = [row, ...list].slice(0, 100);
    saveStore(store);
    res.status(201).json({ activity: row });
  });

  app.get('/api/user/map-progress', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const store = loadStore();
    res.json({ items: store.mapProgress[user.id] ?? [] });
  });

  app.put('/api/user/map-progress', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { items?: unknown };
    const items = Array.isArray(body.items)
      ? body.items
          .filter((it): it is MapProgressItem =>
            Boolean(it) && typeof it === 'object' &&
            typeof (it as MapProgressItem).id === 'string' &&
            typeof (it as MapProgressItem).status === 'string' &&
            typeof (it as MapProgressItem).mastery === 'number',
          )
          .slice(0, 100)
      : [];
    const store = loadStore();
    store.mapProgress[user.id] = items;
    saveStore(store);
    res.json({ items });
  });

  /* ---------------- Generated Maps, Study Artifacts & Schedule -------------- */

  app.get('/api/user/maps', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const store = loadStore();
    res.json({ items: store.generatedMaps[user.id] ?? [] });
  });

  app.post('/api/user/maps', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const item: SavedMapRow = {
      id: crypto.randomUUID(),
      topic: typeof body.topic === 'string' ? body.topic.slice(0, 240) : 'Untitled',
      mode: typeof body.mode === 'string' ? body.mode.slice(0, 80) : 'concept-map',
      grade: typeof body.grade === 'string' ? body.grade.slice(0, 40) : '',
      curriculum: typeof body.curriculum === 'string' ? body.curriculum.slice(0, 120) : '',
      payload: body.payload ?? {},
      created_at: new Date().toISOString(),
    };
    const store = loadStore();
    const list = store.generatedMaps[user.id] ?? [];
    store.generatedMaps[user.id] = [item, ...list].slice(0, 60);
    saveStore(store);
    res.status(201).json({ item });
  });

  app.delete('/api/user/maps/:id', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const id = req.params.id;
    const store = loadStore();
    store.generatedMaps[user.id] = (store.generatedMaps[user.id] ?? []).filter(x => x.id !== id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.get('/api/user/experiments', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const store = loadStore();
    res.json({ items: store.generatedExperiments[user.id] ?? [] });
  });

  app.post('/api/user/experiments', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const item: SavedExperimentRow = {
      id: crypto.randomUUID(),
      topic: typeof body.topic === 'string' ? body.topic.slice(0, 240) : 'Lab Exploration',
      subject: typeof body.subject === 'string' ? body.subject.slice(0, 80) : '',
      difficulty: typeof body.difficulty === 'string' ? body.difficulty.slice(0, 40) : '',
      grade: typeof body.grade === 'string' ? body.grade.slice(0, 40) : '',
      curriculum: typeof body.curriculum === 'string' ? body.curriculum.slice(0, 120) : '',
      payload: body.payload ?? {},
      created_at: new Date().toISOString(),
    };
    const store = loadStore();
    const list = store.generatedExperiments[user.id] ?? [];
    store.generatedExperiments[user.id] = [item, ...list].slice(0, 30);
    saveStore(store);
    res.status(201).json({ item });
  });

  /* --------------------------- Textbooks & Chunks --------------------------- */

  app.get('/api/user/textbooks/limits', (_req: Request, res: Response) => {
    res.json({
      maxFileSizeMb: MAX_PDF_UPLOAD_MB,
      maxFileSizeBytes: MAX_PDF_UPLOAD_BYTES,
      chunkSizeBytes: 4 * 1024 * 1024,
    });
  });

  app.get('/api/user/textbooks', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const store = loadStore();
    res.json({ items: store.textbooks[user.id] ?? [] });
  });

  app.post('/api/user/textbooks', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const sizeBytes = typeof body.size_bytes === 'number' && Number.isFinite(body.size_bytes)
      ? Math.floor(body.size_bytes)
      : 0;
    if (sizeBytes <= 0) {
      res.status(400).json({ error: 'PDF file size must be greater than 0 bytes.' });
      return;
    }
    if (sizeBytes > MAX_PDF_UPLOAD_BYTES) {
      res.status(413).json({
        error: `This PDF is ${(sizeBytes / (1024 * 1024)).toFixed(1)} MB — the maximum upload limit is ${MAX_PDF_UPLOAD_MB} MB.`,
      });
      return;
    }
    const id = crypto.randomUUID();
    const rec: TextbookRow = {
      id,
      user_id: user.id,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 180) : 'Textbook',
      subject: typeof body.subject === 'string' && body.subject.trim() ? body.subject.trim().slice(0, 80) : 'General',
      grade: typeof body.grade === 'string' ? body.grade.slice(0, 40) : '',
      curriculum: typeof body.curriculum === 'string' ? body.curriculum.slice(0, 120) : '',
      size_bytes: sizeBytes,
      storage_path: `${user.id}/${id}.pdf`,
      upload_status: 'uploading',
      process_status: 'processing',
      process_error: null,
      chapters: 0,
      chapter_names: [],
      content_chars: 0,
      last_page: 1,
      created_at: new Date().toISOString(),
    };
    const store = loadStore();
    const list = store.textbooks[user.id] ?? [];
    store.textbooks[user.id] = [rec, ...list];
    saveStore(store);
    res.status(201).json({ item: rec });
  });

  app.patch('/api/user/textbooks/:id', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const store = loadStore();
    const list = store.textbooks[user.id] ?? [];
    const idx = list.findIndex(b => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Textbook not found.' });
      return;
    }
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<TextbookRow>;
    const updated: TextbookRow = {
      ...list[idx],
      process_status: patch.process_status ?? list[idx].process_status,
      process_error: patch.process_error !== undefined ? patch.process_error : list[idx].process_error,
      chapters: typeof patch.chapters === 'number' ? patch.chapters : list[idx].chapters,
      chapter_names: Array.isArray(patch.chapter_names) ? patch.chapter_names.slice(0, 500) : list[idx].chapter_names,
      content_chars: typeof patch.content_chars === 'number' ? patch.content_chars : list[idx].content_chars,
      last_page: typeof patch.last_page === 'number' ? patch.last_page : list[idx].last_page,
    };
    list[idx] = updated;
    store.textbooks[user.id] = list;
    saveStore(store);
    res.json({ item: updated });
  });

  app.delete('/api/user/textbooks/:id', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const bookId = String(req.params.id || '');
    const store = loadStore();
    store.textbooks[user.id] = (store.textbooks[user.id] ?? []).filter(b => b.id !== bookId);
    deleteBookChunks(user.id, bookId, store);
    saveStore(store);
    for (const pFn of [safeTextbookFilePath, safeTextbookPartPath]) {
      try {
        const target = pFn(user.id, bookId);
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } catch {
        /* ignore missing file */
      }
    }
    res.json({ ok: true });
  });

  app.post(
    '/api/user/textbooks/:id/upload/chunk',
    verifyMutationHeader,
    express.raw({ type: 'application/octet-stream', limit: '8mb' }),
    (req: Request, res: Response) => {
      const user = requireUser(req, res);
      if (!user) return;
      const bookId = String(req.params.id || '');
      const store = loadStore();
      const book = (store.textbooks[user.id] ?? []).find(b => b.id === bookId);
      if (!book) {
        res.status(404).json({ error: 'Textbook record not found.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty upload chunk received.' });
        return;
      }
      if (req.body.length > MAX_UPLOAD_CHUNK_BYTES) {
        res.status(413).json({ error: 'Upload chunk exceeds maximum chunk size.' });
        return;
      }

      const rawOffset = Number(req.query.offset);
      const rawIndex = Number(req.query.index);
      if (!Number.isSafeInteger(rawOffset) || rawOffset < 0 || !Number.isSafeInteger(rawIndex) || rawIndex < 0) {
        res.status(400).json({ error: 'Invalid chunk index or byte offset.' });
        return;
      }
      if (rawOffset + req.body.length > MAX_PDF_UPLOAD_BYTES) {
        try {
          const partPath = safeTextbookPartPath(user.id, bookId);
          if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        } catch {
          /* ignore */
        }
        res.status(413).json({
          error: `Upload exceeds the ${MAX_PDF_UPLOAD_MB} MB maximum PDF size limit.`,
        });
        return;
      }

      const partPath = safeTextbookPartPath(user.id, bookId);
      const flags = rawIndex === 0 && rawOffset === 0 ? 'w+' : fs.existsSync(partPath) ? 'r+' : 'w+';
      const fd = fs.openSync(partPath, flags);
      try {
        fs.writeSync(fd, req.body, 0, req.body.length, rawOffset);
      } finally {
        fs.closeSync(fd);
      }
      res.json({ ok: true, index: rawIndex, receivedBytes: req.body.length });
    },
  );

  app.post('/api/user/textbooks/:id/upload/complete', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const bookId = String(req.params.id || '');
    const store = loadStore();
    const list = store.textbooks[user.id] ?? [];
    const idx = list.findIndex(b => b.id === bookId);
    if (idx === -1) {
      res.status(404).json({ error: 'Textbook record not found.' });
      return;
    }

    const partPath = safeTextbookPartPath(user.id, bookId);
    if (!fs.existsSync(partPath)) {
      res.status(400).json({ error: 'Uploaded PDF data was not found. Please try uploading again.' });
      return;
    }

    const stat = fs.statSync(partPath);
    if (stat.size <= 0) {
      fs.unlinkSync(partPath);
      res.status(400).json({ error: 'Uploaded PDF file is empty.' });
      return;
    }
    if (stat.size > MAX_PDF_UPLOAD_BYTES) {
      fs.unlinkSync(partPath);
      res.status(413).json({ error: `Uploaded PDF exceeds the ${MAX_PDF_UPLOAD_MB} MB limit.` });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { expectedBytes?: unknown };
    if (typeof body.expectedBytes === 'number' && Number.isFinite(body.expectedBytes) && body.expectedBytes !== stat.size) {
      fs.unlinkSync(partPath);
      res.status(400).json({ error: 'The uploaded file size did not match all sent chunks. Please retry.' });
      return;
    }

    if (!hasPdfHeader(partPath)) {
      fs.unlinkSync(partPath);
      res.status(400).json({ error: 'The uploaded file does not appear to be a valid PDF document.' });
      return;
    }

    const targetPath = safeTextbookFilePath(user.id, bookId);
    fs.renameSync(partPath, targetPath);

    const updated: TextbookRow = {
      ...list[idx],
      size_bytes: stat.size,
      upload_status: 'uploaded',
    };
    list[idx] = updated;
    store.textbooks[user.id] = list;
    saveStore(store);
    res.json({ ok: true, bytes: stat.size, item: updated });
  });

  app.post(
    '/api/user/textbooks/:id/file',
    verifyMutationHeader,
    express.raw({ type: 'application/pdf', limit: '28mb' }),
    (req: Request, res: Response) => {
      const user = requireUser(req, res);
      if (!user) return;
      const bookId = String(req.params.id || '');
      const store = loadStore();
      const list = store.textbooks[user.id] ?? [];
      const idx = list.findIndex(b => b.id === bookId);
      if (idx === -1) {
        res.status(404).json({ error: 'Textbook record not found.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty PDF upload.' });
        return;
      }
      if (req.body.length > MAX_PDF_UPLOAD_BYTES) {
        res.status(413).json({ error: `Uploaded PDF exceeds the ${MAX_PDF_UPLOAD_MB} MB limit.` });
        return;
      }
      if (!req.body.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
        res.status(400).json({ error: 'The uploaded file does not appear to be a valid PDF document.' });
        return;
      }
      const target = safeTextbookFilePath(user.id, bookId);
      fs.writeFileSync(target, req.body);
      list[idx] = { ...list[idx], size_bytes: req.body.length, upload_status: 'uploaded' };
      store.textbooks[user.id] = list;
      saveStore(store);
      res.json({ ok: true, bytes: req.body.length, item: list[idx] });
    },
  );

  app.get('/api/user/textbooks/:id/file', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const bookId = String(req.params.id || '');
    const store = loadStore();
    const owns = (store.textbooks[user.id] ?? []).some(b => b.id === bookId);
    if (!owns) {
      res.status(404).json({ error: 'Textbook not found.' });
      return;
    }
    const target = safeTextbookFilePath(user.id, bookId);
    if (!fs.existsSync(target)) {
      res.status(404).json({ error: 'The PDF file is missing from storage.' });
      return;
    }
    const stat = fs.statSync(target);
    const total = stat.size;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!m || (!m[1] && !m[2])) {
        res.setHeader('Content-Range', `bytes */${total}`);
        res.status(416).end();
        return;
      }
      const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
      let end = m[1] && m[2] ? Number(m[2]) : total - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
        res.setHeader('Content-Range', `bytes */${total}`);
        res.status(416).end();
        return;
      }
      end = Math.min(end, total - 1);
      const chunkLen = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(chunkLen));
      fs.createReadStream(target, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(target).pipe(res);
  });

  app.get('/api/user/textbooks/:id/chunks', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const bookId = String(req.params.id || '');
    const store = loadStore();
    const owns = (store.textbooks[user.id] ?? []).some(b => b.id === bookId);
    if (!owns) {
      res.status(404).json({ error: 'Textbook not found.' });
      return;
    }
    const chunks = readBookChunks(user.id, bookId, store);
    res.json({ items: chunks });
  });

  app.put('/api/user/textbooks/:id/chunks', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const bookId = String(req.params.id || '');
    const store = loadStore();
    const owns = (store.textbooks[user.id] ?? []).some(b => b.id === bookId);
    if (!owns) {
      res.status(404).json({ error: 'Textbook not found.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      chunks?: Omit<DocChunkRow, 'id'>[];
      append?: boolean;
    };
    const incoming: DocChunkRow[] = Array.isArray(body.chunks)
      ? body.chunks.slice(0, 200).map((c, idx) => ({
          id: crypto.randomUUID(),
          textbook_id: bookId,
          chunk_index: typeof c.chunk_index === 'number' ? c.chunk_index : idx,
          page_start: typeof c.page_start === 'number' ? c.page_start : 1,
          page_end: typeof c.page_end === 'number' ? c.page_end : 1,
          chapter: typeof c.chapter === 'string' ? c.chapter.slice(0, 140) : null,
          content: typeof c.content === 'string' ? c.content.slice(0, 12000) : '',
        }))
      : [];

    const existing = body.append ? readBookChunks(user.id, bookId, store) : [];
    const combined = [...existing, ...incoming].slice(0, 5000);
    writeBookChunks(user.id, bookId, combined, store);
    res.json({ ok: true, count: incoming.length, total: combined.length });
  });

  app.delete('/api/user/textbooks/:id/chunks', verifyMutationHeader, (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    const bookId = String(req.params.id || '');
    const store = loadStore();
    deleteBookChunks(user.id, bookId, store);
    res.json({ ok: true });
  });
}
