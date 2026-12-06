import type { StudentProfile } from '@/lib/supabase';

export type Intent =
  | 'greeting' | 'thanks' | 'farewell' | 'how-are-you' | 'mood-back'
  | 'smalltalk' | 'study-advice' | 'difficulty' | 'educational' | 'followup'
  | 'assistance' | 'learning-request' | 'clarification' | 'off-topic' | 'ambiguous';

export interface AiAction {
  kind: 'navigate';
  page: 'tutor' | 'map' | 'lab' | 'practice' | 'detective' | 'tools' | 'textbooks';
  anchor?: string;
  label: string;
}

export interface AiTurn {
  intent: Intent;
  topic: string | null;
  text: string;
  action?: AiAction;
  followUps?: string[];
}

export interface HistoryTurn { from: 'ai' | 'me'; text: string }

/* ------------------------ normalisation & fuzzy matching ------------------------ */

const norm = (s: string) =>
  ' ' + s.toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/([a-z])\1{2,}/g, '$1') // "heyyy" -> "hey", "sooo" -> "so"
    .replace(/[^\w\s?!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() + ' ';

/** Edit distance ≤ n between two words (spelling-tolerance). */
function close(a: string, b: string, n = 1): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > n) return false;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = old;
    }
  }
  return prev[b.length] <= n;
}

const tokens = (m: string) => m.trim().split(' ').filter(Boolean);

/** Words that must never match fuzzily — too many false friends (the/thx, you/yo, water/later). */
const STRICT = new Set(['the', 'and', 'you', 'your', 'are', 'can', 'what', 'how', 'why', 'when', 'where', 'is', 'it', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'with', 'my', 'me', 'i', 'do', 'does', 'so', 'ok']);

/** Contains `word`, tolerating realistic typos: shared first letter + edit distance. */
function hasWord(m: string, word: string): boolean {
  const w = tokens(m);
  if (word.includes(' ')) return word.split(' ').every(p => w.some(t => close(t, p, 1) && t[0] === p[0]));
  return w.some(t => {
    if (STRICT.has(t)) return t === word;
    if (word.length <= 3 || t.length <= 3) return t === word;
    return t[0] === word[0] && close(t, word, word.length > 5 ? 2 : 1);
  });
}

const hasAny = (m: string, words: string[]) => words.some(w => hasWord(m, w));
const hasAll = (m: string, words: string[]) => words.every(w => hasWord(m, w));

/* ------------------------ marker vocabularies ------------------------ */

const GREET = ['hi', 'hey', 'hello', 'hiya', 'salam', 'marhaba', 'yo', 'greetings'];
const BYE = ['bye', 'goodbye', 'farewell', 'later', 'night'];
const THANKS = ['thanks', 'thank', 'thx', 'shukran'];
const HAY = ['wyd', 'sup'];

const SMALLTALK = [
  'bored', 'tired', 'sleepy', 'hungry', 'happy', 'sad', 'excited', 'nervous',
  'weekend', 'weather', 'music', 'movie', 'movies', 'football', 'game', 'games',
  'joke', 'funny', 'riddle', 'story', 'netflix', 'song', 'hobby', 'hobbies', 'food',
];

const STUDY = [
  'study', 'studying', 'revise', 'revision', 'exam', 'exams', 'test', 'tests',
  'concentrate', 'concentration', 'focus', 'focus', 'distracted', 'distraction',
  'procrastinate', 'procrastinating', 'procrastination', 'organise', 'organize',
  'organised', 'organized', 'notes', 'memorise', 'memorize', 'memorising', 'memorizing',
  'motivation', 'motivated', 'motivate', 'habit', 'habits', 'schedule', 'timetable',
  'planner', 'flashcards', 'summarise', 'summarize', 'technique', 'techniques',
  'productivity', 'routine', 'plan', 'planning',
];

const DIFFICULTY = [
  'struggling', 'struggle', 'struggling', 'overwhelmed', 'stressed', 'stress',
  'anxious', 'anxiety', 'failing', 'hopeless', 'lost', 'confused', 'confusing',
  'hard', 'difficult', 'impossible', 'stuck', 'falling', 'behind', 'hate', 'panicking',
];

const ASSIST = ['help', 'assist', 'show', 'guide', 'walk', 'check', 'review', 'practise', 'practice', 'quiz'];

const QWORDS = ['what', 'why', 'how', 'when', 'where', 'which', 'who', 'explain', 'describe', 'define',
  'compare', 'difference', 'example', 'examples', 'meaning', 'mean', 'teach', 'tell', 'does', 'do', 'is', 'are', 'can'];

/** Broad school-subject vocabulary — used as one signal among many, never as a gate. */
const SUBJECT_WORDS = [
  'biology', 'physics', 'chemistry', 'maths', 'math', 'mathematics', 'history', 'geography',
  'english', 'arabic', 'french', 'spanish', 'economics', 'business', 'computer', 'art', 'music',
  'photosynthesis', 'cell', 'cells', 'atom', 'atoms', 'molecule', 'electron', 'force', 'forces',
  'energy', 'gravity', 'velocity', 'acceleration', 'fraction', 'fractions', 'algebra', 'geometry',
  'equation', 'equations', 'enzyme', 'enzymes', 'respiration', 'digestion', 'ecosystem', 'voltage',
  'current', 'circuit', 'acid', 'alkali', 'reaction', 'reaction', 'tectonic', 'volcano', 'climate',
  'revolution', 'war', 'civilisation', 'civilization', 'verb', 'noun', 'metaphor', 'essay', 'grammar',
  'probability', 'statistics', 'ratio', 'percentage', 'graph', 'market', 'inflation', 'supply', 'demand',
  'magnetism', 'electricity', 'momentum', 'gene', 'dna', 'protein', 'triangle', 'circle', 'theorem',
];

const REFERENCE = ['it', 'that', 'this', 'them', 'they', 'those', 'these', 'one', 'ones', 'second', 'third', 'first', 'same', 'again', 'more', 'another', 'also'];

/* ------------------------ topic extraction ------------------------ */

export function extractTopic(text: string): string | null {
  const quoted = text.match(/["“']([^"”']{3,60})["”']/);
  if (quoted) return quoted[1];
  const about = text.match(/\babout ([A-Za-z0-9 ,'’-]{3,60})/i);
  if (about) return about[1].replace(/[.?!]+$/, '').trim();
  const explain = text.match(/\b(?:explain|describe|define|teach me|tell me about)\s+(?:the\s+)?([A-Za-z0-9 ,'’-]{3,60})/i);
  if (explain) return explain[1].replace(/[.?!]+$/, '').trim();
  return null;
}

const topicFrom = (m: string): string => {
  const t = m
    .replace(/^\s*(what|whats|what's|why|how|when|where|explain|describe|define|teach me|tell me about|help me (with|understand)|give me an example of)\s*(is|are|does|do|about|the)?/i, '')
    .replace(/\?+$/, '')
    .replace(/\b(work|works|working|mean|means|exactly|please|in simple terms|to me)\b/gi, '')
    .trim();
  return t.length > 2 ? t : m.replace(/\?+$/, '').trim();
};

/* ------------------------ context helpers ------------------------ */

const lastTurn = (history: HistoryTurn[], from: 'ai' | 'me') =>
  [...history].reverse().find(h => h.from === from);

/** Best-effort topic carried by the conversation so far. */
function conversationTopic(history: HistoryTurn[]): string | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const t = history[i].from === 'ai' ? extractTopic(history[i].text) : extractTopic(history[i].text);
    if (t) return t;
  }
  return null;
}

const isShort = (raw: string) => raw.trim().split(/\s+/).filter(Boolean).length <= 5;

/* ------------------------ learning-request routes ------------------------ */

const learnReq: { re: RegExp; page: AiAction['page']; label: string }[] = [
  { re: /(practice|practise|quiz|test) (questions?|me)|give me (a )?(quiz|questions)|test me|questions on/i, page: 'practice', label: 'Practice & Assess' },
  { re: /(make|generate|create|build).{0,20}(flash ?cards?|concept ?map|mind ?map)/i, page: 'tools', label: 'Learning Tools' },
  { re: /(revision|revise|study) (plan|schedule|timetable)|plan (my )?(revision|studying)/i, page: 'tools', label: 'Revision Scheduler' },
  { re: /(do|perform|run|make|create|generate).{0,20}(experiment|simulation|virtual lab)|virtual (lab|experiment)/i, page: 'lab', label: 'Virtual Laboratory' },
  { re: /(learning )?(map|journey|path).{0,20}(for|on|about|of)|generate (a )?(learning )?map/i, page: 'map', label: 'Learning Map' },
  { re: /summar(y|ise|ize)|summaries/i, page: 'tools', label: 'Smart Summary' },
  { re: /(explain).{0,15}(chapter|unit|lesson)/i, page: 'tutor', label: 'AI Tutor' },
];

/* ------------------------ classification ------------------------ */

export interface Classification {
  intent: Intent;
  topic: string | null;
  learningRequest?: { page: AiAction['page']; label: string };
}

/**
 * Weighted multi-signal classification with conversation context and spelling
 * tolerance. Signals are scored rather than gated, so unseen phrasings still
 * land on the right behaviour; a genuinely unclear message asks for
 * clarification instead of guessing.
 */
export function classifyIntent(message: string, history: HistoryTurn[]): Classification {
  const raw = message.trim();
  const m = norm(raw);
  const w = tokens(m);
  const lastAi = lastTurn(history, 'ai');
  const ctxTopic = conversationTopic(history);

  // ---- strong single-signal social intents (checked first; cheapest, least ambiguous)
  if (hasAny(m, BYE)) return { intent: 'farewell', topic: null };
  if (hasAny(m, THANKS)) return { intent: 'thanks', topic: null };
  if (hasWord(m, 'how') && hasAll(m, ['are', 'you'])) return { intent: 'how-are-you', topic: null };
  if (hasAny(m, HAY) || /\bhow (is|are) (it going|your day|things)\b/.test(m)) return { intent: 'how-are-you', topic: null };

  // greeting + question in one breath ("hey, why is the sky blue?") → educational
  const greets = hasAny(m, GREET);
  if (greets && w.length <= 3) return { intent: 'greeting', topic: null };

  // ---- personal learning difficulty: a problem statement asking for guidance
  const firstPerson = /\b(i|i'm|im|i am|my|me|i've|ive|i feel|feeling)\b/.test(m);
  const diffHits = DIFFICULTY.filter(d => hasWord(m, d)).length;
  if (firstPerson && diffHits > 0 && !hasAny(m, QWORDS.slice(0, 8))) {
    return { intent: 'difficulty', topic: ctxTopic };
  }

  // ---- study advice: studying/how-to-learn talk, not a subject explanation
  const studyHits = STUDY.filter(s => hasWord(m, s)).length;
  const asksAdvice = /\b(how|what|any|give|tips|advice|best|should)\b/.test(m) || firstPerson;
  if (studyHits > 0 && asksAdvice && !hasAny(m, SUBJECT_WORDS)) {
    return { intent: 'study-advice', topic: ctxTopic };
  }

  // ---- follow-up: short reference to the previous exchange
  if (lastAi && ctxTopic) {
    const refHits = REFERENCE.filter(r => hasWord(m, r)).length;
    const refers = refHits > 0 || /^(and|what about|why|how|example|more|also|then)\b/.test(m.trim());
    if (refers && isShort(raw) && !greets) return { intent: 'followup', topic: ctxTopic };
  }

  // ---- clarification of the last answer
  const clarif = /\b(i (do(n'|)t|dont) understand|dont get it|don'?t get (it|this)|what do you mean|(can|could) you explain (that|it|this)? ?(differently|again|another way)|another example|in simple(r)? terms|huh\?|im confused|i'?m confused|explain (that|it|this) again|say that differently|too (hard|complex|complicated)|lost me)\b/;
  if (clarif.test(m) && lastAi) return { intent: 'clarification', topic: ctxTopic };

  // ---- task routing to other sections
  for (const lr of learnReq) if (lr.re.test(message)) {
    return { intent: 'learning-request', topic: null, learningRequest: { page: lr.page, label: lr.label } };
  }

  // ---- assistance requests without a topic → offer help
  if (firstPerson && hasAny(m, ASSIST) && w.length <= 6 && !hasAny(m, QWORDS.slice(0, 8))) {
    return { intent: 'assistance', topic: ctxTopic };
  }

  // ---- off-topic / everyday conversation
  const smallHits = SMALLTALK.filter(s => hasWord(m, s)).length;
  if (smallHits > 0 && studyHits === 0 && !hasAny(m, SUBJECT_WORDS)) {
    return { intent: 'off-topic', topic: null };
  }
  if (greets) return { intent: 'greeting', topic: null };

  // ---- educational: question structure, subject vocabulary, or topic-shaped input
  const qStarts = QWORDS.some(q => w[0] === q || w[0] === q + 's' || w[0] === q + "'");
  const subjectHits = SUBJECT_WORDS.filter(s => hasWord(m, s)).length;
  const asksHowItWorks = hasAll(m, ['how', 'work']) || hasAll(m, ['what', 'is']) || hasAll(m, ['why', 'does']) || hasAll(m, ['explain']);
  const words = w.length;
  const topicish = words <= 8 && /^[a-z0-9 ,'?!.:-]+$/.test(raw) && words >= 1;

  if ((qStarts || asksHowItWorks) && (subjectHits > 0 || words >= 3)) {
    return { intent: 'educational', topic: topicFrom(raw) };
  }
  if (subjectHits > 0 && topicish) return { intent: 'educational', topic: topicFrom(raw) };
  if (topicish && words === 1 && raw.length > 2) return { intent: 'educational', topic: raw.replace(/\?+$/, '').trim() };

  // short affirmation reacting to the previous answer
  if (lastAi && /^(ok|okay|cool|nice|great|awesome|interesting|got it|i see|makes sense|wow|sweet)\b/.test(m.trim())) {
    return { intent: 'mood-back', topic: null };
  }

  return { intent: 'ambiguous', topic: ctxTopic };
}

/* ------------------------------ Reply generation ----------------------------- */

function educationalReply(topic: string, profile: StudentProfile | null): AiTurn {
  const subject = (profile?.subjects ?? [])[0] ?? 'your subject';
  const t = topic.trim().replace(/\.$/, '');
  return {
    intent: 'educational',
    topic: t,
    text: `Let's break down ${t} for a ${profile?.grade ?? 'student'} following ${profile?.curriculum ?? 'your curriculum'}.\n\nWhat it is: ${t} is a concept worth mastering in ${subject}. At this level, focus on three things: (1) what it means in plain words, (2) why it happens or how it works, and (3) where you would use it in an exam question.\n\nA good first pass: describe ${t} in one sentence without any technical words. Once that sentence feels solid, layer the key terms on top — that is exactly how I will guide you.\n\nWant me to go step-by-step, give a real-life example, or check your current understanding with a quick question?`,
    followUps: ['Explain it more simply', 'Give me a real-life example', 'Quiz me on this'],
  };
}

export function respondToIntent(
  message: string,
  history: HistoryTurn[],
  profile: StudentProfile | null,
): AiTurn {
  const { intent, topic, learningRequest } = classifyIntent(message, history);
  const name = profile?.nickname ?? 'there';
  const playful = !(profile?.focus_mode ?? false);
  const arabic = profile?.language === 'ar';

  switch (intent) {
    case 'greeting':
      return { intent, topic: null, text: playful ? `Hey ${name}! How can I help you today?` : `Hello ${name}. What would you like to work on?` };
    case 'thanks':
      return { intent, topic: null, text: playful ? "You're welcome! Happy to help. Anything else you want to explore?" : "You're welcome. Shall we continue?" };
    case 'farewell':
      return { intent, topic: null, text: `Goodbye ${name}! Your progress is saved — come back whenever you're ready to continue.` };
    case 'how-are-you':
      return { intent, topic: null, text: "I'm doing well, thanks for asking! More importantly — how is the studying going? What would you like to explore today?" };
    case 'mood-back':
      return { intent, topic: null, text: 'Great! Where shall we go next — keep going with this topic, or try something new?' };

    case 'off-topic':
      return {
        intent,
        topic: null,
        text: /joke|funny/.test(message)
          ? (playful
            ? 'Why did the student eat their homework? Because the teacher said it was a piece of cake! Now — back to business, or shall we stay a little longer?'
            : 'I keep things focused on learning, but I appreciate the pause! Shall we continue with your topic?')
          : `No problem — we can just chat. ${/bored|tired|sleepy/.test(message) ? 'Low energy is completely normal. ' : ''}Whenever you feel like it, I'm here — for school topics, study plans, or just to talk things through.`,
      };

    case 'smalltalk':
      return { intent, topic: null, text: "Happy to chat! Though my real talent is helping you understand things. If you ever want, throw me a topic — anything from your subjects — and I'll make it click." };

    case 'difficulty':
      return {
        intent,
        topic,
        text: `Thank you for telling me, ${name} — that takes honesty, and it is fixable.\n\nWhen something feels ${message.toLowerCase().includes('hard') || /difficult|impossible/.test(message) ? 'this hard' : 'overwhelming'}, the cause is almost never "not smart enough" — it is usually a missing earlier piece or studying in a way that doesn't stick.\n\nHere is what actually helps:\n1. Shrink the task: pick the single smallest idea you are unsure about — not the whole subject.\n2. Rebuild it from zero: I explain it in plain words, you re-explain it back to me, and I show you exactly what's missing.\n3. Small wins stacked: 20 focused minutes today beats 3 miserable hours on Sunday.\n\nTell me the subject or topic that feels worst right now, and we will start with that one piece. You do not have to fix everything today.`,
        followUps: ['It is maths', 'I keep failing practice tests', 'Help me make a plan'],
      };

    case 'study-advice':
      return {
        intent,
        topic,
        text: `Good question — studying smarter beats studying longer. Here is what works for a ${profile?.grade ?? 'student'}:\n\n• Active recall: close the book and write what you remember, then check. This beats re-reading by a wide margin.\n• Spaced repetition: revisit each topic after 1 day, 3 days, then a week — 15 minutes each time.\n• One clear plan: pick 2–3 topics per study session and finish each with 3 quick self-quiz questions.\n• Kill distractions: phone in another room during the timer; 25 minutes focused, 5 minutes off.\n\nIf you want, I can help you turn this into a personal revision schedule — or we can start with the topic you find hardest.`,
        followUps: ['Help me make a revision plan', 'How do I stop procrastinating?', 'Quiz me on my hardest topic'],
      };

    case 'assistance':
      return {
        intent,
        topic,
        text: topic
          ? `Let's do it — pick up where we left off with ${topic}. Want a step-by-step explanation, an example, or a quick check of what you already know?`
          : `Of course — that is what I am here for. You can ask me to explain any topic from your subjects, generate practice questions, build a lab around an idea, or plan your revision. What are you working on right now?`,
      };

    case 'followup':
      return {
        intent,
        topic,
        text: `Staying with ${topic} — here is the next layer.\n\nA useful way to go deeper: take the definition you now know and ask "why is it true?" and "when does it fail or change?" Those two questions turn memorised facts into real understanding, and exam questions almost always test exactly that.\n\nWant me to apply that to ${topic} step by step, or test you on what we have covered so far?`,
        followUps: ['Apply it step by step', 'Test me on this', 'Explain it more simply'],
      };

    case 'clarification': {
      const prevTopic = topic ?? 'that idea';
      const alt = message.toLowerCase().includes('example')
        ? 'another example'
        : message.toLowerCase().includes('simple')
          ? 'simpler words'
          : 'a different angle';
      return {
        intent,
        topic: prevTopic,
        text: `Of course — let's take ${alt} for ${prevTopic}.\n\nInstead of the formal route, try this: picture explaining ${prevTopic} to a friend who missed the lesson. Start with the one sentence you are sure about. Then add the piece you half-know. The part you keep skipping is usually exactly the part the exam asks about.\n\nDoes that work better? If not, tell me which single word in ${prevTopic} feels most foggy and I will zoom right into it.`,
        followUps: ['Now explain it properly', 'Give me the step-by-step version'],
      };
    }

    case 'learning-request': {
      const lr = learningRequest!;
      return {
        intent,
        topic: null,
        text: `On it — that is exactly what ${lr.label} is for. I am taking you there now: pick your topic and settings, and it will build the rest around your ${profile?.grade ?? 'grade'} level.`,
        action: { kind: 'navigate', page: lr.page, label: lr.label },
      };
    }

    case 'educational':
      return educationalReply(topic ?? message, profile);

    default:
      return {
        intent: 'ambiguous',
        topic: null,
        text: arabic
          ? 'لم أفهم قصدك تمامًا — هل تسأل عن موضوع دراسي، أم تريد نصيحة في الدراسة، أم شيئًا آخر؟'
          : "I want to make sure I answer the right thing — are you asking about a school topic, looking for study advice, or something else? A few more words and I'll take it from there.",
      };
  }
}

/* --------------------- Explain-It-Your-Way restyling --------------------- */

export function restyledExplanation(topic: string, style: string, profile: StudentProfile | null): string {
  const t = topic;
  switch (style) {
    case 'Simple Explanation':
      return `The simplest honest version of ${t}:\n\nThink of ${t} as a process with inputs, something that changes, and outputs. Name one input, one change, and one output and you already understand its skeleton. Everything else in ${t} hangs off that frame.\n\nWhich of the three feels shakiest: the inputs, the change, or the outputs?`;
    case 'Real-Life Example':
      return `A real-life way into ${t}:\n\nYou already meet ${t} outside school — in news stories, in things you use daily, in decisions people make. Next time you spot it, ask: what is acting as the input here, what is changing, and what comes out? That habit turns ${t} from a school topic into something you actually own.`;
    case 'Visual Explanation':
      return `Picture ${t} as a simple diagram: a box in the middle labelled "${t}", arrows coming in on the left (the things it needs), and arrows going out on the right (the things it produces or causes). Mentally walk along each arrow and say what travels through it. If an arrow has nothing in it, that is the part to study first.`;
    case 'Step-by-Step':
      return `Step-by-step through ${t}:\n1. Define it in one plain sentence.\n2. List what it needs (inputs).\n3. Say what happens in the middle.\n4. State what it produces (outputs).\n5. Note one place it connects to another topic you know.\n\nSend me your step 1 and I will check it before you move on.`;
    case 'Interactive Explanation':
      return `Let's do this together — answer in your own words:\n\n1. In one sentence, what is ${t}?\n2. Name one thing ${t} depends on.\n3. What would change if that one thing disappeared?\n\nSend your answers and I will tell you exactly what is right, what is missing, and what to fix.`;
    default:
      return educationalReply(t, profile).text;
  }
}
