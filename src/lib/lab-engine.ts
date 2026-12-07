/* ============================ Interactive Virtual Laboratory Types ============================ */

export type LabEnvironmentCategory =
  | 'anatomy-biology'
  | 'astronomy-space'
  | 'chemistry-particles'
  | 'physics-mechanics'
  | 'physics-circuits'
  | 'earth-geography'
  | 'history-architecture'
  | 'mathematics-visual'
  | 'language-literature'
  | 'economics-systems'
  | 'computing-logic'
  | 'custom-diagram';

export interface SvgPrimitive {
  kind: 'rect' | 'circle' | 'ellipse' | 'polygon' | 'path' | 'line' | 'text' | 'ring';
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  cx?: number;
  cy?: number;
  r?: number;
  rx?: number;
  ry?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  points?: string;
  d?: string;
  text?: string;
  fontSize?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  dashed?: boolean;
  rotation?: number;
  rxCorner?: number;
}

export interface FlowStream {
  id: string;
  label: string;
  pathD: string;
  color: string;
  particleCount: number;
  baseSpeed: number;
  variableKey?: string;
  requiresOpenId?: string;
}

export interface LabComponent {
  id: string;
  name: string;
  shortLabel: string;
  category: string;
  role: string;
  funFact?: string;
  x: number; // center X in % (0..100)
  y: number; // center Y in % (0..100)
  w: number; // hit width in %
  h: number; // hit height in %
  accentColor: string;
  shapes: SvgPrimitive[];
  openShapes?: SvgPrimitive[];
  canMove: boolean;
  canRotate: boolean;
  canOpenClose: boolean;
  openLabel?: string;
  closeLabel?: string;
  initialOpen?: boolean;
  initialRotation?: number;
  affectedVariable?: string;
  stateNoteOpen?: string;
  stateNoteClosed?: string;
}

export interface LabVariable {
  name: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  initial: number;
  effectSummary: string;
}

export interface LabQuestion {
  id: string;
  objectId: string;
  objectName: string;
  triggerLabel: string;
  type: 'mc' | 'short' | 'numeric';
  question: string;
  choices?: string[];
  answer: string;
  tolerance?: number;
  hint: string;
  whyCorrect: string;
  misconception: string;
  concept: string;
}

export interface LabEnvironment {
  category: LabEnvironmentCategory;
  title: string;
  topic: string;
  subject: string;
  level: string;
  mission: string;
  backdropGradient: [string, string];
  gridOverlay: 'none' | 'coordinate' | 'blueprint' | 'orbital' | 'timeline';
  backdropShapes: SvgPrimitive[];
  flows: FlowStream[];
  components: LabComponent[];
  variables: LabVariable[];
  dynamicFormula?: {
    label: string;
    expression: string;
  } | null;
  objectives: string[];
  concepts: string[];
  limitations: string | null;
}

export interface Evaluation {
  correct: boolean;
  closeMatch: boolean;
  message: string;
}

export function evaluateAnswerLocally(q: LabQuestion, raw: string): Evaluation {
  const given = raw.trim();
  if (!given) {
    return {
      correct: false,
      closeMatch: false,
      message: 'Write or choose an answer first so I can check your reasoning.',
    };
  }

  if (q.type === 'mc') {
    const correct =
      normalize(given) === normalize(q.answer) ||
      normalize(given) === normalize(q.answer).slice(0, 1);
    return {
      correct,
      closeMatch: false,
      message: correct
        ? q.whyCorrect
        : `Not quite. ${q.misconception} The correct answer is "${q.answer}".`,
    };
  }

  if (q.type === 'numeric') {
    const target = Number(q.answer);
    const val = Number(given.replace(/[^\d.-]/g, ''));
    if (!Number.isFinite(val)) {
      return {
        correct: false,
        closeMatch: false,
        message: `"${given}" does not look like a number. ${q.hint}`,
      };
    }
    const tol = q.tolerance ?? 0;
    const correct = Math.abs(val - target) <= tol;
    const close = !correct && Math.abs(val - target) <= Math.max(tol, Math.abs(target) * 0.25);
    return {
      correct,
      closeMatch: close,
      message: correct
        ? q.whyCorrect
        : close
          ? `Very close! ${q.hint} The exact value is ${q.answer}.`
          : `Not quite. ${q.misconception} The expected value is ${q.answer}.`,
    };
  }

  const keys = q.answer.split('|').map(k => k.trim().toLowerCase()).filter(Boolean);
  const text = normalize(given);
  const correct = keys.some(k => text.includes(k));
  return {
    correct,
    closeMatch: false,
    message: correct
      ? q.whyCorrect
      : `Not quite yet. ${q.misconception} Hint: ${q.hint}`,
  };
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/^(a|b|c|d)[).]\s*/i, '')
    .replace(/[^a-z0-9%°Ω.\-/ ]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}
