import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTutorChat, type TutorProfileContext, type TutorRequestPayload } from './server/tutor.ts';
import {
  generateDetectiveCaseAi,
  generateLearningMapAi,
  generatePracticeQuiz,
  gradePracticeAnswers,
  runLearningToolAi,
} from './server/ai.ts';
import {
  evaluateObjectAnswerAi,
  generateLabEnvironmentAi,
  generateObjectQuestionAi,
} from './server/lab.ts';
import {
  adaptLearningPathAi,
  evaluateTeachBackAi,
  evaluateTeachBackFollowUpAi,
  generateFlashcardsAi,
  generateInfographicAi,
  generateLearningPathAi,
  generateRevisionSessionAi,
  generateSmartSummaryAi,
  generateTeachBackIntroAi,
} from './server/tools.ts';
import { registerAuthAndUserRoutes } from './server/auth.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
for (const envFile of ['.env.local', '.env']) {
  try {
    const raw = fs.readFileSync(path.join(__dirname, envFile), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      // Never overwrite non-empty runtime secrets injected from Settings > Secrets
      if (!process.env[key]?.trim() && val) {
        process.env[key] = val;
      }
    }
  } catch {
    /* optional env file */
  }
}
function resolvePort(): number {
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const cliPort = Number(process.argv[idx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  return Number(process.env.PORT) || 3000;
}
const PORT = resolvePort();
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

function sanitizeProfile(rawProfile: unknown): TutorProfileContext | null {
  if (!rawProfile || typeof rawProfile !== 'object') return null;
  const p = rawProfile as Record<string, unknown>;
  return {
    nickname: typeof p.nickname === 'string' ? p.nickname.slice(0, 80) : undefined,
    age: typeof p.age === 'number' && Number.isFinite(p.age) ? p.age : undefined,
    grade: typeof p.grade === 'string' ? p.grade.slice(0, 40) : undefined,
    country: typeof p.country === 'string' ? p.country.slice(0, 80) : undefined,
    curriculum: typeof p.curriculum === 'string' ? p.curriculum.slice(0, 120) : undefined,
    subjects: Array.isArray(p.subjects)
      ? p.subjects.filter((s): s is string => typeof s === 'string').slice(0, 20)
      : undefined,
    language: typeof p.language === 'string' ? p.language.slice(0, 40) : undefined,
    focus_mode: typeof p.focus_mode === 'boolean' ? p.focus_mode : undefined,
  };
}

function parseTutorPayload(body: unknown): TutorRequestPayload {
  if (!body || typeof body !== 'object') {
    throw new Error('Request body must be a JSON object.');
  }
  const raw = body as Record<string, unknown>;
  if (typeof raw.message !== 'string' || !raw.message.trim()) {
    throw new Error('A non-empty message is required.');
  }
  if (raw.message.length > 4000) {
    throw new Error('Message is too long (maximum 4000 characters).');
  }

  const history = Array.isArray(raw.history)
    ? raw.history
        .filter((item): item is { from: 'ai' | 'me'; text: string } =>
          Boolean(item) &&
          typeof item === 'object' &&
          ((item as { from?: unknown }).from === 'ai' || (item as { from?: unknown }).from === 'me') &&
          typeof (item as { text?: unknown }).text === 'string',
        )
        .slice(-16)
        .map(item => ({ from: item.from, text: item.text.slice(0, 6000) }))
    : [];

  const profile = sanitizeProfile(raw.profile);

  const rawBook = raw.textbook && typeof raw.textbook === 'object'
    ? (raw.textbook as Record<string, unknown>)
    : null;

  const textbook = rawBook && typeof rawBook.title === 'string' && Array.isArray(rawBook.chunks)
    ? {
        title: rawBook.title.slice(0, 160),
        chunks: rawBook.chunks
          .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object' && typeof (c as { content?: unknown }).content === 'string')
          .slice(0, 4)
          .map(c => ({
            chapter: typeof c.chapter === 'string' ? c.chapter.slice(0, 120) : null,
            page_start: typeof c.page_start === 'number' ? c.page_start : 1,
            page_end: typeof c.page_end === 'number' ? c.page_end : 1,
            content: (c.content as string).slice(0, 2500),
          })),
      }
    : null;

  return {
    message: raw.message.trim(),
    history,
    subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
    topic: typeof raw.topic === 'string' ? raw.topic.slice(0, 140) : undefined,
    mode: raw.mode === 'Explore Mode' ? 'Explore Mode' : 'Curriculum Mode',
    style: typeof raw.style === 'string' ? raw.style.slice(0, 60) : undefined,
    responseLanguage: typeof raw.responseLanguage === 'string' ? raw.responseLanguage.slice(0, 40) : undefined,
    profile,
    textbook,
  };
}

function mapGeminiError(err: unknown): { status: number; message: string; code?: string; retryAfterSeconds?: number } {
  const e = err as { statusCode?: number; status?: number; message?: string; code?: string; retryAfterSeconds?: number };
  // Never emit 403/502/503/504 from /api/* because reverse proxies (Nginx warmup/forbidden interceptors)
  // replace those status codes with HTML error pages instead of forwarding our JSON body.
  if (e?.code === 'MISSING_API_KEY') {
    return {
      status: 500,
      code: 'MISSING_API_KEY',
      message: e.message || 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    };
  }
  if (e?.statusCode === 422 || e?.statusCode === 400) {
    return {
      status: e.statusCode,
      message: e.message || 'The AI request could not be processed.',
    };
  }
  if (e?.statusCode === 503 || e?.statusCode === 502) {
    return {
      status: 500,
      code: 'SERVICE_BUSY',
      message: e.message || 'The AI service is currently unavailable. Please try again shortly.',
    };
  }
  const msg = e?.message || 'Could not reach the AI service.';
  if (/API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(msg) || e?.status === 403) {
    return {
      status: 500,
      code: 'INVALID_API_KEY',
      message: 'The Gemini API key could not be authenticated. Check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (e?.status === 404 || /NOT_FOUND|not found for API version/i.test(msg)) {
    return {
      status: 500,
      message: 'The requested Gemini model or endpoint was not found.',
    };
  }
  if (e?.status === 400) {
    return {
      status: 400,
      message: msg || 'The AI request parameters were invalid.',
    };
  }
  if (/RESOURCE_EXHAUSTED|quota|429/i.test(msg) || e?.status === 429 || e?.statusCode === 429) {
    const retryMatch = msg.match(/(\d+)\s*seconds?|retry(?:\s+in|\s*Delay["']?\s*[:=]\s*["']?)(\d+(?:\.\d+)?)s/i);
    const parsedSeconds = e?.retryAfterSeconds
      ?? (retryMatch ? Math.max(1, Math.ceil(Number(retryMatch[1] || retryMatch[2]))) : undefined);
    const waitHint = !parsedSeconds
      ? 'a moment and try again'
      : parsedSeconds <= 90
        ? `about ${parsedSeconds} seconds and try again`
        : parsedSeconds <= 3600
          ? `about ${Math.ceil(parsedSeconds / 60)} minutes and try again`
          : 'a little while before trying again (free-tier daily quota reached)';
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      retryAfterSeconds: parsedSeconds,
      message: `The Gemini AI free-tier quota is temporarily unavailable. Please wait ${waitHint}.`,
    };
  }
  if (e?.status === 503 || /UNAVAILABLE|overloaded|high demand/i.test(msg)) {
    return {
      status: 500,
      code: 'SERVICE_BUSY',
      message: 'The Gemini service is temporarily busy. Please try again in a moment.',
    };
  }
  if (e?.status === 504 || /DEADLINE_EXCEEDED|timed out|timeout|aborted/i.test(msg)) {
    return {
      status: 408,
      code: 'UPSTREAM_TIMEOUT',
      message: 'The AI service took too long to respond. Please try again.',
    };
  }
  return { status: 500, message: msg };
}

function sendAiRouteError(res: Response, scope: string, err: unknown): void {
  const mapped = mapGeminiError(err);
  logRouteError(scope, err, mapped.status);
  if (mapped.status === 429 && mapped.retryAfterSeconds) {
    res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
  }
  res.status(mapped.status).json({
    error: mapped.message,
    ...(mapped.code ? { code: mapped.code } : {}),
    ...(mapped.retryAfterSeconds ? { retryAfterSeconds: mapped.retryAfterSeconds } : {}),
  });
}

function logRouteError(scope: string, err: unknown, status: number): void {
  if (!process.env.GEMINI_API_KEY?.trim() && !process.env.API_KEY?.trim()) {
    console.warn(`[${scope}] GEMINI_API_KEY is not configured in this environment (HTTP ${status}).`);
    return;
  }
  if (status === 429 || status === 400 || status === 422) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[${scope}] Handled HTTP ${status}: ${msg.slice(0, 240)}`);
    return;
  }
  console.error(`[${scope}]`, err);
}

function requireTopic(raw: Record<string, unknown>, label = 'topic'): string {
  const val = typeof raw[label] === 'string' ? (raw[label] as string).trim() : '';
  if (!val) throw new Error(`Please provide a ${label}.`);
  if (val.length > 240) throw new Error(`The ${label} is too long (maximum 240 characters).`);
  return val;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim()),
      googleOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()),
    });
  });

  registerAuthAndUserRoutes(app);

  app.post('/api/tutor/chat', async (req: Request, res: Response) => {
    let payload: TutorRequestPayload;
    try {
      payload = parseTutorPayload(req.body);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid request payload.' });
      return;
    }

    try {
      const result = await runTutorChat(payload);
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Tutor', err);
    }
  });

  app.post('/api/ai/quiz', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    let topic = '';
    try {
      topic = requireTopic(raw, 'topic');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid topic.' });
      return;
    }
    const difficulty = raw.difficulty === 'Easy' || raw.difficulty === 'Hard' ? raw.difficulty : 'Medium';
    const questionTypes = Array.isArray(raw.questionTypes)
      ? raw.questionTypes.filter((q): q is string => typeof q === 'string').slice(0, 8)
      : ['Multiple Choice', 'True or False', 'Short Answer'];
    const count = typeof raw.count === 'number' && Number.isFinite(raw.count) ? raw.count : 5;

    try {
      const result = await generatePracticeQuiz({
        topic,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        difficulty,
        questionTypes,
        count,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        sourceText: typeof raw.sourceText === 'string' ? raw.sourceText.slice(0, 22000) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Quiz', err);
    }
  });

  app.post('/api/ai/quiz/grade', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const items = Array.isArray(raw.items)
      ? raw.items
          .filter((it): it is Record<string, unknown> => Boolean(it) && typeof it === 'object')
          .slice(0, 12)
          .map(it => ({
            id: typeof it.id === 'string' ? it.id : '',
            type: typeof it.type === 'string' ? it.type : 'Short Answer',
            prompt: typeof it.prompt === 'string' ? it.prompt.slice(0, 1000) : '',
            modelAnswer: typeof it.modelAnswer === 'string' ? it.modelAnswer.slice(0, 1200) : '',
            userAnswer: typeof it.userAnswer === 'string' ? it.userAnswer.slice(0, 2000) : '',
          }))
      : [];
    try {
      const result = await gradePracticeAnswers({
        topic: typeof raw.topic === 'string' ? raw.topic.slice(0, 140) : '',
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : '',
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
        items,
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Quiz Grade', err);
    }
  });

  app.post('/api/ai/detective', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    let topic = '';
    try {
      topic = requireTopic(raw, 'topic');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid topic.' });
      return;
    }
    const difficulty = raw.difficulty === 'Easy' || raw.difficulty === 'Hard' ? raw.difficulty : 'Medium';
    const count = typeof raw.count === 'number' && Number.isFinite(raw.count) ? raw.count : 3;

    try {
      const result = await generateDetectiveCaseAi({
        topic,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        difficulty,
        count,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Detective', err);
    }
  });

  app.post('/api/ai/learning-map', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    let topic = '';
    try {
      topic = requireTopic(raw, 'topic');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid topic.' });
      return;
    }
    const mode = raw.mode === 'checklist' ? 'checklist' : 'concept-map';

    try {
      const result = await generateLearningMapAi({
        topic,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        mode,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Learning Map', err);
    }
  });

  app.post('/api/ai/tools', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const tool = raw.tool;
    if (tool !== 'summary' && tool !== 'flashcards' && tool !== 'teachback' && tool !== 'revision') {
      res.status(400).json({ error: 'Invalid tool specified.' });
      return;
    }
    let topic = '';
    try {
      topic = requireTopic(raw, 'topic');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid topic.' });
      return;
    }
    const length = raw.length === 'Short' || raw.length === 'Detailed' ? raw.length : 'Medium';

    try {
      const result = await runLearningToolAi({
        tool,
        topic,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        length,
        studentExplanation: typeof raw.studentExplanation === 'string' ? raw.studentExplanation.slice(0, 4000) : undefined,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Tools', err);
    }
  });

  app.post('/api/ai/lab', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const promptVal = typeof raw.prompt === 'string' && raw.prompt.trim()
      ? raw.prompt.trim().slice(0, 400)
      : typeof raw.topic === 'string'
        ? raw.topic.trim().slice(0, 400)
        : '';
    if (!promptVal) {
      res.status(400).json({ error: 'Describe what you would like to explore in the Virtual Laboratory.' });
      return;
    }

    try {
      const result = await generateLabEnvironmentAi({
        prompt: promptVal,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Lab', err);
    }
  });

  app.post('/api/ai/lab/object-question', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const objectId = typeof raw.objectId === 'string' ? raw.objectId.trim().slice(0, 80) : '';
    const objectName = typeof raw.objectName === 'string' ? raw.objectName.trim().slice(0, 120) : '';
    if (!objectId || !objectName) {
      res.status(400).json({ error: 'Object identifier and name are required.' });
      return;
    }

    const rawVars = raw.variables && typeof raw.variables === 'object' ? (raw.variables as Record<string, unknown>) : {};
    const variables: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawVars)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        variables[k.slice(0, 40)] = v;
      }
    }

    try {
      const result = await generateObjectQuestionAi({
        topic: typeof raw.topic === 'string' ? raw.topic.slice(0, 200) : '',
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : 'General Studies',
        environmentTitle: typeof raw.environmentTitle === 'string' ? raw.environmentTitle.slice(0, 200) : '',
        objectId,
        objectName,
        objectCategory: typeof raw.objectCategory === 'string' ? raw.objectCategory.slice(0, 80) : 'Component',
        objectRole: typeof raw.objectRole === 'string' ? raw.objectRole.slice(0, 600) : '',
        isOpen: typeof raw.isOpen === 'boolean' ? raw.isOpen : undefined,
        rotation: typeof raw.rotation === 'number' && Number.isFinite(raw.rotation) ? raw.rotation : undefined,
        variables,
        previousQuestions: Array.isArray(raw.previousQuestions)
          ? raw.previousQuestions.filter((q): q is string => typeof q === 'string').slice(-8)
          : [],
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Lab Object Question', err);
    }
  });

  app.post('/api/ai/lab/evaluate', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const qType = raw.questionType === 'mc' || raw.questionType === 'numeric' ? raw.questionType : 'short';
    try {
      const result = await evaluateObjectAnswerAi({
        topic: typeof raw.topic === 'string' ? raw.topic.slice(0, 200) : '',
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : 'General Studies',
        objectName: typeof raw.objectName === 'string' ? raw.objectName.slice(0, 120) : 'Selected Object',
        question: typeof raw.question === 'string' ? raw.question.slice(0, 800) : '',
        questionType: qType,
        expectedAnswer: typeof raw.expectedAnswer === 'string' ? raw.expectedAnswer.slice(0, 800) : '',
        userAnswer: typeof raw.userAnswer === 'string' ? raw.userAnswer.slice(0, 1500) : '',
        whyCorrect: typeof raw.whyCorrect === 'string' ? raw.whyCorrect.slice(0, 800) : '',
        misconception: typeof raw.misconception === 'string' ? raw.misconception.slice(0, 800) : '',
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'AI Lab Evaluate', err);
    }
  });

  app.post('/api/tools/summary', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 240) : '';
    const sourceText = typeof raw.sourceText === 'string' ? raw.sourceText.trim().slice(0, 28000) : '';
    if (!topic && !sourceText) {
      res.status(400).json({ error: 'Provide a topic, pasted study notes, or upload a document first.' });
      return;
    }
    const length = raw.length === 'Short' || raw.length === 'Detailed' ? raw.length : 'Medium';
    try {
      const result = await generateSmartSummaryAi({
        topic: topic || undefined,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        length,
        sourceText: sourceText || undefined,
        sourceTitle: typeof raw.sourceTitle === 'string' ? raw.sourceTitle.slice(0, 160) : undefined,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool Summary', err);
    }
  });

  app.post('/api/tools/flashcards', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 240) : '';
    const sourceText = typeof raw.sourceText === 'string' ? raw.sourceText.trim().slice(0, 28000) : '';
    if (!topic && !sourceText) {
      res.status(400).json({ error: 'Provide a topic, pasted notes, or upload a document first.' });
      return;
    }
    const difficulty = raw.difficulty === 'Easy' || raw.difficulty === 'Hard' ? raw.difficulty : 'Medium';
    const count = typeof raw.count === 'number' && Number.isFinite(raw.count) ? raw.count : 8;
    const cardTypes = Array.isArray(raw.cardTypes)
      ? raw.cardTypes.filter((c): c is string => typeof c === 'string').slice(0, 8)
      : [];
    try {
      const result = await generateFlashcardsAi({
        topic: topic || undefined,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        count,
        difficulty,
        cardTypes,
        sourceText: sourceText || undefined,
        sourceTitle: typeof raw.sourceTitle === 'string' ? raw.sourceTitle.slice(0, 160) : undefined,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool Flashcards', err);
    }
  });

  app.post('/api/tools/infographic', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 240) : '';
    const sourceText = typeof raw.sourceText === 'string' ? raw.sourceText.trim().slice(0, 28000) : '';
    if (!topic && !sourceText) {
      res.status(400).json({ error: 'Provide a topic, pasted notes, or upload a document first.' });
      return;
    }
    const validLayouts = ['auto', 'timeline', 'cycle', 'comparison', 'classification', 'cause-effect', 'hierarchy'] as const;
    const layout = validLayouts.includes(raw.layout as (typeof validLayouts)[number])
      ? (raw.layout as (typeof validLayouts)[number])
      : 'auto';
    try {
      const result = await generateInfographicAi({
        topic: topic || undefined,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        layout,
        sourceText: sourceText || undefined,
        sourceTitle: typeof raw.sourceTitle === 'string' ? raw.sourceTitle.slice(0, 160) : undefined,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool Infographic', err);
    }
  });

  app.post('/api/tools/teachback/intro', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 240) : '';
    const sourceText = typeof raw.sourceText === 'string' ? raw.sourceText.trim().slice(0, 28000) : '';
    if (!topic && !sourceText) {
      res.status(400).json({ error: 'Enter a topic or attach study material first.' });
      return;
    }
    const difficulty = raw.difficulty === 'Easy' || raw.difficulty === 'Hard' ? raw.difficulty : 'Medium';
    try {
      const result = await generateTeachBackIntroAi({
        topic: topic || undefined,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        difficulty,
        sourceText: sourceText || undefined,
        sourceTitle: typeof raw.sourceTitle === 'string' ? raw.sourceTitle.slice(0, 160) : undefined,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool TeachBack Intro', err);
    }
  });

  app.post('/api/tools/teachback/evaluate', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 240) : '';
    const studentExplanation = typeof raw.studentExplanation === 'string' ? raw.studentExplanation.trim().slice(0, 8000) : '';
    if (!topic) {
      res.status(400).json({ error: 'Please provide a topic for Teach-Back.' });
      return;
    }
    if (studentExplanation.length < 10) {
      res.status(400).json({ error: 'Write or speak a fuller explanation (at least a couple of sentences) so the AI can evaluate it.' });
      return;
    }
    const difficulty = raw.difficulty === 'Easy' || raw.difficulty === 'Hard' ? raw.difficulty : 'Medium';
    const previousAttempts = Array.isArray(raw.previousAttempts)
      ? raw.previousAttempts
          .filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === 'object')
          .slice(0, 5)
          .map(a => ({
            accuracy: typeof a.accuracy === 'number' ? a.accuracy : 0,
            missingConcepts: Array.isArray(a.missingConcepts)
              ? a.missingConcepts.filter((x): x is string => typeof x === 'string').slice(0, 6)
              : [],
          }))
      : [];
    try {
      const result = await evaluateTeachBackAi({
        topic,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        difficulty,
        studentExplanation,
        sourceText: typeof raw.sourceText === 'string' ? raw.sourceText.slice(0, 28000) : undefined,
        previousAttempts,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool TeachBack Evaluate', err);
    }
  });

  app.post('/api/tools/teachback/followup', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 240) : '';
    const followUpQuestion = typeof raw.followUpQuestion === 'string' ? raw.followUpQuestion.trim().slice(0, 1000) : '';
    const studentAnswer = typeof raw.studentAnswer === 'string' ? raw.studentAnswer.trim().slice(0, 4000) : '';
    if (!followUpQuestion || !studentAnswer) {
      res.status(400).json({ error: 'Enter your answer to the follow-up question first.' });
      return;
    }
    try {
      const result = await evaluateTeachBackFollowUpAi({
        topic: topic || 'Study Topic',
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        followUpQuestion,
        studentAnswer,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool TeachBack FollowUp', err);
    }
  });

  app.post('/api/tools/revision/session', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    let topic = '';
    try {
      topic = requireTopic(raw, 'topic');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid topic.' });
      return;
    }
    try {
      const result = await generateRevisionSessionAi({
        topic,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        lastScore: typeof raw.lastScore === 'number' ? raw.lastScore : undefined,
        needsExtraPractice: Boolean(raw.needsExtraPractice),
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool Revision Session', err);
    }
  });

  app.post('/api/tools/learning-path', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 240) : '';
    const sourceText = typeof raw.sourceText === 'string' ? raw.sourceText.trim().slice(0, 28000) : '';
    if (!topic && !sourceText) {
      res.status(400).json({ error: 'Enter a topic or attach study material to build a Learning Path.' });
      return;
    }
    try {
      const result = await generateLearningPathAi({
        topic: topic || undefined,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : undefined,
        currentKnowledge: typeof raw.currentKnowledge === 'string' ? raw.currentKnowledge.slice(0, 600) : undefined,
        sourceText: sourceText || undefined,
        sourceTitle: typeof raw.sourceTitle === 'string' ? raw.sourceTitle.slice(0, 160) : undefined,
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool Learning Path', err);
    }
  });

  app.post('/api/tools/learning-path/adapt', async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }
    const raw = req.body as Record<string, unknown>;
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 240) : '';
    const currentStageTitle = typeof raw.currentStageTitle === 'string' ? raw.currentStageTitle.trim().slice(0, 160) : '';
    if (!topic || !currentStageTitle) {
      res.status(400).json({ error: 'Topic and current stage title are required to adapt the learning path.' });
      return;
    }
    try {
      const result = await adaptLearningPathAi({
        topic,
        subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : 'General Studies',
        currentStageTitle,
        nextStageTitle: typeof raw.nextStageTitle === 'string' ? raw.nextStageTitle.slice(0, 160) : '',
        scorePercent: typeof raw.scorePercent === 'number' ? raw.scorePercent : 70,
        missedPrompts: Array.isArray(raw.missedPrompts)
          ? raw.missedPrompts.filter((m): m is string => typeof m === 'string').slice(0, 6)
          : [],
        language: typeof raw.language === 'string' ? raw.language.slice(0, 40) : undefined,
        profile: sanitizeProfile(raw.profile),
      });
      res.json(result);
    } catch (err) {
      sendAiRouteError(res, 'Tool Learning Path Adapt', err);
    }
  });

  app.all('/api/{*splat}', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Always return JSON (never Express default HTML) if JSON body parsing or any /api middleware throws
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    const e = err as { status?: number; statusCode?: number; message?: string };
    const rawStatus = e?.status ?? e?.statusCode ?? (err instanceof SyntaxError ? 400 : 500);
    const safeStatus = [403, 502, 503, 504].includes(rawStatus) ? 500 : rawStatus;
    const message = err instanceof SyntaxError
      ? 'Invalid JSON in request body.'
      : e?.message || 'Unexpected API error.';
    res.status(safeStatus).json({ error: message });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`ThinkAgain server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
