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

function studentCtx(profile?: TutorProfileContext | null, languageOverride?: string) {
  const langLabel = resolveLanguageLabel(languageOverride?.trim() || profile?.language || 'en');
  return {
    langLabel,
    age: profile?.age ?? 14,
    grade: profile?.grade || 'Grade 9',
    curriculum: profile?.curriculum || 'General Secondary Curriculum',
    subjects: profile?.subjects?.length ? profile.subjects.join(', ') : 'All Academic Subjects',
  };
}

function parseJson<T>(response: GenerateContentResponse, fallbackError: string): T {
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

function safeColor(c: unknown, fallback: string): string {
  if (typeof c !== 'string') return fallback;
  const trimmed = c.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)$/i.test(trimmed)) return trimmed;
  if (trimmed === 'none' || trimmed === 'transparent') return trimmed;
  return fallback;
}

const VALID_PRIMITIVES = new Set(['rect', 'circle', 'ellipse', 'polygon', 'path', 'line', 'text', 'ring']);
const VALID_CATEGORIES = new Set([
  'anatomy-biology',
  'astronomy-space',
  'chemistry-particles',
  'physics-mechanics',
  'physics-circuits',
  'earth-geography',
  'history-architecture',
  'mathematics-visual',
  'language-literature',
  'economics-systems',
  'computing-logic',
  'custom-diagram',
]);
const VALID_GRIDS = new Set(['none', 'coordinate', 'blueprint', 'orbital', 'timeline']);

function sanitizePrimitives(
  raw: unknown,
  maxCount = 24,
  defaultAccent = '#9F7BE0',
  fallbackBox?: { cx: number; cy: number; bw: number; bh: number },
): Record<string, unknown>[] {
  if (!Array.isArray(raw)) return [];
  const out: Record<string, unknown>[] = [];
  for (const item of raw.slice(0, maxCount)) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const kind = typeof p.kind === 'string' && VALID_PRIMITIVES.has(p.kind) ? p.kind : null;
    if (!kind) continue;

    let x = typeof p.x === 'number' && Number.isFinite(p.x) ? p.x : undefined;
    let y = typeof p.y === 'number' && Number.isFinite(p.y) ? p.y : undefined;
    let w = typeof p.w === 'number' && Number.isFinite(p.w) ? Math.max(4, p.w) : undefined;
    let h = typeof p.h === 'number' && Number.isFinite(p.h) ? Math.max(4, p.h) : undefined;

    if (kind === 'rect') {
      if (w === undefined && typeof p.x1 === 'number' && typeof p.x2 === 'number') {
        x = Math.min(p.x1, p.x2);
        w = Math.max(8, Math.abs(p.x2 - p.x1));
      }
      if (h === undefined && typeof p.y1 === 'number' && typeof p.y2 === 'number') {
        y = Math.min(p.y1, p.y2);
        h = Math.max(8, Math.abs(p.y2 - p.y1));
      }
      if (fallbackBox) {
        if (w === undefined) w = Math.max(24, fallbackBox.bw * 0.85);
        if (h === undefined) h = Math.max(24, fallbackBox.bh * 0.85);
        if (x === undefined) x = fallbackBox.cx - w / 2;
        if (y === undefined) y = fallbackBox.cy - h / 2;
      }
    }

    out.push({
      kind,
      ...(x !== undefined ? { x } : {}),
      ...(y !== undefined ? { y } : {}),
      ...(w !== undefined ? { w } : {}),
      ...(h !== undefined ? { h } : {}),
      ...(typeof p.cx === 'number' && Number.isFinite(p.cx) ? { cx: p.cx } : {}),
      ...(typeof p.cy === 'number' && Number.isFinite(p.cy) ? { cy: p.cy } : {}),
      ...(typeof p.r === 'number' && Number.isFinite(p.r) ? { r: Math.max(1, p.r) } : {}),
      ...(typeof p.rx === 'number' && Number.isFinite(p.rx) ? { rx: Math.max(1, p.rx) } : {}),
      ...(typeof p.ry === 'number' && Number.isFinite(p.ry) ? { ry: Math.max(1, p.ry) } : {}),
      ...(typeof p.x1 === 'number' && Number.isFinite(p.x1) ? { x1: p.x1 } : {}),
      ...(typeof p.y1 === 'number' && Number.isFinite(p.y1) ? { y1: p.y1 } : {}),
      ...(typeof p.x2 === 'number' && Number.isFinite(p.x2) ? { x2: p.x2 } : {}),
      ...(typeof p.y2 === 'number' && Number.isFinite(p.y2) ? { y2: p.y2 } : {}),
      ...(typeof p.points === 'string' ? { points: p.points.slice(0, 400) } : {}),
      ...(typeof p.d === 'string' ? { d: p.d.slice(0, 1200) } : {}),
      ...(typeof p.text === 'string' ? { text: p.text.slice(0, 80) } : {}),
      ...(typeof p.fontSize === 'number' && Number.isFinite(p.fontSize) ? { fontSize: Math.min(48, Math.max(10, p.fontSize)) } : {}),
      fill: safeColor(p.fill, `${defaultAccent}40`),
      stroke: safeColor(p.stroke, defaultAccent),
      strokeWidth: typeof p.strokeWidth === 'number' && Number.isFinite(p.strokeWidth) ? Math.min(12, Math.max(0.5, p.strokeWidth)) : 2,
      opacity: typeof p.opacity === 'number' && Number.isFinite(p.opacity) ? Math.min(1, Math.max(0.05, p.opacity)) : 1,
      dashed: Boolean(p.dashed),
      ...(typeof p.rotation === 'number' && Number.isFinite(p.rotation) ? { rotation: p.rotation } : {}),
      ...(typeof p.rxCorner === 'number' && Number.isFinite(p.rxCorner) ? { rxCorner: Math.max(0, p.rxCorner) } : {}),
    });
  }
  return out;
}

const SVG_PRIMITIVE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    kind: { type: Type.STRING, description: 'One of: rect, circle, ellipse, polygon, path, line, text, ring' },
    x: { type: Type.NUMBER },
    y: { type: Type.NUMBER },
    w: { type: Type.NUMBER },
    h: { type: Type.NUMBER },
    cx: { type: Type.NUMBER },
    cy: { type: Type.NUMBER },
    r: { type: Type.NUMBER },
    rx: { type: Type.NUMBER },
    ry: { type: Type.NUMBER },
    x1: { type: Type.NUMBER },
    y1: { type: Type.NUMBER },
    x2: { type: Type.NUMBER },
    y2: { type: Type.NUMBER },
    points: { type: Type.STRING },
    d: { type: Type.STRING },
    text: { type: Type.STRING },
    fontSize: { type: Type.NUMBER },
    fill: { type: Type.STRING },
    stroke: { type: Type.STRING },
    strokeWidth: { type: Type.NUMBER },
    opacity: { type: Type.NUMBER },
    dashed: { type: Type.BOOLEAN },
    rotation: { type: Type.NUMBER },
    rxCorner: { type: Type.NUMBER },
  },
  required: ['kind'],
};

/* =========================== 1. Generate Interactive Visual Environment =========================== */

export async function generateLabEnvironmentAi(req: {
  prompt: string;
  subject?: string;
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ctx = studentCtx(req.profile, req.language);
  const subjectInput = req.subject?.trim();
  const autoSubject = !subjectInput || subjectInput.toLowerCase() === 'auto';

  const cacheKey = stableCacheKey('lab-env', {
    prompt: req.prompt.trim().toLowerCase(),
    subject: autoSubject ? 'auto' : subjectInput?.toLowerCase(),
    lang: ctx.langLabel,
    grade: ctx.grade,
  });

  return runCachedAiTask(cacheKey, 5 * 60_000, async () => {
    const ai = getAiClient();

  const systemInstruction = [
    `You are ThinkAgain's Interactive Visual Environment Architect for students across ALL academic subjects (Biology, Chemistry, Physics, Mathematics, Geography, History, Astronomy, Literature, Languages, Economics, Computing, Architecture, Art, and more).`,
    `Student context: Age ${ctx.age}, ${ctx.grade}, ${ctx.curriculum}.`,
    `Target language: **${ctx.langLabel}**. Write ALL titles, labels, mission, roles, variable names, objectives, and notes in **${ctx.langLabel}**.`,
    `${autoSubject ? 'Automatically detect the exact academic subject from the student’s prompt (never default blindly to Science).' : `Subject: ${subjectInput}.`}`,
    ``,
    `## Step 1 — Check Clarity`,
    `- Only set \`needsClarification: true\` if the prompt is truly contentless (e.g. "hi", "help", "something", "test", or a single non-specific word like "study").`,
    `- Any real learning request — such as "Show me the inside of a human heart", "I want to explore the solar system", "Show me how a plant cell works", "Let me explore the layers of the Earth", "Show me a medieval castle", "I want to understand how fractions work", "Pythagorean theorem", "Shakespeare's Globe Theatre", "Parts of speech", "Series circuit" — MUST produce \`needsClarification: false\` with a rich, detailed, scientifically/historically accurate interactive visual scene!`,
    ``,
    `## Step 2 — Visual Environment Design (1000 × 620 SVG Canvas)`,
    `You are constructing a layered vector illustration in a **1000 × 620** viewBox (X: 0..1000, Y: 0..620):`,
    `- \`backdropGradient\`: Two rich, harmonious dark-mode hex colors (e.g. ["#120B24", "#1E163B"] for astronomy, ["#1B0C18", "#2B1124"] for heart anatomy, ["#0B1D1B", "#132E2A"] for plant cell, ["#1A1410", "#2A1F18"] for medieval architecture/Earth layers).`,
    `- \`gridOverlay\`: Choose strictly from "none" | "coordinate" | "blueprint" | "orbital" | "timeline".`,
    `- \`backdropShapes\`: 6 to 12 background architectural/structural SVG primitives forming the main environment silhouette, outer boundaries, orbital rings, cross-section vessel walls, grid frames, or castle backdrop inside X: 80..920, Y: 60..560.`,
    `  * Use \`path\` (\`d\` with clean SVG M/L/C/Q/Z coordinates), \`circle\` (\`cx, cy, r\`), \`ellipse\` (\`cx, cy, rx, ry\`), \`ring\` (\`cx, cy, r\`), \`rect\` (ALWAYS include \`x, y, w, h\`), \`polygon\` (\`points\`), \`line\` (\`x1, y1, x2, y2\`), \`text\`.`,
    `  * Give EVERY shape explicit \`fill\` and \`stroke\` hex or rgba colors with strong contrast against \`backdropGradient\`.`,
    ``,
    `## Step 3 — Interactive Clickable Components (5 to 7 Distinct Objects)`,
    `Create 5 to 7 distinct \`components\` representing the key parts of this exact environment (e.g. for a human heart: Right Atrium, Right Ventricle, Tricuspid/Mitral Valve, Left Ventricle, Aorta, Pulmonary Artery; for Solar System: Sun, Mercury/Inner Planets, Earth, Saturn, Asteroid Belt/Outer Orbit; for Medieval Castle: Keep, Curtain Wall, Drawbridge & Gatehouse, Battlements, Moat; for Fractions: Whole Unit Bar, Halves Partition, Quarters Partition, Numerator Counter, Denominator Splitter; for Layers of Earth: Crust, Upper/Lower Mantle, Outer Core, Inner Core, Tectonic Plate).`,
    `CRITICAL coordinate alignment rules:`,
    `- Each component has \`x\` (center X in %, 12..88), \`y\` (center Y in %, 14..86), \`w\` (hit width in %, 10..24), and \`h\` (hit height in %, 10..24).`,
    `- Draw that component's own \`shapes\` (2 to 6 SVG primitives) DIRECTLY around SVG point \`(x * 10, y * 6.2)\` inside the 1000×620 coordinate space so the clickable object box aligns cleanly over its artwork!`,
    `- Never stack two component centers closer than 14% so every part is cleanly clickable on both desktop and mobile.`,
    `- Interaction flags (ONLY enable interactions that are scientifically/historically accurate!):`,
    `  * \`canOpenClose\`: true ONLY when opening/closing or peeling/cutting away makes real sense (e.g. heart valves opening/closing, drawbridge lowering/raising, circuit switch opening/closing, cutaway Earth layer lifting, stomata opening/closing, cell membrane pore opening). When true, ALSO supply \`openShapes\` (what it looks like when open), \`openLabel\`, \`closeLabel\`, \`stateNoteOpen\`, and \`stateNoteClosed\`.`,
    `  * \`canRotate\`: true ONLY when rotation is meaningful (e.g. geometric triangles/polygons, mirrors/prisms, planets/axial tilt, gears, levers, molecular orientation, astrolabe/compass). False for fixed chambers or buildings.`,
    `  * \`canMove\`: true ONLY when moving/dragging is meaningful (e.g. draggable mass block, circuit bulb, fraction piece, timeline event card, orbital probe, planet along orbit, movable particle). False for fixed organs or castle towers.`,
    ``,
    `## Step 4 — Scientifically Accurate Animated Flows & Variables`,
    `- \`flows\`: 0 to 3 \`FlowStream\` pathways (\`pathD\` in 1000×620 coordinates) showing genuine physical/conceptual motion (e.g., deoxygenated blue blood -> lungs & oxygenated red blood -> aorta; electrons around a circuit; convection plumes in Earth's mantle; water/glucose transport in plant vessels; orbital trajectories). Link \`requiresOpenId\` to an openable component id (like a valve, switch, or gate) when opening/closing that part physically enables or stops that flow!`,
    `- \`variables\`: 0 to 3 live sliders (\`name\`, \`min\`, \`max\`, \`step\`, \`unit\`, \`initial\`, \`effectSummary\`) that genuinely control rates or structure (e.g. Heart Rate BPM, Sunlight Intensity %, Orbital Speed, Geothermal Heat, Scale Factor, Numerator / Denominator, Voltage V).`,
    `- Keep \`limitations\` honest (e.g., "Simplified 2D cross-section — real anatomical proportions vary" or null if not needed).`,
  ].join('\n');

  const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: `Create an interactive Virtual Laboratory environment for the student's request: "${req.prompt.trim()}"`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      httpOptions: { timeout: 22000 },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          needsClarification: { type: Type.BOOLEAN },
          clarificationQuestion: { type: Type.STRING },
          category: { type: Type.STRING },
          title: { type: Type.STRING },
          topic: { type: Type.STRING },
          subject: { type: Type.STRING },
          level: { type: Type.STRING },
          mission: { type: Type.STRING },
          backdropGradient: { type: Type.ARRAY, items: { type: Type.STRING } },
          gridOverlay: { type: Type.STRING },
          backdropShapes: { type: Type.ARRAY, items: SVG_PRIMITIVE_SCHEMA },
          flows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                label: { type: Type.STRING },
                pathD: { type: Type.STRING },
                color: { type: Type.STRING },
                particleCount: { type: Type.INTEGER },
                baseSpeed: { type: Type.NUMBER },
                variableKey: { type: Type.STRING },
                requiresOpenId: { type: Type.STRING },
              },
              required: ['id', 'label', 'pathD', 'color', 'particleCount', 'baseSpeed'],
            },
          },
          components: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                name: { type: Type.STRING },
                shortLabel: { type: Type.STRING },
                category: { type: Type.STRING },
                role: { type: Type.STRING },
                funFact: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                w: { type: Type.NUMBER },
                h: { type: Type.NUMBER },
                accentColor: { type: Type.STRING },
                shapes: { type: Type.ARRAY, items: SVG_PRIMITIVE_SCHEMA },
                openShapes: { type: Type.ARRAY, items: SVG_PRIMITIVE_SCHEMA },
                canMove: { type: Type.BOOLEAN },
                canRotate: { type: Type.BOOLEAN },
                canOpenClose: { type: Type.BOOLEAN },
                openLabel: { type: Type.STRING },
                closeLabel: { type: Type.STRING },
                initialOpen: { type: Type.BOOLEAN },
                initialRotation: { type: Type.NUMBER },
                affectedVariable: { type: Type.STRING },
                stateNoteOpen: { type: Type.STRING },
                stateNoteClosed: { type: Type.STRING },
              },
              required: [
                'id',
                'name',
                'shortLabel',
                'category',
                'role',
                'x',
                'y',
                'w',
                'h',
                'accentColor',
                'shapes',
                'canMove',
                'canRotate',
                'canOpenClose',
              ],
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
                effectSummary: { type: Type.STRING },
              },
              required: ['name', 'min', 'max', 'step', 'unit', 'initial', 'effectSummary'],
            },
          },
          dynamicFormula: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              expression: { type: Type.STRING },
            },
          },
          objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
          limitations: { type: Type.STRING },
        },
        required: [
          'needsClarification',
          'category',
          'title',
          'topic',
          'subject',
          'level',
          'mission',
          'backdropGradient',
          'gridOverlay',
          'backdropShapes',
          'flows',
          'components',
          'variables',
          'objectives',
          'concepts',
        ],
      },
    },
  });

  const parsed = parseJson<Record<string, unknown>>(response, 'Could not generate the interactive visual environment.');

  if (parsed.needsClarification) {
    return {
      needsClarification: true,
      clarificationQuestion: typeof parsed.clarificationQuestion === 'string' && parsed.clarificationQuestion.trim()
        ? parsed.clarificationQuestion.trim()
        : 'Tell me a little more specifically what you want to explore — for example, "inside of a human heart", "solar system", "layers of the Earth", or "fractions".',
    };
  }

  const grad = Array.isArray(parsed.backdropGradient) && parsed.backdropGradient.length >= 2
    ? [safeColor(parsed.backdropGradient[0], '#130D24'), safeColor(parsed.backdropGradient[1], '#211740')]
    : ['#130D24', '#211740'];

  const rawComponents = Array.isArray(parsed.components) ? parsed.components : [];
  const components = rawComponents
    .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
    .slice(0, 8)
    .map((c, idx) => {
      const x = typeof c.x === 'number' && Number.isFinite(c.x) ? Math.min(88, Math.max(12, c.x)) : 20 + (idx % 3) * 30;
      const y = typeof c.y === 'number' && Number.isFinite(c.y) ? Math.min(86, Math.max(14, c.y)) : 30 + Math.floor(idx / 3) * 35;
      const w = typeof c.w === 'number' && Number.isFinite(c.w) ? Math.min(26, Math.max(9, c.w)) : 14;
      const h = typeof c.h === 'number' && Number.isFinite(c.h) ? Math.min(26, Math.max(9, c.h)) : 14;
      const accentColor = safeColor(c.accentColor, '#B69AEF');
      const box = { cx: x * 10, cy: y * 6.2, bw: w * 10, bh: h * 6.2 };
      const shapes = sanitizePrimitives(c.shapes, 10, accentColor, box);
      const openShapes = sanitizePrimitives(c.openShapes, 10, accentColor, box);
      return {
        id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `part-${idx + 1}`,
        name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : `Component ${idx + 1}`,
        shortLabel: typeof c.shortLabel === 'string' && c.shortLabel.trim() ? c.shortLabel.trim() : (typeof c.name === 'string' ? c.name.slice(0, 22) : `Part ${idx + 1}`),
        category: typeof c.category === 'string' && c.category.trim() ? c.category.trim() : 'Structure',
        role: typeof c.role === 'string' && c.role.trim() ? c.role.trim() : 'Interactive part of this environment.',
        funFact: typeof c.funFact === 'string' ? c.funFact.trim() : undefined,
        x,
        y,
        w,
        h,
        accentColor,
        shapes: shapes.length > 0
          ? shapes
          : [{ kind: 'circle', cx: x * 10, cy: y * 6.2, r: 34, fill: `${accentColor}33`, stroke: accentColor, strokeWidth: 2.5, opacity: 1, dashed: false }],
        openShapes: openShapes.length > 0 ? openShapes : undefined,
        canMove: Boolean(c.canMove),
        canRotate: Boolean(c.canRotate),
        canOpenClose: Boolean(c.canOpenClose),
        openLabel: typeof c.openLabel === 'string' ? c.openLabel : undefined,
        closeLabel: typeof c.closeLabel === 'string' ? c.closeLabel : undefined,
        initialOpen: typeof c.initialOpen === 'boolean' ? c.initialOpen : true,
        initialRotation: typeof c.initialRotation === 'number' && Number.isFinite(c.initialRotation) ? c.initialRotation : 0,
        affectedVariable: typeof c.affectedVariable === 'string' ? c.affectedVariable : undefined,
        stateNoteOpen: typeof c.stateNoteOpen === 'string' ? c.stateNoteOpen : undefined,
        stateNoteClosed: typeof c.stateNoteClosed === 'string' ? c.stateNoteClosed : undefined,
      };
    });

  const rawFlows = Array.isArray(parsed.flows) ? parsed.flows : [];
  const flows = rawFlows
    .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === 'object' && typeof (f as { pathD?: unknown }).pathD === 'string')
    .slice(0, 4)
    .map((f, idx) => ({
      id: typeof f.id === 'string' ? f.id : `flow-${idx + 1}`,
      label: typeof f.label === 'string' ? f.label : 'Flow',
      pathD: (f.pathD as string).slice(0, 1200),
      color: safeColor(f.color, '#7EC8FF'),
      particleCount: typeof f.particleCount === 'number' ? Math.min(12, Math.max(2, Math.round(f.particleCount))) : 5,
      baseSpeed: typeof f.baseSpeed === 'number' ? Math.min(2.5, Math.max(0.2, f.baseSpeed)) : 1,
      variableKey: typeof f.variableKey === 'string' ? f.variableKey : undefined,
      requiresOpenId: typeof f.requiresOpenId === 'string' ? f.requiresOpenId : undefined,
    }));

  const rawVars = Array.isArray(parsed.variables) ? parsed.variables : [];
  const variables = rawVars
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string')
    .slice(0, 3)
    .map(v => {
      const min = typeof v.min === 'number' && Number.isFinite(v.min) ? v.min : 0;
      const max = typeof v.max === 'number' && Number.isFinite(v.max) && v.max > min ? v.max : min + 100;
      const step = typeof v.step === 'number' && Number.isFinite(v.step) && v.step > 0 ? v.step : 1;
      const initial = typeof v.initial === 'number' && Number.isFinite(v.initial) ? Math.min(max, Math.max(min, v.initial)) : min;
      return {
        name: (v.name as string).trim().slice(0, 40),
        min,
        max,
        step,
        unit: typeof v.unit === 'string' ? v.unit.slice(0, 12) : '',
        initial,
        effectSummary: typeof v.effectSummary === 'string' ? v.effectSummary : '',
      };
    });

  return {
    needsClarification: false,
    category: typeof parsed.category === 'string' && VALID_CATEGORIES.has(parsed.category) ? parsed.category : 'custom-diagram',
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : req.prompt.trim(),
    topic: typeof parsed.topic === 'string' && parsed.topic.trim() ? parsed.topic.trim() : req.prompt.trim(),
    subject: typeof parsed.subject === 'string' && parsed.subject.trim() ? parsed.subject.trim() : (!autoSubject ? subjectInput! : 'General Studies'),
    level: typeof parsed.level === 'string' && parsed.level.trim() ? parsed.level.trim() : ctx.grade,
    mission: typeof parsed.mission === 'string' && parsed.mission.trim() ? parsed.mission.trim() : `Click each component inside "${req.prompt.trim()}" to explore how it works and answer tailored questions.`,
    backdropGradient: grad,
    gridOverlay: typeof parsed.gridOverlay === 'string' && VALID_GRIDS.has(parsed.gridOverlay) ? parsed.gridOverlay : 'none',
    backdropShapes: sanitizePrimitives(parsed.backdropShapes, 24),
    flows,
    components,
    variables,
    dynamicFormula: parsed.dynamicFormula && typeof parsed.dynamicFormula === 'object'
      ? parsed.dynamicFormula
      : null,
    objectives: Array.isArray(parsed.objectives) ? parsed.objectives.filter((x): x is string => typeof x === 'string').slice(0, 5) : [],
    concepts: Array.isArray(parsed.concepts) ? parsed.concepts.filter((x): x is string => typeof x === 'string').slice(0, 8) : [],
    limitations: typeof parsed.limitations === 'string' && parsed.limitations.trim() ? parsed.limitations.trim() : null,
  };
  });
}

/* =========================== 2. Object-Specific AI Question =========================== */

export async function generateObjectQuestionAi(req: {
  topic: string;
  subject: string;
  environmentTitle: string;
  objectId: string;
  objectName: string;
  objectCategory: string;
  objectRole: string;
  isOpen?: boolean;
  rotation?: number;
  variables?: Record<string, number>;
  previousQuestions?: string[];
  language?: string;
  profile?: TutorProfileContext | null;
}) {
  const ai = getAiClient();
  const ctx = studentCtx(req.profile, req.language);

  return runCoalescedAiTask(
    stableCacheKey('lab-object-q', {
      topic: req.topic,
      objectId: req.objectId,
      isOpen: req.isOpen,
      rotation: req.rotation,
      prevCount: req.previousQuestions?.length ?? 0,
      lang: ctx.langLabel,
    }),
    async () => {
      const systemInstruction = [
        `You are ThinkAgain's Virtual Laboratory Inquiry Engine.`,
        `Student profile: Age ${ctx.age}, ${ctx.grade}, ${ctx.curriculum}.`,
        `Write EVERY word (question, options, hint, explanation, misconception) in **${ctx.langLabel}**.`,
        `The student is currently exploring "${req.environmentTitle}" (${req.subject}, topic: "${req.topic}") and just clicked on the specific object: **"${req.objectName}"** (${req.objectCategory}).`,
        `Object role: ${req.objectRole}`,
        req.variables && Object.keys(req.variables).length > 0
          ? `Current environment control values: ${JSON.stringify(req.variables)}.`
          : '',
        typeof req.isOpen === 'boolean' ? `Current open/closed state of this component: ${req.isOpen ? 'OPEN' : 'CLOSED'}.` : '',
        typeof req.rotation === 'number' && req.rotation !== 0 ? `Current rotation angle of this component: ${req.rotation}°.` : '',
        req.previousQuestions && req.previousQuestions.length > 0
          ? `Already asked questions (DO NOT repeat these): ${req.previousQuestions.slice(-6).join(' | ')}`
          : '',
        ``,
        `CRITICAL RULES:`,
        `1. The question MUST be specifically about **"${req.objectName}"** inside "${req.topic}" — NEVER ask a generic question unrelated to this exact object!`,
        `2. Calibrate depth, vocabulary, and reasoning level cleanly for a ${ctx.age}-year-old in ${ctx.grade} (${ctx.curriculum}).`,
        `3. Choose \`type\` from "mc" (4 distinct choices, one unambiguously right), "short" (open-ended conceptual explanation), or "numeric" (only when an exact calculation fits, e.g. fractions, physics, chemistry, orbital math).`,
        `   - For "mc": set \`choices\` to 4 clear options and \`answer\` to the exact matching option string.`,
        `   - For "short": set \`choices\` to empty array and \`answer\` to pipe-separated key concept stems (e.g. "oxygenated|pump|body|pressure").`,
        `   - For "numeric": set \`choices\` to empty array, \`answer\` to the numeric string, and \`tolerance\` to a small margin.`,
        `4. Provide a helpful \`hint\`, clear \`whyCorrect\` explanation, common \`misconception\`, and concise \`concept\` key.`,
      ].filter(Boolean).join('\n');

      const response = await generateWithRetry(ai, {
    model: MODEL_NAME,
    contents: `Generate one targeted educational question specifically about "${req.objectName}" in "${req.topic}".`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      httpOptions: { timeout: 22000 },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, description: 'mc | short | numeric' },
          triggerLabel: { type: Type.STRING },
          question: { type: Type.STRING },
          choices: { type: Type.ARRAY, items: { type: Type.STRING } },
          answer: { type: Type.STRING },
          tolerance: { type: Type.NUMBER },
          hint: { type: Type.STRING },
          whyCorrect: { type: Type.STRING },
          misconception: { type: Type.STRING },
          concept: { type: Type.STRING },
        },
        required: ['type', 'triggerLabel', 'question', 'choices', 'answer', 'hint', 'whyCorrect', 'misconception', 'concept'],
      },
    },
  });

  const parsed = parseJson<{
    type: string;
    triggerLabel: string;
    question: string;
    choices: string[];
    answer: string;
    tolerance?: number;
    hint: string;
    whyCorrect: string;
    misconception: string;
    concept: string;
  }>(response, `Could not generate a question for ${req.objectName}.`);

  const qType: 'mc' | 'short' | 'numeric' =
    parsed.type === 'numeric' ? 'numeric' : parsed.type === 'short' ? 'short' : 'mc';

  return {
    id: `q-${req.objectId}-${Date.now()}`,
    objectId: req.objectId,
    objectName: req.objectName,
    triggerLabel: parsed.triggerLabel || `you selected ${req.objectName}`,
    type: qType,
    question: parsed.question,
    choices: qType === 'mc' ? (parsed.choices ?? []).slice(0, 4) : undefined,
    answer: parsed.answer,
    tolerance: qType === 'numeric' ? (parsed.tolerance ?? 0.1) : undefined,
    hint: parsed.hint,
    whyCorrect: parsed.whyCorrect,
    misconception: parsed.misconception,
    concept: parsed.concept || req.objectName,
  };
  });
}

/* =========================== 3. Object-Aware Answer Evaluation =========================== */

export async function evaluateObjectAnswerAi(req: {
  topic: string;
  subject: string;
  objectName: string;
  question: string;
  questionType: 'mc' | 'short' | 'numeric';
  expectedAnswer: string;
  userAnswer: string;
  whyCorrect: string;
  misconception: string;
  language?: string;
  profile?: TutorProfileContext | null;
}): Promise<{ correct: boolean; closeMatch: boolean; message: string }> {
  const ai = getAiClient();
  const ctx = studentCtx(req.profile, req.language);

  return runCoalescedAiTask(
    stableCacheKey('lab-eval', {
      objectName: req.objectName,
      question: req.question,
      userAnswer: req.userAnswer,
      lang: ctx.langLabel,
    }),
    async () => {
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: JSON.stringify(req),
        config: {
          systemInstruction: [
            `You are evaluating a ${ctx.grade} student's answer about **"${req.objectName}"** in "${req.topic}" (${req.subject}).`,
            `Write \`message\` completely in **${ctx.langLabel}**.`,
            `Rules:`,
            `- Accept conceptually accurate answers in any phrasing or language, equivalent math formats (e.g. 0.5 vs 1/2), or clear student explanations.`,
            `- If correct: praise briefly and explain WHY their reasoning about "${req.objectName}" is right.`,
            `- If closeMatch: acknowledge what they got right and clarify the missing detail or precision.`,
            `- If incorrect: never merely say "wrong" — gently explain the misconception and why the correct concept works.`,
          ].join('\n'),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          httpOptions: { timeout: 20000 },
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

      return parseJson<{ correct: boolean; closeMatch: boolean; message: string }>(
        response,
        'Could not evaluate your answer.',
      );
    },
  );
}
