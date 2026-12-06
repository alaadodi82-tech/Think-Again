import { ThinkingLevel, Type, type GenerateContentResponse } from '@google/genai';
import {
  extractGeminiText,
  generateWithRetry,
  getAiClient,
  MODEL_NAME,
  resolveLanguageLabel,
  type TutorProfileContext,
} from './tutor.ts';

function studentContextLine(profile?: TutorProfileContext | null, languageOverride?: string): {
  langLabel: string;
  grade: string;
  curriculum: string;
  age: number;
  subjects: string;
} {
  const langLabel = resolveLanguageLabel(languageOverride?.trim() || profile?.language || 'en');
  return {
    langLabel,
    grade: profile?.grade || 'Grade 9',
    curriculum: profile?.curriculum || 'General Secondary Curriculum',
    age: profile?.age ?? 14,
    subjects: profile?.subjects?.length ? profile.subjects.join(', ') : 'All Academic Subjects',
  };
}

function parseJsonResponse<T>(rawOrResponse: GenerateContentResponse | string | undefined, fallbackErr: string): T {
  let text: string | undefined;
  if (rawOrResponse && typeof rawOrResponse === 'object') {
    const extracted = extractGeminiText(rawOrResponse);
    if (!extracted.text) {
      const err = new Error(extracted.diagnosticMessage || fallbackErr);
      (err as Error & { statusCode?: number }).statusCode = extracted.httpStatus ?? 502;
      throw err;
    }
    text = extracted.text;
  } else if (typeof rawOrResponse === 'string') {
    text = rawOrResponse.trim();
  }
  if (!text) throw new Error(fallbackErr);
  try {
    return JSON.parse(text) as T;
  } catch {
    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    return JSON.parse(cleaned) as T;
  }
}

/* =========================== Practice & Assess =========================== */

export interface PracticeGenerateRequest {
  topic: string;
  subject?: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  questionTypes: string[];
  count: number;
  language?: string;
  sourceText?: string;
  profile?: TutorProfileContext | null;
}

export interface PracticeQuestionOut {
  id: string;
  type: string;
  subject: string;
  prompt: string;
  options?: string[];
  answer: number | string;
  explanation: string;
}

export interface PracticeGenerateResponse {
  needsClarification: boolean;
  clarificationQuestion?: string;
  suggestedTopics?: string[];
  detectedSubject: string;
  topic: string;
  language: string;
  questions: PracticeQuestionOut[];
}

export async function generatePracticeQuiz(req: PracticeGenerateRequest): Promise<PracticeGenerateResponse> {
  const ai = getAiClient();
  const ctx = studentContextLine(req.profile, req.language);
  const subjectInput = req.subject?.trim();
  const autoSubject = !subjectInput || subjectInput.toLowerCase() === 'auto';
  const count = Math.max(1, Math.min(12, Math.round(req.count || 5)));
  const allowedTypes = req.questionTypes.length > 0
    ? req.questionTypes
    : ['Multiple Choice', 'True or False', 'Short Answer'];
  const cleanSource = req.sourceText?.trim();

  const systemInstruction = [
    `You are ThinkAgain's expert academic assessment designer across ALL disciplines (Mathematics, English, Arabic, Biology, Chemistry, Physics, History, Geography, Computer Science, Economics, Business Studies, French, Spanish, German, Literature, Social Studies, and any custom subject).`,
    ``,
    `## Student Profile`,
    `- Age: ${ctx.age} | Grade: ${ctx.grade} | Curriculum: ${ctx.curriculum}`,
    `- Registered subjects: ${ctx.subjects}`,
    `- Target output language: **${ctx.langLabel}**`,
    ``,
    `## Subject Recognition & Ambiguity Rules (CRITICAL)`,
    `- Student's entered topic: "${req.topic.trim()}"`,
    `- Subject selection: ${autoSubject ? 'AUTO-DETECT from the topic (NEVER default blindly to Science or English!)' : `Explicitly selected: "${subjectInput}"`}`,
    cleanSource
      ? `- The student provided source study material below. Generate questions grounded directly in that material without asking for clarification.`
      : `- If Subject selection is AUTO-DETECT and the topic is genuinely ambiguous across unrelated subjects (for example: "mercury", "cells", "crane", "bank", "spring", "solution", "bond") or too vague ("help", "test", "anything", "topic", single generic word like "science" or "math"), set \`needsClarification\` to \`true\`, write a helpful \`clarificationQuestion\` in **${ctx.langLabel}**, provide 2-4 concrete \`suggestedTopics\`, and return an empty \`questions\` array.`,
    `- Otherwise, set \`needsClarification\` to \`false\`, identify the exact \`detectedSubject\` (e.g. Mathematics, English, Arabic, History, French, Chemistry, Economics, etc.), and generate **exactly ${count} questions** specifically focused on "${req.topic.trim()}".`,
    ``,
    `## Discipline Pedagogy & Language Adaptation`,
    `- Write ALL question prompts, instructions, multiple-choice options, model answers, and explanations in **${ctx.langLabel}**, EXCEPT keep target foreign-language words/sentences/examples intact when assessing another language (e.g., for French vocabulary tested in English, ask in English and test accurate French words; for Arabic grammar like أنواع الخبر, use authentic Arabic grammatical examples; for English reported speech tested in Arabic, instruct in Arabic while testing accurate English reported speech transformations).`,
    `- Adapt question style to the discipline:`,
    `  * Mathematics: real calculations, algebraic steps, fractions/equations, word problems with exact numeric/symbolic answers.`,
    `  * Languages: grammar transformations, sentence analysis, vocabulary usage, reading comprehension, error correction.`,
    `  * History: chronology, causes, consequences, primary turning points, historical interpretation.`,
    `  * Geography: physical/human mechanisms, spatial processes, cause-effect.`,
    `  * Sciences: mechanisms, balanced equations, laws, experimental reasoning.`,
    `- Allowed question types for this quiz: ${allowedTypes.join(', ')}. Use the exact type strings from that list.`,
    `- Difficulty level: **${req.difficulty}** tailored appropriately for ${ctx.grade}.`,
    `- For \`Multiple Choice\`: provide exactly 4 distinct options in \`options\`, set \`correctOptionIndex\` (0-3), and also set \`modelAnswer\` to the matching option text.`,
    `- For \`True or False\`: set \`options\` to empty array, set \`correctOptionIndex\` to -1, and set \`modelAnswer\` strictly to \`"True"\` or \`"False"\`.`,
    `- For \`Short Answer\`, \`Extended Response\`, \`Application\`, \`Exam-Style Questions\`: set \`options\` to empty array, set \`correctOptionIndex\` to -1, and put a thorough rubric/model answer in \`modelAnswer\`.`,
    ...(cleanSource ? ['', '## Source Study Material', cleanSource.slice(0, 20000)] : []),
  ].join('\n');

  const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: `Generate the assessment for topic "${req.topic.trim()}"${autoSubject ? '' : ` in subject "${subjectInput}"`}.`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          needsClarification: { type: Type.BOOLEAN },
          clarificationQuestion: { type: Type.STRING },
          suggestedTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
          detectedSubject: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                type: { type: Type.STRING },
                prompt: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctOptionIndex: { type: Type.INTEGER },
                modelAnswer: { type: Type.STRING },
                explanation: { type: Type.STRING },
              },
              required: ['id', 'type', 'prompt', 'options', 'correctOptionIndex', 'modelAnswer', 'explanation'],
            },
          },
        },
        required: ['needsClarification', 'detectedSubject', 'questions'],
      },
    },
  });

  const parsed = parseJsonResponse<{
    needsClarification: boolean;
    clarificationQuestion?: string;
    suggestedTopics?: string[];
    detectedSubject: string;
    questions: {
      id: string;
      type: string;
      prompt: string;
      options: string[];
      correctOptionIndex: number;
      modelAnswer: string;
      explanation: string;
    }[];
  }>(response, 'Could not generate quiz questions.');

  if (parsed.needsClarification) {
    return {
      needsClarification: true,
      clarificationQuestion: parsed.clarificationQuestion || 'Your topic could belong to multiple subjects. Could you clarify which subject or aspect you mean?',
      suggestedTopics: parsed.suggestedTopics ?? [],
      detectedSubject: parsed.detectedSubject || subjectInput || '',
      topic: req.topic.trim(),
      language: ctx.langLabel,
      questions: [],
    };
  }

  const finalSubject = parsed.detectedSubject?.trim() || (!autoSubject ? subjectInput! : 'General Studies');
  const questions: PracticeQuestionOut[] = (parsed.questions ?? []).slice(0, count).map((q, i) => {
    const isMc = q.type.toLowerCase().includes('multiple') || (Array.isArray(q.options) && q.options.length >= 2);
    const isTf = q.type.toLowerCase().includes('true');
    if (isMc && Array.isArray(q.options) && q.options.length >= 2) {
      const safeIdx = q.correctOptionIndex >= 0 && q.correctOptionIndex < q.options.length ? q.correctOptionIndex : 0;
      return {
        id: q.id || `q${i + 1}`,
        type: q.type,
        subject: finalSubject,
        prompt: q.prompt,
        options: q.options.slice(0, 4),
        answer: safeIdx,
        explanation: q.explanation,
      };
    }
    if (isTf) {
      const normalizedTf = /^f/i.test(q.modelAnswer.trim()) || /خطأ|faux|falso|falsch/i.test(q.modelAnswer) ? 'False' : 'True';
      return {
        id: q.id || `q${i + 1}`,
        type: 'True or False',
        subject: finalSubject,
        prompt: q.prompt,
        answer: normalizedTf,
        explanation: q.explanation,
      };
    }
    return {
      id: q.id || `q${i + 1}`,
      type: q.type,
      subject: finalSubject,
      prompt: q.prompt,
      answer: q.modelAnswer,
      explanation: q.explanation,
    };
  });

  return {
    needsClarification: false,
    detectedSubject: finalSubject,
    topic: req.topic.trim(),
    language: ctx.langLabel,
    questions,
  };
}

export interface GradeAnswerItem {
  id: string;
  type: string;
  prompt: string;
  modelAnswer: string;
  userAnswer: string;
}

export async function gradePracticeAnswers(req: {
  topic: string;
  subject: string;
  language?: string;
  profile?: TutorProfileContext | null;
  items: GradeAnswerItem[];
}): Promise<{ results: { id: string; correct: boolean; feedback: string }[] }> {
  if (!req.items.length) return { results: [] };
  const ai = getAiClient();
  const ctx = studentContextLine(req.profile, req.language);

  const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: JSON.stringify({ topic: req.topic, subject: req.subject, items: req.items }),
    config: {
      systemInstruction: `You are grading student quiz answers in "${req.subject}" on "${req.topic}". Grade fairly on conceptual, mathematical, grammatical, or historical accuracy (accept equivalent phrasings, synonyms, and different numeric notations like 0.5 vs 1/2). Mark blank or off-topic answers incorrect. Write concise, constructive \`feedback\` for each item in **${ctx.langLabel}**.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          results: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                correct: { type: Type.BOOLEAN },
                feedback: { type: Type.STRING },
              },
              required: ['id', 'correct', 'feedback'],
            },
          },
        },
        required: ['results'],
      },
    },
  });

  return parseJsonResponse<{ results: { id: string; correct: boolean; feedback: string }[] }>(
    response,
    'Could not grade open-ended answers.',
  );
}

/* =========================== Be the Detective =========================== */

export async function generateDetectiveCaseAi(req: {
  topic: string;
  subject?: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  count: number;
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ai = getAiClient();
  const ctx = studentContextLine(req.profile, req.language);
  const subjectInput = req.subject?.trim();
  const autoSubject = !subjectInput || subjectInput.toLowerCase() === 'auto';
  const mistakeCount = Math.max(2, Math.min(5, Math.round(req.count || 3)));

  const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: `Create a Be-the-Detective case on "${req.topic.trim()}"${autoSubject ? '' : ` (${subjectInput})`}.`,
    config: {
      systemInstruction: [
        `Create a "Be the Detective" academic challenge for a ${ctx.grade} student (${ctx.curriculum}) in **${ctx.langLabel}**.`,
        `Supported subjects: ALL subjects (Mathematics, English, Arabic, Biology, Chemistry, Physics, History, Geography, Economics, CS, French, Spanish, German, Literature, etc.).`,
        `${autoSubject ? 'Automatically detect the exact subject from the topic (never default blindly to Science).' : `Subject: ${subjectInput}`}`,
        `If the topic is genuinely ambiguous across unrelated subjects without context, set needsClarification=true and provide clarificationQuestion in ${ctx.langLabel}.`,
        `Otherwise set needsClarification=false and generate exactly 8 statements (id: "s1" to "s8"), where **exactly ${mistakeCount}** statements have subtle, educational misconceptions/errors (\`isMistake: true\`) and the rest are completely accurate (\`isMistake: false\`).`,
        `For every statement with \`isMistake: true\`, include a matching entry in \`mistakes\` with the exact same \`id\`, \`wrong\`, \`correct\`, and \`explanation\` — all written in **${ctx.langLabel}** (preserving target-language/math notation where needed).`,
        `Also provide 2 tailored \`tips\` for avoiding mistakes in this topic in **${ctx.langLabel}**.`,
      ].join('\n'),
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          needsClarification: { type: Type.BOOLEAN },
          clarificationQuestion: { type: Type.STRING },
          subject: { type: Type.STRING },
          topic: { type: Type.STRING },
          intro: { type: Type.STRING },
          statements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                text: { type: Type.STRING },
                isMistake: { type: Type.BOOLEAN },
              },
              required: ['id', 'text', 'isMistake'],
            },
          },
          mistakes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                wrong: { type: Type.STRING },
                correct: { type: Type.STRING },
                explanation: { type: Type.STRING },
              },
              required: ['id', 'wrong', 'correct', 'explanation'],
            },
          },
          tips: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['needsClarification', 'subject', 'topic', 'intro', 'statements', 'mistakes'],
      },
    },
  });

  const parsed = parseJsonResponse<{
    needsClarification: boolean;
    clarificationQuestion?: string;
    subject: string;
    topic: string;
    intro: string;
    statements: { id: string; text: string; isMistake: boolean }[];
    mistakes: { id: string; wrong: string; correct: string; explanation: string }[];
    tips?: string[];
  }>(response, 'Could not generate detective case.');

  if (parsed.needsClarification) {
    return parsed;
  }

  const mistakeIds = new Set((parsed.mistakes ?? []).map(m => m.id));
  const statements = (parsed.statements ?? []).map((s, idx) => {
    const id = s.id || `s${idx + 1}`;
    return { id, text: s.text, isMistake: mistakeIds.has(id) || s.isMistake };
  });

  return {
    needsClarification: false,
    subject: parsed.subject || (!autoSubject ? subjectInput! : 'General Studies'),
    topic: parsed.topic || req.topic.trim(),
    difficulty: req.difficulty,
    intro: parsed.intro,
    statements,
    mistakes: parsed.mistakes ?? [],
    tips: parsed.tips ?? [],
  };
}

/* =========================== Learning Map =========================== */

export async function generateLearningMapAi(req: {
  topic: string;
  subject?: string;
  mode: 'concept-map' | 'checklist';
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ai = getAiClient();
  const ctx = studentContextLine(req.profile, req.language);
  const subjectInput = req.subject?.trim();
  const autoSubject = !subjectInput || subjectInput.toLowerCase() === 'auto';

  if (req.mode === 'concept-map') {
    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Build a concept map for "${req.topic.trim()}"${autoSubject ? '' : ` in ${subjectInput}`}.`,
      config: {
        systemInstruction: [
          `Build an interactive Concept Map for a ${ctx.grade} student (${ctx.curriculum}) completely in **${ctx.langLabel}**.`,
          `Support any academic subject (Math, Languages, History, Geography, Science, CS, Economics, Business, Literature, etc.). ${autoSubject ? 'Auto-detect the true subject (do not assume Science).' : `Subject: ${subjectInput}`}`,
          `Return 8 well-structured ConceptNodes:`,
          `- 1 node with kind "core" (id "core", x: 50, y: 45, prereqs: [])`,
          `- 1 node with kind "prereq" (id "p1", x: 18, y: 20, prereqs: [])`,
          `- 3 nodes with kind "main" (ids "m1", "m2", "m3", prereqs: ["core"], spread across x: 24, 50, 76 and y: 68-76)`,
          `- 3 nodes with kind "sub" (ids "s1", "s2", "s3", connected via prereqs to ["m1"], ["m2"], ["m3"], spread across x: 24, 50, 76 and y: 88-92)`,
          `Keep node \`label\` concise (2-5 words) and all text in **${ctx.langLabel}**.`,
        ].join('\n'),
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            topic: { type: Type.STRING },
            subject: { type: Type.STRING },
            level: { type: Type.STRING },
            nodes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  label: { type: Type.STRING },
                  kind: { type: Type.STRING },
                  description: { type: Type.STRING },
                  objective: { type: Type.STRING },
                  prereqs: { type: Type.ARRAY, items: { type: Type.STRING } },
                  x: { type: Type.NUMBER },
                  y: { type: Type.NUMBER },
                },
                required: ['id', 'label', 'kind', 'description', 'objective', 'prereqs', 'x', 'y'],
              },
            },
          },
          required: ['topic', 'subject', 'level', 'nodes'],
        },
      },
    });
    return {
      mode: 'concept-map' as const,
      ...parseJsonResponse<Record<string, unknown>>(response, 'Could not generate concept map.'),
    };
  }

  const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: `Build an 8-item learning checklist for "${req.topic.trim()}"${autoSubject ? '' : ` in ${subjectInput}`}.`,
    config: {
      systemInstruction: [
        `Build a step-by-step Learning Checklist (8 items) for "${req.topic.trim()}" tailored to ${ctx.grade} (${ctx.curriculum}), completely in **${ctx.langLabel}**.`,
        `${autoSubject ? 'Auto-detect the exact subject (never assume Science).' : `Subject: ${subjectInput}`}`,
        `Each item must have specific, authentic concepts for this topic (not generic templates!), \`difficulty\` strictly one of "Foundation" | "Core" | "Stretch", and a suggested ThinkAgain \`activity\` in ${ctx.langLabel}.`,
      ].join('\n'),
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING },
          subject: { type: Type.STRING },
          level: { type: Type.STRING },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                concept: { type: Type.STRING },
                description: { type: Type.STRING },
                difficulty: { type: Type.STRING },
                activity: { type: Type.STRING },
              },
              required: ['id', 'concept', 'description', 'difficulty', 'activity'],
            },
          },
        },
        required: ['topic', 'subject', 'level', 'items'],
      },
    },
  });

  const parsed = parseJsonResponse<{
    topic: string;
    subject: string;
    level: string;
    items: { id: string; concept: string; description: string; difficulty: string; activity: string }[];
  }>(response, 'Could not generate learning checklist.');

  return {
    mode: 'checklist' as const,
    topic: parsed.topic,
    subject: parsed.subject,
    level: parsed.level,
    items: (parsed.items ?? []).map((it, i) => ({
      id: it.id || `c${i + 1}`,
      concept: it.concept,
      description: it.description,
      difficulty: (it.difficulty === 'Foundation' || it.difficulty === 'Stretch' ? it.difficulty : 'Core') as 'Foundation' | 'Core' | 'Stretch',
      activity: it.activity,
      status: 'todo' as const,
    })),
  };
}

/* =========================== Learning Tools =========================== */

export async function runLearningToolAi(req: {
  tool: 'summary' | 'flashcards' | 'teachback' | 'revision';
  topic: string;
  subject?: string;
  length?: 'Short' | 'Medium' | 'Detailed';
  studentExplanation?: string;
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ai = getAiClient();
  const ctx = studentContextLine(req.profile, req.language);
  const subjectInput = req.subject?.trim();
  const autoSubject = !subjectInput || subjectInput.toLowerCase() === 'auto';

  if (req.tool === 'summary') {
    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Create a ${req.length || 'Medium'} summary and 3-stage infographic for "${req.topic}"${autoSubject ? '' : ` (${subjectInput})`}.`,
      config: {
        systemInstruction: `Write a ${req.length || 'Medium'} academic summary and a 3-stage visual infographic breakdown for "${req.topic}" (${autoSubject ? 'auto-detect subject' : subjectInput}) for a ${ctx.grade} student, completely in **${ctx.langLabel}**.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subject: { type: Type.STRING },
            summary: { type: Type.STRING },
            infographicTitle: { type: Type.STRING },
            stages: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  badge: { type: Type.STRING },
                  label: { type: Type.STRING },
                },
                required: ['badge', 'label'],
              },
            },
            takeaway: { type: Type.STRING },
          },
          required: ['subject', 'summary', 'infographicTitle', 'stages', 'takeaway'],
        },
      },
    });
    return parseJsonResponse<Record<string, unknown>>(response, 'Could not generate summary.');
  }

  if (req.tool === 'flashcards') {
    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: `Generate 6 study flashcards for "${req.topic}"${autoSubject ? '' : ` (${subjectInput})`}.`,
      config: {
        systemInstruction: `Generate 6 high-value active-recall flashcards for "${req.topic}" (${autoSubject ? 'auto-detect subject' : subjectInput}) for a ${ctx.grade} student in **${ctx.langLabel}**. Each card has a clear question/prompt \`q\` and concise accurate answer \`a\`.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subject: { type: Type.STRING },
            cards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  q: { type: Type.STRING },
                  a: { type: Type.STRING },
                },
                required: ['q', 'a'],
              },
            },
          },
          required: ['title', 'subject', 'cards'],
        },
      },
    });
    return parseJsonResponse<Record<string, unknown>>(response, 'Could not generate flashcards.');
  }

  if (req.tool === 'teachback') {
    const response = await generateWithRetry(ai, {
      model: MODEL_NAME,
      contents: JSON.stringify({
        topic: req.topic,
        subject: autoSubject ? 'auto-detect' : subjectInput,
        studentExplanation: req.studentExplanation ?? '',
      }),
      config: {
        systemInstruction: `Evaluate the student's Teach-Back explanation of "${req.topic}" for a ${ctx.grade} student. Score accuracy 0-100, list up to 3 missing key points, and list misconceptions found (or state clearly that no misconceptions were found). Write ALL feedback in **${ctx.langLabel}**.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subject: { type: Type.STRING },
            accuracy: { type: Type.INTEGER },
            missing: { type: Type.ARRAY, items: { type: Type.STRING } },
            misconceptions: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['subject', 'accuracy', 'missing', 'misconceptions'],
        },
      },
    });
    return parseJsonResponse<Record<string, unknown>>(response, 'Could not evaluate Teach-Back.');
  }

  // revision plan + learning paths
  const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: `Create a personalised revision schedule and 3 learning paths around "${req.topic}" and subjects [${ctx.subjects}].`,
    config: {
      systemInstruction: `Generate 4 concrete revision items and 3 structured learning paths for a ${ctx.grade} student studying [${ctx.subjects}] focused on "${req.topic}", completely in **${ctx.langLabel}**.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          revisionItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                subject: { type: Type.STRING },
                reason: { type: Type.STRING },
                urgency: { type: Type.STRING },
              },
              required: ['topic', 'subject', 'reason', 'urgency'],
            },
          },
          learningPaths: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                goal: { type: Type.STRING },
                steps: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['goal', 'steps'],
            },
          },
        },
        required: ['revisionItems', 'learningPaths'],
      },
    },
  });
  return parseJsonResponse<Record<string, unknown>>(response, 'Could not generate revision plan.');
}

/* =========================== Virtual Laboratory =========================== */

export async function generateVirtualLabAi(req: {
  topic: string;
  subject?: string;
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ai = getAiClient();
  const ctx = studentContextLine(req.profile, req.language);
  const subjectInput = req.subject?.trim();
  const autoSubject = !subjectInput || subjectInput.toLowerCase() === 'auto';

  const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: `Design an interactive Virtual Laboratory experiment for "${req.topic.trim()}"${autoSubject ? '' : ` (${subjectInput})`}.`,
    config: {
      systemInstruction: [
        `Design an interactive Virtual Laboratory scene for a ${ctx.grade} student (${ctx.curriculum}) in **${ctx.langLabel}**.`,
        `Support ALL academic disciplines (Science, Math, History timelines/sorting, Geography cycles, Economics markets, Computer Science algorithms, Languages/grammar transformations).`,
        `First decide if the topic is too vague (e.g. "hi", "help", "science") — if so, set needsClarification=true and clarificationQuestion in ${ctx.langLabel}.`,
        `Otherwise set needsClarification=false and choose the best matching \`kind\` strictly from: "motion" | "circuit" | "cell" | "molecules" | "geometry" | "cycle" | "market" | "sorting".`,
        `IMPORTANT for interactive objects & triggers:`,
        `- Provide 3 to 5 \`objects\` positioned cleanly inside x: 10..80, y: 12..80, w: 12..20, h: 10..18 (and include \`kind: "slot"\` targets if objects should be dropped into slots, OR draggable items).`,
        `- Provide 1 to 2 \`variables\` (e.g. { name, min, max, step, unit, initial }) when sliders fit the topic (otherwise empty array).`,
        `- Provide 3 \`questions\` where each \`trigger\` uses \`"drop:*"\`, \`"drag:*"\`, \`"rotate:*"\`, or \`"slider:<exact variable.name>"\` so interacting with the scene reliably opens every question!`,
        `- Every \`title\`, \`subject\`, \`level\`, \`mission\`, \`objectives\`, object \`label\`, variable \`name\`, question \`triggerLabel\`, \`question\`, \`choices\`, \`hint\`, \`whyCorrect\`, \`misconception\`, and \`concepts\` must be written in **${ctx.langLabel}**!`,
      ].join('\n'),
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          needsClarification: { type: Type.BOOLEAN },
          clarificationQuestion: { type: Type.STRING },
          kind: { type: Type.STRING },
          title: { type: Type.STRING },
          topic: { type: Type.STRING },
          subject: { type: Type.STRING },
          level: { type: Type.STRING },
          mission: { type: Type.STRING },
          objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          objects: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                kind: { type: Type.STRING },
                label: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                w: { type: Type.NUMBER },
                h: { type: Type.NUMBER },
                rot: { type: Type.NUMBER },
              },
              required: ['id', 'kind', 'label', 'x', 'y', 'w', 'h', 'rot'],
            },
          },
          variables: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                min: { type: Type.NUMBER },
                max: { type: Type.NUMBER },
                step: { type: Type.NUMBER },
                unit: { type: Type.STRING },
                initial: { type: Type.NUMBER },
              },
              required: ['name', 'min', 'max', 'step', 'unit', 'initial'],
            },
          },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                trigger: { type: Type.STRING },
                triggerLabel: { type: Type.STRING },
                type: { type: Type.STRING },
                question: { type: Type.STRING },
                choices: { type: Type.ARRAY, items: { type: Type.STRING } },
                answer: { type: Type.STRING },
                tolerance: { type: Type.NUMBER },
                hint: { type: Type.STRING },
                whyCorrect: { type: Type.STRING },
                misconception: { type: Type.STRING },
                concept: { type: Type.STRING },
              },
              required: ['id', 'trigger', 'triggerLabel', 'type', 'question', 'answer', 'hint', 'whyCorrect', 'misconception', 'concept'],
            },
          },
          concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
          limitations: { type: Type.STRING },
        },
        required: ['needsClarification', 'kind', 'title', 'topic', 'subject', 'level', 'mission', 'objectives', 'objects', 'variables', 'questions', 'concepts'],
      },
    },
  });

  return parseJsonResponse<Record<string, unknown>>(response, 'Could not build virtual lab.');
}

export async function evaluateLabAnswerAi(req: {
  question: string;
  expectedAnswer: string;
  userAnswer: string;
  whyCorrect: string;
  misconception: string;
  language?: string;
  profile?: TutorProfileContext | null;
}): Promise<{ correct: boolean; closeMatch: boolean; message: string }> {
  const ai = getAiClient();
  const ctx = studentContextLine(req.profile, req.language);

  const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: JSON.stringify(req),
    config: {
      systemInstruction: `Evaluate whether the student's answer demonstrates understanding of the lab question. Be fair across equivalent phrasings in any language. Write \`message\` in **${ctx.langLabel}**, explaining why it is correct or gently addressing the misconception.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          correct: { type: Type.BOOLEAN },
          closeMatch: { type: Type.BOOLEAN },
          message: { type: Type.STRING },
        },
        required: ['correct', 'closeMatch', 'message'],
      },
    },
  });

  return parseJsonResponse<{ correct: boolean; closeMatch: boolean; message: string }>(
    response,
    'Could not evaluate lab answer.',
  );
}
