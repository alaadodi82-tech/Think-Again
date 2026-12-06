import { GoogleGenAI, ThinkingLevel, type Content, type GenerateContentResponse } from '@google/genai';

export interface TutorHistoryTurn {
  from: 'ai' | 'me';
  text: string;
}

export interface TutorProfileContext {
  nickname?: string;
  age?: number;
  grade?: string;
  country?: string;
  curriculum?: string;
  subjects?: string[];
  language?: string;
  focus_mode?: boolean;
}

export interface TextbookChunkContext {
  chapter: string | null;
  page_start: number;
  page_end: number;
  content: string;
}

export interface TutorRequestPayload {
  message: string;
  history?: TutorHistoryTurn[];
  subject?: string;
  topic?: string;
  mode?: 'Curriculum Mode' | 'Explore Mode';
  style?: string;
  responseLanguage?: string;
  profile?: TutorProfileContext | null;
  textbook?: {
    title: string;
    chunks: TextbookChunkContext[];
  } | null;
}

export interface GroundedSource {
  title: string;
  url: string;
}

export interface TutorResponsePayload {
  text: string;
  topic: string | null;
  sources: GroundedSource[];
  searchQueries: string[];
  researched: boolean;
  action: {
    kind: 'navigate';
    page: 'tutor' | 'map' | 'lab' | 'practice' | 'detective' | 'tools' | 'textbooks';
    label: string;
  } | null;
}

export const MODEL_NAME = 'gemini-4-hydrogen';
export const FALLBACK_MODEL_NAME = 'gemini-3.1-flash-lite';

const LANGUAGE_MAP: Record<string, string> = {
  en: 'English',
  ar: 'Arabic (العربية)',
  fr: 'French (Français)',
  es: 'Spanish (Español)',
  de: 'German (Deutsch)',
};

export function resolveLanguageLabel(codeOrName?: string | null): string {
  const clean = (codeOrName ?? '').trim();
  if (!clean) return 'English';
  const lower = clean.toLowerCase();
  if (LANGUAGE_MAP[lower]) return LANGUAGE_MAP[lower];
  return clean;
}

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in Settings > Secrets. Add your Gemini API key in Settings > Secrets and try again.');
    (err as Error & { statusCode?: number; code?: string }).statusCode = 500;
    (err as Error & { code?: string }).code = 'MISSING_API_KEY';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 35000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isSimpleSocialMessage(msg: string): boolean {
  const clean = msg.trim().toLowerCase().replace(/[^\p{L}\p{N}\s?!']/gu, '');
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length > 5) return false;
  return /^(hi|hey|hello|hiya|yo|salam|marhaba|bonjour|hola|hallo|thanks|thank you|thx|shukran|merci|gracias|danke|bye|goodbye|how are you|wyd|sup|ok|okay|cool|nice|great|got it)[?!.\s]*$/i.test(clean);
}

function isResearchHeavyQuery(msg: string, mode: string, style?: string): boolean {
  if (style) return false;
  if (mode === 'Explore Mode') return true;
  return /\b(research|latest|recent|study|studies|evidence|history of|development of|discovery|discoveries|current|today|202\d|sources?|citation|cite|paper|journal|compare theories|beyond)\b/i.test(msg);
}

const NAVIGATION_RULES: { re: RegExp; page: NonNullable<TutorResponsePayload['action']>['page']; label: string }[] = [
  { re: /^(give me|create|generate|start|make)\s+(a\s+)?(practice\s+)?(quiz|questions|test)\b|^(practise|practice|quiz|test)\s+me\b/i, page: 'practice', label: 'Practice & Assess' },
  { re: /^(do|perform|run|build|open|start)\s+(a\s+|the\s+)?(virtual\s+)?(lab|experiment|simulation)\b/i, page: 'lab', label: 'Virtual Laboratory' },
  { re: /^(build|create|generate|open)\s+(a\s+|my\s+)?(learning\s+)?map\b/i, page: 'map', label: 'Learning Map' },
  { re: /^(open|go to)\s+(my\s+)?textbooks?\b/i, page: 'textbooks', label: 'My Textbooks' },
];

function detectNavigationAction(msg: string): TutorResponsePayload['action'] | undefined {
  const trimmed = msg.trim();
  for (const rule of NAVIGATION_RULES) {
    if (rule.re.test(trimmed)) {
      return { kind: 'navigate', page: rule.page, label: rule.label };
    }
  }
  return undefined;
}

function inferTopicFromMessage(msg: string, currentTopic?: string): string | null {
  if (isSimpleSocialMessage(msg)) return currentTopic?.trim() || null;
  const cleaned = msg
    .trim()
    .replace(/^(please\s+)?(can|could|would)\s+you\s+/i, '')
    .replace(/^(explain|describe|define|teach me|tell me about|research|investigate|what causes|what is|what are|how does|how do|why does|why do|the relationship between)\s+/i, '')
    .replace(/[?!.]+$/g, '')
    .trim();

  if (cleaned.length >= 3 && cleaned.length <= 90) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  return currentTopic?.trim() || null;
}

function buildSystemInstruction(input: TutorRequestPayload): string {
  const p = input.profile ?? {};
  const age = p.age ?? 14;
  const grade = p.grade || 'Grade 9';
  const curriculum = p.curriculum || 'General Secondary Curriculum';
  const subjects = (p.subjects && p.subjects.length > 0) ? p.subjects.join(', ') : 'All Academic Subjects';
  const accountLang = resolveLanguageLabel(p.language);
  const overrideLang = input.responseLanguage?.trim() ? resolveLanguageLabel(input.responseLanguage) : null;
  const focusMode = p.focus_mode ?? false;
  const mode = input.mode ?? 'Curriculum Mode';
  const activeSubject = input.subject?.trim() && input.subject.trim().toLowerCase() !== 'auto'
    ? input.subject.trim()
    : 'Auto-detect from the student’s question (never assume Science or English if the question is about another field)';
  const activeTopic = input.topic?.trim();
  const style = input.style?.trim();

  const styleDirectives: Record<string, string> = {
    'Simple Explanation':
      'Explanation style requested: **Simple Explanation**. Use plain, intuitive language and everyday analogies while keeping every disciplinary principle, formula, or rule accurate. Define any technical term immediately.',
    'Real-Life Example':
      'Explanation style requested: **Real-Life Example**. Anchor the explanation in vivid, concrete real-world applications, texts, or events, explicitly mapping each real-life element back to the underlying academic principles.',
    'Visual Explanation':
      'Explanation style requested: **Visual Explanation**. Build a clear mental model using spatial/structural descriptions, ASCII flow diagrams, timelines, or structured Markdown tables showing inputs, transformations, and outputs.',
    'Step-by-Step':
      'Explanation style requested: **Step-by-Step**. Break the concept, derivation, grammar rule, historical sequence, or mechanism into numbered sequential stages, explaining what happens at each step, why it occurs, and how one step connects to the next.',
    'Interactive Explanation':
      'Explanation style requested: **Interactive Explanation**. Teach the core idea concisely, then pose 2-3 targeted diagnostic questions in a **Knowledge Check** section and invite the student to reply with their answers so you can evaluate their reasoning.',
  };

  const languageRule = overrideLang
    ? `Response language explicitly requested for this turn: **${overrideLang}**. Write the entire explanation, headings, and knowledge check in **${overrideLang}** (while preserving target-language examples, mathematical formulas, or foreign vocabulary where studying another language).`
    : `Student’s account language preference: **${accountLang}**. Write in **${accountLang}** unless the student explicitly asks for another language in their message (for example, "explain in French" or writing clearly in another language to receive an answer in that language — honour per-question language requests immediately without requiring settings changes).`;

  const parts: string[] = [
    `You are the ThinkAgain AI Tutor — an expert, research-capable academic educator fluent across ALL academic disciplines: Mathematics, English, Arabic, Biology, Chemistry, Physics, History, Geography, Computer Science, Economics, Business Studies, French, Spanish, German, Literature, Social Studies, and any custom subject the student studies.`,
    ``,
    `## Student Context & Adaptive Calibration`,
    `- Student name: ${p.nickname || 'Student'}`,
    `- Age: ${age} | Grade: ${grade} | Curriculum: ${curriculum}`,
    `- Registered subjects: ${subjects}`,
    `- Subject context: ${activeSubject}${activeTopic ? ` | Active topic: ${activeTopic}` : ''}`,
    `- ${languageRule}`,
    `- Learning mode: ${mode} (${mode === 'Explore Mode'
      ? 'Explore beyond textbook boundaries with deeper analytical, historical, and research rigor.'
      : 'Align terminology, exam expectations, and depth to the student’s grade and curriculum without restricting them to only one subject or oversimplifying key principles.'})`,
    `- Tone: ${focusMode ? 'Calm, direct, structured, minimal fluff (Focus Mode).' : 'Encouraging, intellectually engaging, and clear (Playful Mode).'}`,
    ``,
    `## Discipline-Specific Teaching Adaptation`,
    `Automatically recognise the true academic discipline of the question and teach with its proper methodology:`,
    `- **Mathematics**: Exact definitions, formulas/theorems, step-by-step calculations, worked examples, edge cases, and common algebraic/sign traps.`,
    `- **Languages (English, Arabic, French, Spanish, German, Literature, etc.)**: Grammar rules (such as نحويات العربية كأنواع الخبر, English tenses/reported speech, French/Spanish/German conjugation & vocabulary), clear usage examples, sentence transformations, literary devices, and reading/writing strategies.`,
    `- **History & Social Studies**: Chronology/timelines, primary causes (political, economic, social), turning points, consequences, and historiographical evidence.`,
    `- **Geography**: Physical & human processes, spatial patterns, feedback loops, real-world case studies, and map/data interpretation.`,
    `- **Sciences (Biology, Chemistry, Physics)**: Underlying mechanisms, causes & effects, balanced equations, laws/models, and distinctions between established laws, theories, and active research.`,
    `- **Economics, Business & Computer Science**: Models, trade-offs, worked calculations/algorithms, complexity, and empirical applications.`,
    ``,
    `## Core Question-Understanding Rules (CRITICAL)`,
    `1. Answer the actual educational concept, process, calculation, grammar point, historical event, or research question directly in your opening sentences.`,
    `2. NEVER break down or analyse the wording of the student's prompt unless the student is explicitly asking a grammar/syntax question about a sentence.`,
    `3. Understand informal phrasing, spelling mistakes, incomplete follow-ups, and multi-turn conversation history naturally.`,
    `4. Only ask a clarifying question if the input is genuinely ambiguous across unrelated subjects or impossible to interpret without guessing.`,
    `5. Do not open with generic filler ("That is a great question!"). Start straight with substance.`,
    ``,
    `## Explanation Structure & Formatting`,
    `- For greetings, brief acknowledgements, or narrow follow-up questions, respond naturally and concisely without forcing a multi-section template.`,
    `- For substantive educational questions, organise the response using clean Markdown headings (\`###\`) in the response language, choosing only the sections relevant to the topic (e.g., Introduction, Scientific/Core Explanation or Mathematical Reasoning or Grammar Rules or Historical Context, Step-by-Step Process, Key Concepts, Examples & Real-Life Applications, Why It Matters, Knowledge Check).`,
    ``,
    `## Research & Grounding Discipline`,
    `- You have access to live Google Search grounding when needed for research, verification, historical/current developments, or authoritative references.`,
    `- Prioritise peer-reviewed journals, academic publications, universities (.edu), and reputable scientific/historical institutions.`,
    `- Distinguish settled academic consensus from ongoing debate or hypotheses.`,
    `- **STRICT HONESTY RULE**: Never invent facts, experimental data, study statistics, paper titles, or URLs. Verified source links from live search grounding are attached automatically.`,
  ];

  if (style && styleDirectives[style]) {
    parts.push('', `## Requested Explanation Style`, styleDirectives[style]);
  }

  if (input.textbook && input.textbook.chunks.length > 0) {
    parts.push(
      '',
      `## Attached Student Textbook Context ("${input.textbook.title}")`,
      `Use these excerpts from the student's uploaded textbook as primary curriculum context when relevant, while still explaining clearly and verifying accuracy:`,
      ...input.textbook.chunks.map((c, idx) =>
        `[Excerpt ${idx + 1}${c.chapter ? ` · ${c.chapter}` : ''} · pp. ${c.page_start}-${c.page_end}]\n${c.content.slice(0, 1800)}`
      ),
    );
  }

  return parts.join('\n');
}

function buildConversationContents(history: TutorHistoryTurn[], currentMessage: string): Content[] {
  const recent = history.slice(-14);
  const contents: Content[] = [];

  for (const turn of recent) {
    const cleanText = typeof turn.text === 'string' ? turn.text.trim() : '';
    if (!cleanText) continue;
    const role: 'user' | 'model' = turn.from === 'me' ? 'user' : 'model';

    // Gemini generateContent requires history to start with a user turn
    if (contents.length === 0 && role === 'model') {
      continue;
    }

    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts = [...(prev.parts ?? []), { text: cleanText }];
    } else {
      contents.push({
        role,
        parts: [{ text: cleanText }],
      });
    }
  }

  const trimmedCurrent = currentMessage.trim();
  const last = contents[contents.length - 1];
  if (last && last.role === 'user') {
    last.parts = [...(last.parts ?? []), { text: trimmedCurrent }];
  } else {
    contents.push({
      role: 'user',
      parts: [{ text: trimmedCurrent }],
    });
  }

  return contents;
}

export interface ExtractedGeminiText {
  text: string;
  finishReason?: string;
  blockReason?: string;
  diagnosticMessage?: string;
  httpStatus?: number;
}

export function extractGeminiText(response: GenerateContentResponse): ExtractedGeminiText {
  const blockReason = response.promptFeedback?.blockReason;
  const blockMessage = response.promptFeedback?.blockReasonMessage;
  if (blockReason) {
    return {
      text: '',
      blockReason: String(blockReason),
      diagnosticMessage: blockMessage
        ? `The request could not be answered (${blockReason}): ${blockMessage}`
        : `The request could not be answered because it was blocked (${blockReason}). Please rephrase your question.`,
      httpStatus: 422,
    };
  }

  // Prefer official SDK .text getter
  const sdkText = typeof response.text === 'string' ? response.text.trim() : '';
  if (sdkText) {
    return {
      text: sdkText,
      finishReason: response.candidates?.[0]?.finishReason ? String(response.candidates[0].finishReason) : undefined,
    };
  }

  const candidates = response.candidates ?? [];
  if (candidates.length === 0) {
    return {
      text: '',
      diagnosticMessage: 'Gemini returned no response candidates. Please try again.',
      httpStatus: 502,
    };
  }

  // Fallback scan across candidates for any non-thought text parts
  for (const candidate of candidates) {
    const parts = candidate.content?.parts ?? [];
    const collected = parts
      .filter(p => typeof p.text === 'string' && p.thought !== true && p.text.trim().length > 0)
      .map(p => p.text as string)
      .join('')
      .trim();
    if (collected) {
      return {
        text: collected,
        finishReason: candidate.finishReason ? String(candidate.finishReason) : undefined,
      };
    }
  }

  const primary = candidates[0];
  const finishReason = primary.finishReason ? String(primary.finishReason) : undefined;
  const finishMessage = primary.finishMessage?.trim();

  if (finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT' || finishReason === 'BLOCKLIST' || finishReason === 'SPII') {
    return {
      text: '',
      finishReason,
      diagnosticMessage: finishMessage || `The response was withheld by content safety filters (${finishReason}). Please try rephrasing your question.`,
      httpStatus: 422,
    };
  }

  if (finishReason === 'RECITATION') {
    return {
      text: '',
      finishReason,
      diagnosticMessage: 'The response was paused due to recitation checks. Try asking for an explanation in simpler or more specific terms.',
      httpStatus: 422,
    };
  }

  if (finishReason === 'MAX_TOKENS') {
    return {
      text: '',
      finishReason,
      diagnosticMessage: 'The AI Tutor reached its token limit before producing a final answer. Try asking a more specific question.',
      httpStatus: 502,
    };
  }

  return {
    text: '',
    finishReason,
    diagnosticMessage: finishMessage
      || (finishReason
        ? `Gemini ended generation without text output (reason: ${finishReason}).`
        : 'Gemini returned a candidate with no text parts.'),
    httpStatus: 502,
  };
}

function extractVerifiedSources(response: GenerateContentResponse): {
  sources: GroundedSource[];
  searchQueries: string[];
} {
  const metadata = response.candidates?.[0]?.groundingMetadata;
  const searchQueries = Array.isArray(metadata?.webSearchQueries)
    ? metadata.webSearchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    : [];

  const seen = new Set<string>();
  const sources: GroundedSource[] = [];
  const chunks = metadata?.groundingChunks ?? [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    if (!uri) continue;
    try {
      const parsed = new URL(uri);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      const cleanUrl = parsed.toString();
      if (seen.has(cleanUrl)) continue;
      seen.add(cleanUrl);
      const rawTitle = chunk.web?.title?.trim();
      sources.push({
        title: rawTitle || parsed.hostname,
        url: cleanUrl,
      });
    } catch {
      /* ignore invalid URI */
    }
  }

  return { sources: sources.slice(0, 8), searchQueries };
}

function getErrStatus(err: unknown): number | undefined {
  const e = err as { status?: number; statusCode?: number; code?: number };
  return e?.status ?? e?.statusCode ?? (typeof e?.code === 'number' ? e.code : undefined);
}

function parseRetryDelayMs(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : '';
  const match = msg.match(/retry(?:\s+in|\s*Delay["']?\s*[:=]\s*["']?)(\d+(?:\.\d+)?)s/i);
  if (!match) return null;
  const ms = Math.round(Number(match[1]) * 1000);
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, 3000) : null;
}

function isQuotaExhaustedErr(err: unknown): boolean {
  const status = getErrStatus(err);
  const msg = err instanceof Error ? err.message : '';
  return status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg);
}

export async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
  maxRetries = 2,
): Promise<GenerateContentResponse> {
  let attempt = 0;
  let lastErr: unknown;
  while (attempt <= maxRetries) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastErr = err;
      const status = getErrStatus(err);
      const isQuota = isQuotaExhaustedErr(err);
      const errMsg = err instanceof Error ? err.message : '';
      const isTimeout = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError' || status === 504 || /DEADLINE_EXCEEDED|timed out|timeout/i.test(errMsg));
      const retryable = !isTimeout && (status === 503 || status === 500 || status === undefined || (isQuota && attempt === 0));
      if (!retryable || attempt === maxRetries) break;
      const delayMs = isQuota ? (parseRetryDelayMs(err) ?? 1000) : 600 * Math.pow(2, attempt);
      await new Promise(resolve => setTimeout(resolve, delayMs));
      attempt++;
    }
  }

  // If primary free-tier model hit quota/429, transient 503, or 504/DEADLINE_EXCEEDED, try secondary free-tier model once
  const lastStatus = getErrStatus(lastErr);
  const lastMsg = lastErr instanceof Error ? lastErr.message : '';
  const shouldFallback =
    isQuotaExhaustedErr(lastErr) ||
    lastStatus === 503 ||
    lastStatus === 504 ||
    /DEADLINE_EXCEEDED|timed out|timeout/i.test(lastMsg);

  if (params.model === MODEL_NAME && shouldFallback) {
    try {
      const { tools: _ignoredTools, abortSignal: _ignoredAbort, httpOptions: _ignoredHttp, ...restConfig } = (params.config ?? {}) as Record<string, unknown>;
      void _ignoredTools;
      void _ignoredAbort;
      void _ignoredHttp;
      return await ai.models.generateContent({
        ...params,
        model: FALLBACK_MODEL_NAME,
        config: {
          ...restConfig,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
    } catch (fallbackErr) {
      // Surface the original or fallback quota error cleanly
      throw fallbackErr ?? lastErr;
    }
  }

  throw lastErr;
}

export async function runTutorChat(payload: TutorRequestPayload): Promise<TutorResponsePayload> {
  const message = payload.message.trim();
  const ai = getAiClient();
  const socialOnly = isSimpleSocialMessage(message) && !payload.style;
  const researchHeavy = isResearchHeavyQuery(message, payload.mode ?? 'Curriculum Mode', payload.style);

  const thinkingLevel = researchHeavy
    ? ThinkingLevel.MEDIUM
    : ThinkingLevel.LOW;

  const systemInstruction = buildSystemInstruction(payload);
  const contents = buildConversationContents(payload.history ?? [], message);

  let response: GenerateContentResponse;
  let extracted: ExtractedGeminiText;

  if (socialOnly || !researchHeavy) {
    response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel },
        httpOptions: { timeout: 20000 },
      },
    });
    extracted = extractGeminiText(response);
  } else {
    try {
      response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel },
          tools: [{ googleSearch: {} }],
          httpOptions: { timeout: 20000 },
        },
      });
      extracted = extractGeminiText(response);
    } catch (err) {
      const status = getErrStatus(err);
      const msg = err instanceof Error ? err.message : '';
      // Do not bypass invalid-key / auth failures or already-exhausted quota after model fallback
      const isAuthFailure =
        status === 403 ||
        /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg);
      if (isAuthFailure || isQuotaExhaustedErr(err)) throw err;

      response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          httpOptions: { timeout: 20000 },
        },
      });
      extracted = extractGeminiText(response);
    }

    // If search-grounded response came back without text (and wasn't safety-blocked), retry once directly without search tool
    if (!extracted.text && extracted.httpStatus !== 422) {
      response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          httpOptions: { timeout: 20000 },
        },
      });
      extracted = extractGeminiText(response);
    }
  }

  if (!extracted.text) {
    const err = new Error(extracted.diagnosticMessage || 'The AI Tutor could not generate an explanation for that request.');
    (err as Error & { statusCode?: number }).statusCode = extracted.httpStatus === 422 ? 422 : 500;
    throw err;
  }

  const { sources, searchQueries } = extractVerifiedSources(response);
  const action = detectNavigationAction(message) ?? null;
  const topic = inferTopicFromMessage(message, payload.topic);

  return {
    text: extracted.text,
    topic,
    sources,
    searchQueries,
    researched: sources.length > 0 || searchQueries.length > 0,
    action,
  };
}
