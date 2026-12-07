import { ThinkingLevel, Type, type GenerateContentResponse } from '@google/genai';
import {
  extractGeminiText,
  generateWithRetry,
  getAiClient,
  MODEL_NAME,
  resolveLanguageLabel,
  runCachedAiTask,
  runCoalescedAiTask,
  stableCacheKey,
  type TutorProfileContext,
} from './tutor.ts';

function buildStudentContext(profile?: TutorProfileContext | null, languageOverride?: string) {
  const langLabel = resolveLanguageLabel(languageOverride?.trim() || profile?.language || 'en');
  return {
    langLabel,
    nickname: profile?.nickname || 'Student',
    age: profile?.age ?? 14,
    grade: profile?.grade || 'Grade 9',
    curriculum: profile?.curriculum || 'General Secondary Curriculum',
    subjects: profile?.subjects?.length ? profile.subjects.join(', ') : 'All Academic Subjects',
    focusMode: Boolean(profile?.focus_mode),
  };
}

function parseToolJson<T>(response: GenerateContentResponse, fallbackError: string): T {
  const extracted = extractGeminiText(response);
  if (!extracted.text) {
    const err = new Error(extracted.diagnosticMessage || fallbackError);
    (err as Error & { statusCode?: number }).statusCode = extracted.httpStatus ?? 502;
    throw err;
  }
  const raw = extracted.text.trim();
  try {
    return JSON.parse(raw) as T;
  } catch {
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    return JSON.parse(cleaned) as T;
  }
}

function sourceDirective(sourceText?: string, sourceTitle?: string): string {
  const clean = sourceText?.trim();
  if (!clean) return '';
  return [
    ``,
    `## Student's Uploaded / Pasted Study Material${sourceTitle ? ` ("${sourceTitle}")` : ''}`,
    `CRITICAL INSTRUCTION: Base your output faithfully on the ACTUAL material below. Extract its real concepts, terminology, formulas, events, arguments, and examples rather than replacing it with generic textbook content.`,
    `--- BEGIN SOURCE MATERIAL ---`,
    clean.slice(0, 14000),
    `--- END SOURCE MATERIAL ---`,
  ].join('\n');
}

function subjectDirective(subject?: string): string {
  const clean = subject?.trim();
  if (!clean || clean.toLowerCase() === 'auto') {
    return 'Automatically detect the exact academic subject from the topic or material (supports Mathematics, Biology, Chemistry, Physics, English, Arabic, French, Spanish, German, History, Geography, Computer Science, Economics, Business Studies, Literature, Social Studies, and any other subject). Never default blindly to Science.';
  }
  return `Target academic subject: **${clean}**.`;
}

/* ============================ 1. SMART SUMMARY ============================ */

export interface SmartSummaryRequest {
  topic?: string;
  subject?: string;
  length: 'Short' | 'Medium' | 'Detailed';
  sourceText?: string;
  sourceTitle?: string;
  language?: string;
  profile?: TutorProfileContext | null;
}

export async function generateSmartSummaryAi(req: SmartSummaryRequest) {
  const ctx = buildStudentContext(req.profile, req.language);
  const topicLabel = req.topic?.trim() || req.sourceTitle?.trim() || 'Uploaded Study Material';

  const cacheKey = stableCacheKey('tool-summary', {
    topic: topicLabel.toLowerCase(),
    subject: req.subject?.trim().toLowerCase() || 'auto',
    length: req.length,
    lang: ctx.langLabel,
    grade: ctx.grade,
    sourceHead: req.sourceText?.trim().slice(0, 400) ?? '',
    sourceLen: req.sourceText?.trim().length ?? 0,
  });

  return runCachedAiTask(cacheKey, 5 * 60_000, async () => {
    const ai = getAiClient();

    const lengthRule =
      req.length === 'Short'
        ? 'Keep each explanation concise and scannable (2-3 crisp sections, key definitions, 4-5 high-impact takeaways).'
        : req.length === 'Detailed'
          ? 'Provide deep, comprehensive academic coverage (4-6 thorough sections with subheadings, complete definitions, formulas/rules, multiple worked examples, detailed comparisons, and 6-8 takeaways).'
          : 'Provide balanced, thorough coverage (3-4 structured sections, core definitions, formulas when relevant, clear examples, comparisons, and 5-6 takeaways).';

    const systemInstruction = [
      `You are ThinkAgain's Smart Summary Engine across ALL academic subjects.`,
      `Student context: Age ${ctx.age}, ${ctx.grade}, ${ctx.curriculum}. Tone: ${ctx.focusMode ? 'focused and direct' : 'clear, engaging, and encouraging'}.`,
      subjectDirective(req.subject),
      `Write EVERY heading, explanation, definition, comparison, example, and takeaway in **${ctx.langLabel}** (preserving authentic target-language quotes/terms or mathematical notation when studying languages or math).`,
      lengthRule,
      `Formatting rules:`,
      `- Use **bold** around important keywords inside \`bodyMarkdown\` and \`keyPoints\`.`,
      `- Include formulas/equations in \`formulas\` whenever relevant to Mathematics, Physics, Chemistry, Economics, or CS (return empty array if not applicable, e.g. History or Literature).`,
      `- Include meaningful comparisons/contrasts in \`comparisons\` (e.g. mitosis vs meiosis, ionic vs covalent, present perfect vs past simple, causes vs effects).`,
      `- Highlight the most critical exam/understanding facts in \`highlights\`.`,
      `- Also assemble \`fullMarkdown\` as a clean, well-organised Markdown document containing: main introduction, sections with \`###\` headings/subheadings, **Definitions & Terminology**, **Formulas & Equations** (if any), **Key Comparisons**, **Examples**, **Highlighted Facts**, and **Key Takeaways**.`,
      sourceDirective(req.sourceText, req.sourceTitle),
    ].join('\n');

    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Create a ${req.length} Smart Summary for: "${topicLabel}".`,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            detectedSubject: { type: Type.STRING },
            introduction: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  subheading: { type: Type.STRING },
                  bodyMarkdown: { type: Type.STRING },
                  keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['heading', 'bodyMarkdown', 'keyPoints'],
              },
            },
            definitions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING },
                },
                required: ['term', 'definition'],
              },
            },
            formulas: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  expression: { type: Type.STRING },
                  note: { type: Type.STRING },
                },
                required: ['label', 'expression', 'note'],
              },
            },
            comparisons: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  itemA: { type: Type.STRING },
                  itemB: { type: Type.STRING },
                  difference: { type: Type.STRING },
                },
                required: ['itemA', 'itemB', 'difference'],
              },
            },
            examples: { type: Type.ARRAY, items: { type: Type.STRING } },
            highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
            keyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
            fullMarkdown: { type: Type.STRING },
          },
          required: [
            'title',
            'detectedSubject',
            'introduction',
            'sections',
            'definitions',
            'formulas',
            'comparisons',
            'examples',
            'highlights',
            'keyTakeaways',
            'fullMarkdown',
          ],
        },
      },
    });

    return parseToolJson<Record<string, unknown>>(response, 'Could not generate Smart Summary.');
  });
}

/* ============================ 2. FLASHCARDS ============================ */

export interface FlashcardsRequest {
  topic?: string;
  subject?: string;
  count: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  cardTypes: string[];
  sourceText?: string;
  sourceTitle?: string;
  language?: string;
  profile?: TutorProfileContext | null;
}

export async function generateFlashcardsAi(req: FlashcardsRequest) {
  const ctx = buildStudentContext(req.profile, req.language);
  const count = Math.max(4, Math.min(20, Math.round(req.count || 8)));
  const types = req.cardTypes.length
    ? req.cardTypes
    : ['Definitions', 'Questions & Answers', 'Formulas', 'Comparisons', 'Vocabulary', 'Important Facts'];
  const topicLabel = req.topic?.trim() || req.sourceTitle?.trim() || 'Uploaded Study Material';

  const cacheKey = stableCacheKey('tool-flashcards', {
    topic: topicLabel.toLowerCase(),
    subject: req.subject?.trim().toLowerCase() || 'auto',
    count,
    difficulty: req.difficulty,
    types: [...types].sort(),
    lang: ctx.langLabel,
    grade: ctx.grade,
    sourceHead: req.sourceText?.trim().slice(0, 400) ?? '',
    sourceLen: req.sourceText?.trim().length ?? 0,
  });

  return runCachedAiTask(cacheKey, 5 * 60_000, async () => {
    const ai = getAiClient();

    const systemInstruction = [
      `You are ThinkAgain's Active-Recall Flashcard Generator.`,
      `Student context: Age ${ctx.age}, ${ctx.grade}, ${ctx.curriculum}.`,
      subjectDirective(req.subject),
      `Target language: **${ctx.langLabel}**.`,
      `Generate **exactly ${count} flashcards** at **${req.difficulty}** difficulty.`,
      `Mix the requested card types accurately: ${types.join(', ')}. Use the exact type label in each card's \`type\` field.`,
      `Rules for high-value flashcards:`,
      `- \`front\`: concise prompt, question, term, vocabulary word, comparison prompt, or formula name.`,
      `- \`back\`: accurate, memorable answer/explanation/formula + brief intuition.`,
      `- \`hint\`: short 1-line memory cue that helps the student recall before flipping.`,
      `- When source material is provided, build cards directly from the concepts, definitions, formulas, and facts inside that source material.`,
      sourceDirective(req.sourceText, req.sourceTitle),
    ].join('\n');

    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Generate ${count} ${req.difficulty} flashcards for: "${topicLabel}".`,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            detectedSubject: { type: Type.STRING },
            cards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  type: { type: Type.STRING },
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                  hint: { type: Type.STRING },
                },
                required: ['id', 'type', 'front', 'back', 'hint'],
              },
            },
          },
          required: ['title', 'detectedSubject', 'cards'],
        },
      },
    });

    return parseToolJson<Record<string, unknown>>(response, 'Could not generate flashcards.');
  });
}

/* ============================ 3. INFOGRAPHICS ============================ */

export interface InfographicRequest {
  topic?: string;
  subject?: string;
  layout: 'auto' | 'timeline' | 'cycle' | 'comparison' | 'classification' | 'cause-effect' | 'hierarchy';
  sourceText?: string;
  sourceTitle?: string;
  language?: string;
  profile?: TutorProfileContext | null;
}

export async function generateInfographicAi(req: InfographicRequest) {
  const ctx = buildStudentContext(req.profile, req.language);
  const topicLabel = req.topic?.trim() || req.sourceTitle?.trim() || 'Uploaded Study Material';

  const cacheKey = stableCacheKey('tool-infographic', {
    topic: topicLabel.toLowerCase(),
    subject: req.subject?.trim().toLowerCase() || 'auto',
    layout: req.layout,
    lang: ctx.langLabel,
    grade: ctx.grade,
    sourceHead: req.sourceText?.trim().slice(0, 400) ?? '',
    sourceLen: req.sourceText?.trim().length ?? 0,
  });

  return runCachedAiTask(cacheKey, 5 * 60_000, async () => {
    const ai = getAiClient();

    const layoutRule =
      req.layout === 'auto'
        ? `Choose the single best visual layout from: "timeline" | "cycle" | "comparison" | "classification" | "cause-effect" | "hierarchy" based on the subject matter (e.g. History -> timeline, Biology/Geography processes -> cycle, Grammar/Concepts contrast -> comparison, Taxonomy/Types -> classification, Historical/Scientific causes -> cause-effect, Organization/Math rules -> hierarchy).`
        : `Use the requested layout strictly: "${req.layout}".`;

    const systemInstruction = [
      `You are ThinkAgain's Visual Infographic Architect.`,
      `Student context: Age ${ctx.age}, ${ctx.grade}, ${ctx.curriculum}.`,
      subjectDirective(req.subject),
      `Write ALL text in **${ctx.langLabel}** (keep math expressions or foreign vocabulary clear and accurate).`,
      layoutRule,
      `Design structured data for a high-clarity vector SVG infographic:`,
      `- Provide 5 to 6 concise \`nodes\` (id: "n1".."n6").`,
      `- Keep \`badge\` short (1-2 words, e.g. "1789", "Step 1", "Cause", "Left", "Core"), \`title\` short (2-5 words), \`detail\` crisp (10-20 words), optional short \`metric\` (e.g. "2 ATP", "pH 7.4", "1789 CE").`,
      `- Choose \`iconKind\` from: "atom" | "book" | "calc" | "clock" | "globe" | "bolt" | "layers" | "target" | "check".`,
      `- For \`comparison\`: set \`group\` on each node to "left" (3 nodes) or "right" (3 nodes).`,
      `- For \`cause-effect\`: set \`group\` on each node to "cause" (3 nodes) or "effect" (3 nodes).`,
      `- For \`hierarchy\` or \`classification\`: set \`parentId\` ("root" for top branches, or "n1"/"n2" for sub-branches).`,
      `- Include meaningful directional \`connections\` between node ids and optional 1-2 word \`label\`.`,
      `- Include 1-3 key \`formulasOrRules\` when applicable (or key dates/grammar rules), plus a clear \`takeaway\`.`,
      sourceDirective(req.sourceText, req.sourceTitle),
    ].join('\n');

    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Design a structured ${req.layout} visual infographic for "${topicLabel}".`,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            detectedSubject: { type: Type.STRING },
            layout: { type: Type.STRING },
            centerLabel: { type: Type.STRING },
            nodes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  badge: { type: Type.STRING },
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  metric: { type: Type.STRING },
                  iconKind: { type: Type.STRING },
                  group: { type: Type.STRING },
                  parentId: { type: Type.STRING },
                },
                required: ['id', 'badge', 'title', 'detail', 'iconKind'],
              },
            },
            connections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  from: { type: Type.STRING },
                  to: { type: Type.STRING },
                  label: { type: Type.STRING },
                },
                required: ['from', 'to'],
              },
            },
            formulasOrRules: { type: Type.ARRAY, items: { type: Type.STRING } },
            takeaway: { type: Type.STRING },
          },
          required: [
            'title',
            'subtitle',
            'detectedSubject',
            'layout',
            'centerLabel',
            'nodes',
            'connections',
            'formulasOrRules',
            'takeaway',
          ],
        },
      },
    });

    return parseToolJson<Record<string, unknown>>(response, 'Could not generate visual infographic.');
  });
}

/* ============================ 4. TEACH BACK ============================ */

export async function generateTeachBackIntroAi(req: {
  topic?: string;
  subject?: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  sourceText?: string;
  sourceTitle?: string;
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ctx = buildStudentContext(req.profile, req.language);
  const topicLabel = req.topic?.trim() || req.sourceTitle?.trim() || 'Study Topic';

  const cacheKey = stableCacheKey('tool-tb-intro', {
    topic: topicLabel.toLowerCase(),
    subject: req.subject?.trim().toLowerCase() || 'auto',
    difficulty: req.difficulty,
    lang: ctx.langLabel,
    grade: ctx.grade,
  });

  return runCachedAiTask(cacheKey, 5 * 60_000, async () => {
    const ai = getAiClient();
    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Prepare a brief Teach-Back prompt for "${topicLabel}" at ${req.difficulty} level.`,
      config: {
        systemInstruction: [
          `You are ThinkAgain's Teach-Back Coach. Help a ${ctx.grade} student prepare to explain "${topicLabel}" in their own words without giving away the entire answer.`,
          subjectDirective(req.subject),
          `Write everything in **${ctx.langLabel}**.`,
          `Provide a brief 2-sentence introduction (\`briefIntro\`), 4 key concepts they should try to cover (\`keyConceptsToCover\`), and an encouraging prompt question (\`promptQuestion\`).`,
          sourceDirective(req.sourceText, req.sourceTitle),
        ].join('\n'),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedSubject: { type: Type.STRING },
            briefIntro: { type: Type.STRING },
            keyConceptsToCover: { type: Type.ARRAY, items: { type: Type.STRING } },
            promptQuestion: { type: Type.STRING },
          },
          required: ['detectedSubject', 'briefIntro', 'keyConceptsToCover', 'promptQuestion'],
        },
      },
    });

    return parseToolJson<Record<string, unknown>>(response, 'Could not prepare Teach-Back prompt.');
  });
}

export async function evaluateTeachBackAi(req: {
  topic: string;
  subject?: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  studentExplanation: string;
  sourceText?: string;
  previousAttempts?: { accuracy: number; missingConcepts: string[] }[];
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ai = getAiClient();
  const ctx = buildStudentContext(req.profile, req.language);

  return runCoalescedAiTask(
    stableCacheKey('tool-tb-eval', {
      topic: req.topic,
      difficulty: req.difficulty,
      studentExplanation: req.studentExplanation,
      lang: ctx.langLabel,
    }),
    async () => {
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: JSON.stringify({
          topic: req.topic,
          studentExplanation: req.studentExplanation,
          previousAttempts: req.previousAttempts ?? [],
        }),
        config: {
          systemInstruction: [
            `You are ThinkAgain's Constructive Teach-Back Evaluator for a ${ctx.grade} student (${ctx.curriculum}).`,
            subjectDirective(req.subject),
            `Write ALL feedback, scores, explanations, corrected explanation, and follow-up question in **${ctx.langLabel}**.`,
            `Evaluate the student's own-words explanation of "${req.topic}" thoroughly across 4 metrics (0-100): accuracy, clarity, terminology, completeness.`,
            `Rules:`,
            `- NEVER merely say an answer is wrong — always explain WHY constructively.`,
            `- List specific points in \`understoodCorrectly\`.`,
            `- List specific actionable advice in \`needsImprovement\`.`,
            `- List important omitted concepts in \`missingConcepts\`.`,
            `- For each misconception in \`misconceptions\`, provide \`claim\`, \`correction\`, and clear \`explanation\` of why.`,
            `- Provide a well-structured, model \`correctedExplanation\` written at the student's level.`,
            `- Generate a **${req.difficulty}** \`followUpQuestion\` to test deeper understanding, with a helpful \`hint\`.`,
            sourceDirective(req.sourceText),
          ].join('\n'),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedSubject: { type: Type.STRING },
              scores: {
                type: Type.OBJECT,
                properties: {
                  accuracy: { type: Type.INTEGER },
                  clarity: { type: Type.INTEGER },
                  terminology: { type: Type.INTEGER },
                  completeness: { type: Type.INTEGER },
                },
                required: ['accuracy', 'clarity', 'terminology', 'completeness'],
              },
              understoodCorrectly: { type: Type.ARRAY, items: { type: Type.STRING } },
              needsImprovement: { type: Type.ARRAY, items: { type: Type.STRING } },
              missingConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
              misconceptions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    claim: { type: Type.STRING },
                    correction: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['claim', 'correction', 'explanation'],
                },
              },
              correctedExplanation: { type: Type.STRING },
              followUpQuestion: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  difficulty: { type: Type.STRING },
                  hint: { type: Type.STRING },
                },
                required: ['question', 'difficulty', 'hint'],
              },
            },
            required: [
              'detectedSubject',
              'scores',
              'understoodCorrectly',
              'needsImprovement',
              'missingConcepts',
              'misconceptions',
              'correctedExplanation',
              'followUpQuestion',
            ],
          },
        },
      });

      return parseToolJson<Record<string, unknown>>(response, 'Could not evaluate Teach-Back explanation.');
    },
  );
}

export async function evaluateTeachBackFollowUpAi(req: {
  topic: string;
  subject?: string;
  followUpQuestion: string;
  studentAnswer: string;
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ai = getAiClient();
  const ctx = buildStudentContext(req.profile, req.language);

  return runCoalescedAiTask(
    stableCacheKey('tool-tb-followup', {
      topic: req.topic,
      q: req.followUpQuestion,
      a: req.studentAnswer,
      lang: ctx.langLabel,
    }),
    async () => {
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: JSON.stringify(req),
        config: {
          systemInstruction: `Evaluate the student's answer to the Teach-Back follow-up question on "${req.topic}" in **${ctx.langLabel}**. Be constructive, explain why if incomplete/incorrect, and include a brief deeper insight.`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              correct: { type: Type.BOOLEAN },
              feedback: { type: Type.STRING },
              deeperInsight: { type: Type.STRING },
            },
            required: ['correct', 'feedback', 'deeperInsight'],
          },
        },
      });

      return parseToolJson<Record<string, unknown>>(response, 'Could not evaluate follow-up answer.');
    },
  );
}

/* ============================ 5. REVISION SESSION ============================ */

export async function generateRevisionSessionAi(req: {
  topic: string;
  subject?: string;
  lastScore?: number;
  needsExtraPractice?: boolean;
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ctx = buildStudentContext(req.profile, req.language);

  const cacheKey = stableCacheKey('tool-revision-session', {
    topic: req.topic.trim().toLowerCase(),
    subject: req.subject?.trim().toLowerCase() || 'auto',
    extra: Boolean(req.needsExtraPractice),
    lang: ctx.langLabel,
    grade: ctx.grade,
  });

  return runCachedAiTask(cacheKey, 5 * 60_000, async () => {
    const ai = getAiClient();
    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Build a targeted spaced-repetition revision session for "${req.topic}" (${req.subject || 'auto'}). Previous score: ${req.lastScore ?? 75}%. Extra practice needed: ${Boolean(req.needsExtraPractice)}.`,
      config: {
        systemInstruction: [
          `Create a focused spaced-repetition revision session for a ${ctx.grade} student in **${ctx.langLabel}**.`,
          subjectDirective(req.subject),
          `If \`needsExtraPractice\` is true or \`lastScore\` < 70, focus specifically on clearing common traps and foundational steps.`,
          `Include:`,
          `- \`shortSummary\`: crisp 3-5 sentence refresher with **bold** key terms.`,
          `- \`flashcards\`: 4 quick active-recall cards (\`front\`, \`back\`).`,
          `- \`questions\`: 3 knowledge-check multiple-choice questions (4 \`options\`, \`correctIndex\` 0-3, \`explanation\`).`,
        ].join('\n'),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subject: { type: Type.STRING },
            shortSummary: { type: Type.STRING },
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                },
                required: ['front', 'back'],
              },
            },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  prompt: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['id', 'prompt', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['subject', 'shortSummary', 'flashcards', 'questions'],
        },
      },
    });

    return parseToolJson<Record<string, unknown>>(response, 'Could not generate revision session.');
  });
}

/* ============================ 6. LEARNING PATH ============================ */

export async function generateLearningPathAi(req: {
  topic?: string;
  subject?: string;
  currentKnowledge?: string;
  sourceText?: string;
  sourceTitle?: string;
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ctx = buildStudentContext(req.profile, req.language);
  const topicLabel = req.topic?.trim() || req.sourceTitle?.trim() || 'Uploaded Study Material';

  const cacheKey = stableCacheKey('tool-learning-path', {
    topic: topicLabel.toLowerCase(),
    subject: req.subject?.trim().toLowerCase() || 'auto',
    knowledge: req.currentKnowledge?.trim().toLowerCase() || '',
    lang: ctx.langLabel,
    grade: ctx.grade,
    sourceHead: req.sourceText?.trim().slice(0, 400) ?? '',
    sourceLen: req.sourceText?.trim().length ?? 0,
  });

  return runCachedAiTask(cacheKey, 5 * 60_000, async () => {
    const ai = getAiClient();
    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Generate a dynamic 7-stage personalized Learning Path for "${topicLabel}"${req.currentKnowledge ? `. Student's current knowledge: ${req.currentKnowledge}` : ''}.`,
      config: {
        systemInstruction: [
          `You are ThinkAgain's Personalized Learning Path Designer for a ${ctx.grade} student (${ctx.curriculum}).`,
          subjectDirective(req.subject),
          `Write ALL text in **${ctx.langLabel}**.`,
          `Dynamically analyze "${topicLabel}" and generate a complete 7-stage mastery pathway (never generic placeholders) using these exact progression tiers:`,
          `1. "Starting Knowledge"`,
          `2. "Prerequisite Concepts"`,
          `3. "Basic Understanding"`,
          `4. "Intermediate Concepts"`,
          `5. "Advanced Concepts"`,
          `6. "Application & Problem-Solving"`,
          `7. "Final Mastery Assessment"`,
          `For EACH stage include:`,
          `- \`id\` ("stage-1" .. "stage-7"), \`tier\`, \`title\`, clear \`explanation\`, 2-3 concrete \`objectives\`.`,
          `- 2-3 \`activities\` where each has \`label\` and \`target\` strictly from: "tutor" | "summary" | "flashcards" | "infographic" | "teachback" | "practice".`,
          `- 2 \`practiceQuestions\` with 4 \`options\`, \`answer\` (exact matching option text), and \`explanation\`.`,
          `- Also provide \`recommendedNextTopic\` for what the student should learn next after mastering this pathway.`,
          sourceDirective(req.sourceText, req.sourceTitle),
        ].join('\n'),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            detectedSubject: { type: Type.STRING },
            recommendedNextTopic: { type: Type.STRING },
            stages: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  tier: { type: Type.STRING },
                  title: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
                  activities: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        label: { type: Type.STRING },
                        target: { type: Type.STRING },
                      },
                      required: ['label', 'target'],
                    },
                  },
                  practiceQuestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        prompt: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        answer: { type: Type.STRING },
                        explanation: { type: Type.STRING },
                      },
                      required: ['id', 'prompt', 'options', 'answer', 'explanation'],
                    },
                  },
                },
                required: ['id', 'tier', 'title', 'explanation', 'objectives', 'activities', 'practiceQuestions'],
              },
            },
          },
          required: ['title', 'detectedSubject', 'recommendedNextTopic', 'stages'],
        },
      },
    });

    return parseToolJson<Record<string, unknown>>(response, 'Could not generate Learning Path.');
  });
}

export async function adaptLearningPathAi(req: {
  topic: string;
  subject: string;
  currentStageTitle: string;
  nextStageTitle: string;
  scorePercent: number;
  missedPrompts: string[];
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ai = getAiClient();
  const ctx = buildStudentContext(req.profile, req.language);

  return runCoalescedAiTask(
    stableCacheKey('tool-lp-adapt', {
      topic: req.topic,
      stage: req.currentStageTitle,
      score: req.scorePercent,
      missed: req.missedPrompts,
      lang: ctx.langLabel,
    }),
    async () => {
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: JSON.stringify(req),
        config: {
          systemInstruction: [
            `Adapt the student's Learning Path in "${req.subject}" on "${req.topic}" based on their score (${req.scorePercent}%) on "${req.currentStageTitle}", in **${ctx.langLabel}**.`,
            `If scorePercent < 70, set \`readiness\` to "reinforce", explain the specific gap in \`recommendation\`, provide a clearer bridge \`adjustedExplanation\` for "${req.nextStageTitle}", and generate 2 targeted \`extraPractice\` questions.`,
            `If scorePercent >= 70, set \`readiness\` to "advance", give a personalized bridge \`recommendation\` into "${req.nextStageTitle}", and return empty \`extraPractice\`.`,
          ].join('\n'),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              readiness: { type: Type.STRING },
              recommendation: { type: Type.STRING },
              adjustedExplanation: { type: Type.STRING },
              extraPractice: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    answer: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['id', 'prompt', 'options', 'answer', 'explanation'],
                },
              },
            },
            required: ['readiness', 'recommendation', 'adjustedExplanation', 'extraPractice'],
          },
        },
      });

      return parseToolJson<Record<string, unknown>>(response, 'Could not adapt Learning Path stage.');
    },
  );
}
