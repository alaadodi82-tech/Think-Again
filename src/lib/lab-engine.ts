import type { StudentProfile } from '@/lib/supabase';

/* =============================== types =============================== */

export type SceneKind =
  | 'motion' | 'circuit' | 'cell' | 'molecules' | 'geometry' | 'cycle' | 'market' | 'sorting';

export interface SceneObject {
  id: string;
  kind: string;
  label: string;
  x: number; y: number;         // percent of stage
  w: number; h: number;         // percent
  rot: number;
  value?: number;
}

export interface LabQuestion {
  id: string;
  trigger: string;              // action that opens this question, e.g. 'drag:cart'
  triggerLabel: string;         // e.g. "you moved the trolley"
  type: 'mc' | 'short' | 'numeric';
  question: string;
  choices?: string[];
  answer: string;
  tolerance?: number;
  hint: string;                 // shown on request
  whyCorrect: string;           // explanation when the answer is right
  misconception: string;        // likely misunderstanding when wrong
  concept: string;              // concept key for revision integration
}

export interface LabVariable {
  name: string; min: number; max: number; step: number; unit: string; initial: number;
}

export interface LabScene {
  kind: SceneKind;
  title: string;
  topic: string;                // the student's exact words
  subject: string;
  level: string;
  mission: string;
  objectives: string[];
  objects: SceneObject[];
  variables: LabVariable[];
  questions: LabQuestion[];
  concepts: string[];
  limitations: string | null;   // honest note when the topic can't support a numeric simulation
}

/* ======================= topic analysis (exact) ======================= */

export interface TopicAnalysis {
  ok: boolean;
  topic: string;                 // student's exact words (trimmed)
  subject: string;
  level: string;
  kind: SceneKind;               // interactive scene chosen for this topic
  clarify: string | null;        // clarifying question when the topic is too vague to build from
  reason: string;                // why this scene was chosen (shown to the student)
}

const SUBJECT_RULES: { subject: string; keywords: RegExp }[] = [
  { subject: 'Physics', keywords: /force|motion|velocity|acceler|energy|wave|sound|light|electric|circuit|current|voltage|magnet|gravity|momentum|pressure|heat|temperature|optics|newton|lever|pulley|spring/i },
  { subject: 'Biology', keywords: /photosynth|cell|enzyme|respirat|digest|nervous|genetic|dna|plant|animal|organism|ecosystem|blood|heart|bacteri|virus|protein|hormone|organelle|mitochondri|chloroplast/i },
  { subject: 'Chemistry', keywords: /atom|bond|acid|base|reaction|mole\b|elements|compound|periodic|titrat|ion|metal|salt|ph\b|oxid|electrochem|molecule|combustion|catalyst/i },
  { subject: 'Mathematics', keywords: /fraction|algebra|equation|geometry|triangle|circle|trig|graph|function|probabilit|statistic|percent|ratio|matrix|derivative|integr|transformation|prime|angle|polygon|symmetry|area|volume/i },
  { subject: 'Geography', keywords: /climate|weather|tectonic|volcano|earthquake|population|river|coast|urban|migration|erosion|map|region|country|rainfall|desert|water cycle|mountain/i },
  { subject: 'Economics', keywords: /supply|demand|market|inflation|price|gdp|economy|trade|tax|monopoly|scarcity|elasticity|unemployment/i },
  { subject: 'Environmental Science', keywords: /climate change|carbon|pollution|renewable|sustainab|deforest|conservation|biodiversity|greenhouse/i },
  { subject: 'Computer Science', keywords: /algorithm|program|binary|sort|network|computer|machine learning|loop|cyber/i },
];

/** Very short or contentless inputs get a clarifying question instead of a guessed scene. */
const VAGUE = /^(hi|hello|hey|test|ok|okay|yes|no|maybe|help|what|why|how|topic|science|maths|math|biology|physics|chemistry|history|geography|english|learning|study|school|fun|game|random|anything|something|nothing)$/i;

export function analyzeTopic(rawTopic: string, profile: StudentProfile | null): TopicAnalysis {
  const topic = rawTopic.trim().replace(/\?+$/, '');

  if (topic.length < 3 || VAGUE.test(topic)) {
    return {
      ok: false, topic, subject: '', level: '', kind: 'cycle',
      clarify: `"${topic || '…'}" could point in many directions. Which one do you want to explore — for example, "how circuits work", "photosynthesis", "fractions", or "volcanoes"? Give me a little more and I'll build the game around exactly that.`,
      reason: '',
    };
  }

  const subject = detectSubjectLab(topic, profile);
  const level = levelFor(profile);
  return { ok: true, topic, subject, level, kind: sceneKindFor(topic, subject), clarify: null, reason: `Built around your exact topic "${topic}" (${subject}, ${level}).` };
}

function detectSubjectLab(topic: string, profile: StudentProfile | null): string {
  for (const r of SUBJECT_RULES) if (r.keywords.test(topic)) return r.subject;
  return (profile?.subjects ?? [])[0] ?? 'General Studies';
}

function levelFor(profile: StudentProfile | null): string {
  const g = parseInt((profile?.grade ?? '').replace(/\D/g, ''), 10) || 9;
  return g <= 6 ? 'Foundation' : g <= 9 ? 'Core (exam level)' : 'Advanced';
}

/* ============================ scene builder ============================ */

export function buildLabScene(analysis: TopicAnalysis, _profile: StudentProfile | null): LabScene {
  void _profile;
  const t = analysis.topic;
  const T = t.charAt(0).toUpperCase() + t.slice(1);
  const advanced = analysis.level === 'Advanced';

  const base = {
    title: `${T} — interactive lab`,
    topic: t,
    subject: analysis.subject,
    level: analysis.level,
    objectives: [
      `Explain ${t} in your own words`,
      `Predict what happens when one factor of ${t} changes`,
      advanced ? `Evaluate where the model of ${t} breaks down` : `Connect ${t} to one real-life example`,
    ],
  };

  switch (analysis.kind) {
    case 'motion':
      return { ...base, ...buildMotion(t, advanced) };
    case 'circuit':
      return { ...base, ...buildCircuit(t, advanced) };
    case 'cell':
      return { ...base, ...buildCell(t, advanced) };
    case 'molecules':
      return { ...base, ...buildMolecules(t, advanced) };
    case 'geometry':
      return { ...base, ...buildGeometry(t, advanced) };
    case 'cycle':
      return { ...base, ...buildCycle(t, advanced) };
    case 'market':
      return { ...base, ...buildMarket(t, advanced) };
    case 'sorting':
      return { ...base, ...buildSorting(t, advanced) };
  }
}

/* ------------------------- scene: forces & motion ------------------------- */

function buildMotion(t: string, advanced: boolean): Pick<LabScene, 'kind' | 'mission' | 'objects' | 'variables' | 'questions' | 'concepts' | 'limitations'> {
  const obj = (id: string, kind: string, label: string, x: number, y: number, w: number, h: number, value?: number): SceneObject =>
    ({ id, kind, label, x, y, w, h, rot: 0, value });

  return {
    kind: 'motion',
    mission: `Mission: launch the trolley and discover how force, mass and friction decide the motion of "${t}". Drag the mass block onto the trolley to load it, set the force, and release.`,
    objects: [
      obj('cart', 'cart', 'Trolley', 12, 58, 20, 16),
      obj('block', 'block', 'Mass block (2 kg)', 55, 62, 12, 12, 2),
      obj('target', 'sensor', 'Motion sensor', 84, 52, 9, 22),
    ],
    variables: [
      { name: 'Force', min: 1, max: 20, step: 1, unit: 'N', initial: 8 },
      { name: 'Friction', min: 0, max: 10, step: 1, unit: 'N', initial: 1 },
      { name: 'Mass', min: 1, max: 10, step: 0.5, unit: 'kg', initial: 2 },
    ],
    questions: [
      {
        id: 'q-drag-load', trigger: 'drop:block', triggerLabel: 'you loaded the mass block onto the trolley',
        type: 'short',
        question: 'You just added 2 kg to the trolley. With the same force, what happens to its acceleration — and why, in one sentence?',
        answer: 'decrease',
        hint: 'Newton’s second law: a = F ÷ m. Same F, bigger m…',
        whyCorrect: 'Correct. a = F/m, so a larger mass with the same force gives a smaller acceleration — the trolley speeds up more slowly.',
        misconception: 'Watch out: a common mix-up is thinking heavier things “pull harder”. The force stayed the same — only the mass grew, so a = F/m must fall.',
        concept: 'newton-second-law',
      },
      {
        id: 'q-num-work', trigger: 'slider:Force', triggerLabel: 'you changed the driving force',
        type: 'numeric',
        question: 'Numerically: if the net force on the trolley is 6 N and it travels 4 m, how much work is done on it (in joules)?',
        answer: '24', tolerance: 0.5,
        hint: 'Work = net force × distance.',
        whyCorrect: 'Correct: W = F × d = 6 N × 4 m = 24 J. The read-out on screen computes exactly this as the trolley moves.',
        misconception: 'If you got a different value, check you multiplied force by distance — adding them or forgetting friction are the classic slips.',
        concept: 'work-energy',
      },
      {
        id: 'q-mc-friction', trigger: 'slider:Friction', triggerLabel: 'you raised friction',
        type: 'mc',
        question: 'You raised friction. What does the friction force actually do to the trolley’s motion?',
        choices: [
          'It opposes the motion, reducing the net force and therefore the acceleration',
          'It makes the trolley speed up because energy is released',
          'It changes the trolley’s mass',
          'Nothing — friction only acts on rough surfaces, and this track is smooth',
        ],
        answer: 'It opposes the motion, reducing the net force and therefore the acceleration',
        hint: 'Net force = driving force − friction.',
        whyCorrect: 'Correct. Friction acts backwards, so the net force (F − f) shrinks and with it the acceleration a = (F − f)/m.',
        misconception: 'Thinking friction “adds energy” is the usual trap — it only ever takes usable energy away as heat.',
        concept: 'friction-net-force',
      },
      ...(advanced ? ([{
        id: 'q-adv-limit', trigger: 'drag:cart', triggerLabel: 'you moved the trolley itself',
        type: 'short',
        question: 'This model assumes friction is constant. Name one real situation in "${t}" where that assumption fails.',
        answer: 'air resistance',
        hint: 'Think about what grows with speed.',
        whyCorrect: 'Right — at higher speeds, air resistance grows with velocity, so a constant-friction model under-predicts the resisting force.',
        misconception: 'If you said mass changes: mass is constant here; it’s the resisting force that varies with speed.',
        concept: 'model-limitations',
      }] as LabQuestion[]) : []),
    ],
    concepts: ['newton-second-law', 'work-energy', 'friction-net-force'],
    limitations: null,
  };
}

/* --------------------------- scene: circuits --------------------------- */

function buildCircuit(t: string, advanced: boolean): Pick<LabScene, 'kind' | 'mission' | 'objects' | 'variables' | 'questions' | 'concepts' | 'limitations'> {
  const obj = (id: string, kind: string, label: string, x: number, y: number, w: number, h: number, value?: number): SceneObject =>
    ({ id, kind, label, x, y, w, h, rot: 0, value });

  return {
    kind: 'circuit',
    mission: `Mission: build a working circuit for "${t}". Drag the bulb into the gap between the battery and the switch to close the loop, then set the voltage and watch the current.`,
    objects: [
      obj('battery', 'battery', 'Battery', 8, 40, 14, 18, 6),
      obj('bulb', 'bulb', 'Bulb (drag me into the gap)', 50, 70, 13, 15),
      obj('switch', 'switch', 'Switch', 30, 40, 12, 12, 0),
      obj('gap', 'gap', 'Gap — place the bulb here', 50, 40, 13, 15),
    ],
    variables: [
      { name: 'Voltage', min: 1, max: 12, step: 1, unit: 'V', initial: 6 },
      { name: 'Resistance', min: 1, max: 24, step: 1, unit: 'Ω', initial: 6 },
    ],
    questions: [
      {
        id: 'q-place-bulb', trigger: 'drop:bulb', triggerLabel: 'you closed the circuit by placing the bulb',
        type: 'short',
        question: 'The bulb is in place and the loop is closed. In your own words: what does the battery do for the electrons in this circuit?',
        answer: 'push|drive|energy|voltage|force|potential',
        hint: 'Think pump, not tank.',
        whyCorrect: 'Exactly — the battery provides the potential difference (the “push”) that drives charge around the loop; it does not store electrons or use them up.',
        misconception: 'A common belief is that the battery “uses up current”. Current is conserved; energy is what the battery supplies.',
        concept: 'potential-difference',
      },
      {
        id: 'q-ohm', trigger: 'slider:Voltage', triggerLabel: 'you changed the voltage',
        type: 'numeric',
        question: 'Using Ohm’s law with the on-screen values: if V = 12 V and R = 4 Ω, what is the current in amps?',
        answer: '3', tolerance: 0.1,
        hint: 'I = V ÷ R.',
        whyCorrect: 'Correct: I = V/R = 12 ÷ 4 = 3 A — the same calculation the ammeter on screen performs.',
        misconception: 'If you multiplied instead of dividing, remember Ohm’s law is I = V/R: more resistance means less current for the same voltage.',
        concept: 'ohms-law',
      },
      {
        id: 'q-mc-series', trigger: 'drop:bulb', triggerLabel: 'you completed the loop',
        type: 'mc',
        question: 'A second identical bulb is added in series. What happens to the first bulb?',
        choices: ['It gets dimmer because the total resistance doubles and current halves', 'It gets brighter', 'It stays exactly the same', 'It goes out completely'],
        answer: 'It gets dimmer because the total resistance doubles and current halves',
        hint: 'Track what happens to the current first.',
        whyCorrect: 'Right. In series, resistances add (2R), so current halves (I = V/2R) and each bulb gets half the power — dimmer.',
        misconception: '“Brightness uses up charge” is the misconception to drop — brightness follows from power = I²R, which fell because current fell.',
        concept: 'series-circuits',
      },
      ...(advanced ? ([{
        id: 'q-adv-power', trigger: 'slider:Resistance', triggerLabel: 'you lowered the resistance',
        type: 'numeric',
        question: 'Power in the bulb is P = V²/R. With V = 6 V and R = 3 Ω, what is the power in watts?',
        answer: '12', tolerance: 0.5,
        hint: 'Square the voltage first, then divide.',
        whyCorrect: 'Correct: P = 6²/3 = 36/3 = 12 W.',
        misconception: 'Forgetting to square V is the common error here — power depends on V², which is why small voltage changes have big effects.',
        concept: 'electrical-power',
      }] as LabQuestion[]) : []),
    ],
    concepts: ['potential-difference', 'ohms-law', 'series-circuits'],
    limitations: null,
  };
}

/* ----------------------------- scene: cell ----------------------------- */

function buildCell(t: string, advanced: boolean): Pick<LabScene, 'kind' | 'mission' | 'objects' | 'variables' | 'questions' | 'concepts' | 'limitations'> {
  const obj = (id: string, kind: string, label: string, x: number, y: number, w: number, h: number, value?: number): SceneObject =>
    ({ id, kind, label, x, y, w, h, rot: 0, value });

  return {
    kind: 'cell',
    mission: `Mission: assemble the cell for "${t}". Drag each organelle from the tray onto the spot inside the cell where it belongs, then label-check your cell.`,
    objects: [
      obj('membrane', 'membrane', 'Cell membrane', 20, 18, 60, 64),
      obj('nucleus', 'nucleus', 'Nucleus (drag to centre)', 74, 12, 14, 16),
      obj('mito', 'mito', 'Mitochondrion', 74, 40, 15, 10),
      obj('chloro', 'chloro', 'Chloroplast', 74, 66, 15, 10),
      obj('slot-nucleus', 'slot', 'Nucleus spot', 42, 30, 14, 16),
      obj('slot-mito', 'slot', 'Mitochondrion spot', 62, 55, 15, 10),
      obj('slot-chloro', 'slot', 'Chloroplast spot', 28, 55, 15, 10),
    ],
    variables: [],
    questions: [
      {
        id: 'q-nucleus', trigger: 'drop:nucleus', triggerLabel: 'you placed the nucleus',
        type: 'short',
        question: 'You placed the nucleus. What does it contain, and why does almost every activity in the cell depend on it?',
        answer: 'dna|genes|genetic|chromosome',
        hint: 'It is the instruction manual.',
        whyCorrect: 'Correct — the nucleus stores DNA, the instructions for building every protein. Since enzymes and structures are proteins, nearly everything depends on it.',
        misconception: 'The nucleus does not “power” the cell — that job belongs to the mitochondrion. The nucleus directs; mitochondria supply.',
        concept: 'nucleus-dna',
      },
      {
        id: 'q-mito', trigger: 'drop:mito', triggerLabel: 'you placed the mitochondrion',
        type: 'mc',
        question: 'A muscle cell runs out of energy quickly. Which organelle would you expect it to have many of — and what does that organelle do?',
        choices: ['Mitochondria — they release energy from glucose in respiration', 'Chloroplasts — they capture sunlight', 'A large nucleus — it stores more DNA', 'Extra membrane — it makes the cell stronger'],
        answer: 'Mitochondria — they release energy from glucose in respiration',
        hint: 'Match the organelle’s job to the cell’s problem.',
        whyCorrect: 'Right — mitochondria carry out aerobic respiration, releasing energy from glucose, so active cells like muscle are packed with them.',
        misconception: 'Chloroplasts capture light for photosynthesis — that is a plant-cell job, not an energy-release job for muscle.',
        concept: 'mitochondria-respiration',
      },
      ...(advanced ? ([{
        id: 'q-adv-specialise', trigger: 'drop:chloro', triggerLabel: 'you placed the chloroplast',
        type: 'short',
        question: 'Root cells of the same plant have no chloroplasts. Explain why in terms of function.',
        answer: 'no light|underground|dark|not exposed',
        hint: 'Where do roots live? What is their job?',
        whyCorrect: 'Exactly — chloroplasts absorb light for photosynthesis, and roots are underground with no light; their job is anchorage and water uptake, so the organelle would be useless cargo.',
        misconception: '“All plant cells are identical” is the trap — cells specialise by expressing only the organelles their job needs.',
        concept: 'cell-specialisation',
      }] as LabQuestion[]) : []),
    ],
    concepts: ['nucleus-dna', 'mitochondria-respiration', 'cell-specialisation'],
    limitations: null,
  };
}

/* --------------------------- scene: molecules --------------------------- */

function buildMolecules(t: string, advanced: boolean): Pick<LabScene, 'kind' | 'mission' | 'objects' | 'variables' | 'questions' | 'concepts' | 'limitations'> {
  const obj = (id: string, kind: string, label: string, x: number, y: number, w: number, h: number, value?: number): SceneObject =>
    ({ id, kind, label, x, y, w, h, rot: 0, value });

  return {
    kind: 'molecules',
    mission: `Mission: investigate "${t}" at the particle level. Drag the atoms together to build a water molecule (2 hydrogens + 1 oxygen), then raise the temperature and watch the particles respond.`,
    objects: [
      obj('o1', 'atom-o', 'Oxygen atom', 20, 30, 12, 12),
      obj('h1', 'atom-h', 'Hydrogen atom', 60, 22, 9, 9),
      obj('h2', 'atom-h', 'Hydrogen atom', 66, 55, 9, 9),
      obj('beaker', 'beaker', 'Heater', 40, 78, 24, 12),
    ],
    variables: [
      { name: 'Temperature', min: 0, max: 100, step: 5, unit: '°C', initial: 20 },
    ],
    questions: [
      {
        id: 'q-bond', trigger: 'drop:*', triggerLabel: 'you joined atoms into a molecule',
        type: 'short',
        question: 'You built a water molecule. Why does one oxygen bind exactly two hydrogens — what determines the ratio?',
        answer: 'electron|valence|shell|charge|bond',
        hint: 'Count the outer electrons.',
        whyCorrect: 'Correct — oxygen has two unpaired outer electrons, so it forms two covalent bonds, one with each hydrogen. The ratio 2:1 comes from electron shells, not choice.',
        misconception: 'Atoms do not bond “to become stable by any number” — the exact electron count fixes the exact ratio.',
        concept: 'covalent-bonding',
      },
      {
        id: 'q-temp', trigger: 'slider:Temperature', triggerLabel: 'you raised the temperature',
        type: 'mc',
        question: 'You raised the temperature. What are the particles in the liquid actually doing differently now?',
        choices: ['They move faster and collide harder and more often', 'They get larger', 'They change into a different substance', 'They stop moving'],
        answer: 'They move faster and collide harder and more often',
        hint: 'Temperature is a measurement of something — of what?',
        whyCorrect: 'Correct — temperature measures average particle kinetic energy. Higher temperature means faster particles, harder and more frequent collisions.',
        misconception: 'Heat does not make particles “expand into bigger particles” — particle size is fixed; speed and spacing change.',
        concept: 'particle-theory',
      },
      ...(advanced ? ([{
        id: 'q-adv-rate', trigger: 'slider:Temperature', triggerLabel: 'you pushed the temperature further',
        type: 'numeric',
        question: 'A rule of thumb says a 10 °C rise roughly doubles a reaction rate. Starting at 20 °C, by what factor does the rate grow at 50 °C?',
        answer: '8', tolerance: 0.5,
        hint: 'How many 10-degree doublings from 20 to 50?',
        whyCorrect: 'Correct — 20→30→40→50 is three doublings: 2×2×2 = 8 times faster.',
        misconception: 'If you said 3 (or 5), check whether the steps add or multiply — each 10 °C multiplies the rate by 2.',
        concept: 'temperature-rate',
      }] as LabQuestion[]) : []),
    ],
    concepts: ['covalent-bonding', 'particle-theory'],
    limitations: 'Particle speeds and collisions follow classroom models (the doubling rule is an approximation), not full molecular dynamics.',
  };
}

/* --------------------------- scene: geometry --------------------------- */

function buildGeometry(t: string, advanced: boolean): Pick<LabScene, 'kind' | 'mission' | 'objects' | 'variables' | 'questions' | 'concepts' | 'limitations'> {
  const obj = (id: string, kind: string, label: string, x: number, y: number, w: number, h: number, value?: number): SceneObject =>
    ({ id, kind, label, x, y, w, h, rot: 0, value });

  return {
    kind: 'geometry',
    mission: `Mission: master "${t}". Drag the shapes to match them, rotate the triangle to fit the outline, and use the slider to scale — then justify what you see.`,
    objects: [
      obj('tri', 'triangle', 'Triangle (rotate me)', 12, 20, 18, 16),
      obj('outline', 'outline', 'Target outline', 55, 20, 18, 16),
      obj('sq1', 'square', 'Square', 12, 60, 12, 12),
      obj('sq2', 'square', 'Copy of square', 55, 60, 12, 12),
    ],
    variables: [
      { name: 'Scale', min: 0.5, max: 3, step: 0.5, unit: 'x', initial: 1 },
    ],
    questions: [
      {
        id: 'q-rotate', trigger: 'rotate:tri', triggerLabel: 'you rotated the triangle',
        type: 'short',
        question: 'You rotated the triangle. What is the size of each angle in an equilateral triangle, and what must all three always add to?',
        answer: '60',
        hint: 'Split 180° into three equal parts.',
        whyCorrect: 'Correct — 180° ÷ 3 = 60°. Rotation never changes angles; it only turns the whole shape.',
        misconception: 'Rotation preserves size and angles — if the angles seemed to change, what moved was your viewpoint, not the geometry.',
        concept: 'angle-sum',
      },
      {
        id: 'q-scale', trigger: 'slider:Scale', triggerLabel: 'you scaled the shapes',
        type: 'numeric',
        question: 'You scaled by 2×. If the square’s side was 3 cm, what is its area now, in cm²?',
        answer: '36', tolerance: 0.5,
        hint: 'Side first, then area. Watch the square on the scale.',
        whyCorrect: 'Correct: side 3 → 6 cm, area = 6 × 6 = 36 cm². Scaling by k multiplies area by k², not k — that is the key idea.',
        misconception: '“Area doubles when side doubles” is the classic error — area scales with the square of the scale factor (4× here).',
        concept: 'area-scale',
      },
      ...(advanced ? ([{
        id: 'q-adv-congruent', trigger: 'drag:sq1', triggerLabel: 'you overlaid the two squares',
        type: 'mc',
        question: 'After moving one square exactly over the other, they cover perfectly. Which statement is necessarily true?',
        choices: ['They are congruent', 'They are similar but not congruent', 'They are mirror images', 'Neither similar nor congruent'],
        answer: 'They are congruent',
        hint: 'Congruent = identical in shape and size.',
        whyCorrect: 'Correct — perfect covering proves both shape and size match: congruence.',
        misconception: 'Similar only requires the same shape (scaled); the perfect overlap demands equality of size too.',
        concept: 'congruence',
      }] as LabQuestion[]) : []),
    ],
    concepts: ['angle-sum', 'area-scale', 'congruence'],
    limitations: null,
  };
}

/* ---------------------------- scene: cycle ---------------------------- */

function buildCycle(t: string, advanced: boolean): Pick<LabScene, 'kind' | 'mission' | 'objects' | 'variables' | 'questions' | 'concepts' | 'limitations'> {
  const obj = (id: string, kind: string, label: string, x: number, y: number, w: number, h: number, value?: number): SceneObject =>
    ({ id, kind, label, x, y, w, h, rot: 0, value });

  return {
    kind: 'cycle',
    mission: `Mission: drive "${t}" yourself. Drag each stage token onto its place in the cycle to complete the loop, then turn up the sun (heat) and watch the cycle speed up.`,
    objects: [
      obj('sun', 'sun', 'Sun (heat source)', 8, 10, 14, 16),
      obj('evap', 'token', 'Evaporation', 70, 12, 16, 12),
      obj('cond', 'token', 'Condensation', 74, 45, 16, 12),
      obj('precip', 'token', 'Precipitation', 62, 78, 16, 12),
      obj('collect', 'token', 'Collection', 18, 78, 16, 12),
      obj('slot-evap', 'slot', 'Stage 1 slot', 30, 14, 16, 12),
      obj('slot-cond', 'slot', 'Stage 2 slot', 38, 42, 16, 12),
      obj('slot-precip', 'slot', 'Stage 3 slot', 34, 66, 16, 12),
      obj('slot-collect', 'slot', 'Stage 4 slot', 16, 44, 16, 12),
    ],
    variables: [
      { name: 'Heat', min: 0, max: 100, step: 5, unit: '%', initial: 50 },
    ],
    questions: [
      {
        id: 'q-order', trigger: 'drop:*', triggerLabel: 'you placed a stage into the cycle',
        type: 'short',
        question: 'You are ordering the stages. What ultimately powers the whole cycle — where does the energy for evaporation come from?',
        answer: 'sun|solar|light|heat',
        hint: 'Follow the energy, not the water.',
        whyCorrect: 'Correct — the Sun supplies the energy that evaporates water; gravity then pulls it back down. The cycle is energy-driven, powered from outside the Earth system.',
        misconception: 'The cycle is not powered by the water itself — without the Sun’s energy input, evaporation would stop and so would the whole loop.',
        concept: 'cycle-energy',
      },
      {
        id: 'q-heat', trigger: 'slider:Heat', triggerLabel: 'you raised the heat',
        type: 'mc',
        question: 'You raised the heat. What happens to evaporation, and what follows downstream?',
        choices: ['More evaporation → more cloud → generally more precipitation', 'Less evaporation → clearer skies', 'Nothing — heat only affects temperature readings', 'Clouds form but never produce rain'],
        answer: 'More evaporation → more cloud → generally more precipitation',
        hint: 'Trace the water: where does the extra vapour go?',
        whyCorrect: 'Right — more heat means more energetic surface molecules escape as vapour; that vapour condenses into cloud, and more of it can fall as precipitation.',
        misconception: 'Heat does not “dry the sky” — it loads the atmosphere with more water vapour, which must eventually condense back out.',
        concept: 'evaporation-condensation',
      },
      ...(advanced ? ([{
        id: 'q-adv-deficit', trigger: 'drop:*', triggerLabel: 'you completed the loop',
        type: 'short',
        question: 'A region’s rainfall stays constant but its temperature rises. Explain in one sentence why its rivers can still shrink.',
        answer: 'evaporat',
        hint: 'Two flows matter: in and out.',
        whyCorrect: 'Correct — warmer air evaporates more water from rivers and soil, so the outgoing flow grows even if the incoming rainfall is unchanged; the balance shifts toward loss.',
        misconception: '“Same rain means same water” ignores evaporation — it is the difference between inflow and outflow that sets how much water remains.',
        concept: 'water-balance',
      }] as LabQuestion[]) : []),
    ],
    concepts: ['cycle-energy', 'evaporation-condensation'],
    limitations: 'The heat response is a simple “warmer = faster evaporation” model; real evaporation also depends on wind and humidity.',
  };
}

/* ---------------------------- scene: market ---------------------------- */

function buildMarket(t: string, advanced: boolean): Pick<LabScene, 'kind' | 'mission' | 'objects' | 'variables' | 'questions' | 'concepts' | 'limitations'> {
  const obj = (id: string, kind: string, label: string, x: number, y: number, w: number, h: number, value?: number): SceneObject =>
    ({ id, kind, label, x, y, w, h, rot: 0, value });

  return {
    kind: 'market',
    mission: `Mission: run the market for "${t}". Drag the demand handle up or down, add a tax with the slider, and find the new equilibrium price.`,
    objects: [
      obj('demand', 'curve-d', 'Demand handle (drag me)', 20, 30, 60, 10),
      obj('supply', 'curve-s', 'Supply (fixed slope)', 20, 55, 60, 10),
      obj('equilibrium', 'marker', 'Equilibrium price', 20, 44, 60, 6),
    ],
    variables: [
      { name: 'Demand shift', min: -50, max: 50, step: 5, unit: '%', initial: 0 },
      { name: 'Tax rate', min: 0, max: 60, step: 5, unit: '%', initial: 0 },
    ],
    questions: [
      {
        id: 'q-demand', trigger: 'drag:demand', triggerLabel: 'you shifted demand',
        type: 'short',
        question: 'You moved demand up. Why does price rise even though the product itself has not changed?',
        answer: 'scarce|shortage|compete|willing|more buyers|higher demand',
        hint: 'What are buyers now competing for?',
        whyCorrect: 'Correct — with more demand at every price, buyers bid for the limited supply, and the price settles higher where the curves cross again.',
        misconception: 'Sellers do not “raise price because they can” in this model — the price rise is the outcome of shortage at the old price, not a choice.',
        concept: 'demand-price',
      },
      {
        id: 'q-tax', trigger: 'slider:Tax rate', triggerLabel: 'you added a tax',
        type: 'numeric',
        question: 'Using the model P = 100 + demandShift − 0.8 × tax: with demand shift +20 and tax 25%, what is the price index?',
        answer: '100', tolerance: 1,
        hint: 'Substitute the two numbers into the formula.',
        whyCorrect: 'Correct: P = 100 + 20 − 0.8 × 25 = 100. The demand boost and the tax drag exactly cancel in this case — the on-screen marker shows the same calculation.',
        misconception: 'Taxes do not always “raise the final price one-for-one” — here part of the tax is absorbed by the seller, so price rises by 0.8 per unit of tax, not 1.',
        concept: 'tax-incidence',
      },
      ...(advanced ? ([{
        id: 'q-adv-elastic', trigger: 'slider:Demand shift', triggerLabel: 'you explored demand shifts both ways',
        type: 'mc',
        question: 'If supply is very steep (inelastic), who bears most of a new tax?',
        choices: ['Consumers, because quantity can’t easily shrink to absorb it', 'Producers, always', 'The government, from tax revenue', 'Nobody — taxes don’t affect prices'],
        answer: 'Consumers, because quantity can’t easily shrink to absorb it',
        hint: 'If supply barely responds, what must adjust instead?',
        whyCorrect: 'Correct — with inelastic supply, quantity cannot move much, so the price rises almost the full tax: consumers pay most of it.',
        misconception: 'The party that “writes the cheque” is not the party that bears the tax — burden depends on elasticity, not on who remits it.',
        concept: 'tax-burden',
      }] as LabQuestion[]) : []),
    ],
    concepts: ['demand-price', 'tax-incidence'],
    limitations: 'Prices come from a linear supply-demand teaching model; real markets are noisier and rarely this clean.',
  };
}

/* ---------------------------- scene: sorting ---------------------------- */

function buildSorting(t: string, advanced: boolean): Pick<LabScene, 'kind' | 'mission' | 'objects' | 'variables' | 'questions' | 'concepts' | 'limitations'> {
  const obj = (id: string, kind: string, label: string, x: number, y: number, w: number, h: number, value?: number): SceneObject =>
    ({ id, kind, label, x, y, w, h, rot: 0, value });

  return {
    kind: 'sorting',
    mission: `Mission: sort it out for "${t}". Drag the data cards to arrange them in order, and compare how many steps different strategies take.`,
    objects: [
      obj('c5', 'card', 'Card 5', 15, 25, 12, 12, 5),
      obj('c2', 'card', 'Card 2', 32, 25, 12, 12, 2),
      obj('c8', 'card', 'Card 8', 49, 25, 12, 12, 8),
      obj('c1', 'card', 'Card 1', 66, 25, 12, 12, 1),
      obj('c6', 'card', 'Card 6', 83, 25, 12, 12, 6),
    ],
    variables: [],
    questions: [
      {
        id: 'q-compare', trigger: 'drag:*', triggerLabel: 'you compared and swapped two cards',
        type: 'short',
        question: 'You just compared and swapped two cards. In sorting, what decides whether two items must be compared at all?',
        answer: 'order|position|sequence|value|size',
        hint: 'What property of the pair matters?',
        whyCorrect: 'Correct — comparison is driven by the values and their required order: any two items whose relative order is not yet known are candidates for comparison.',
        misconception: 'Sorting algorithms do not “know” where things go — they discover order through comparisons; fewer comparisons means a smarter strategy.',
        concept: 'comparison-sorting',
      },
      {
        id: 'q-steps', trigger: 'drag:*', triggerLabel: 'you made another swap',
        type: 'numeric',
        question: 'A simple strategy compares each card with each other card. For 5 cards, what is the maximum number of pairwise comparisons needed?',
        answer: '10', tolerance: 0,
        hint: 'Pair counting: n choose 2.',
        whyCorrect: 'Correct: 5 × 4 ÷ 2 = 10 pairwise comparisons in the worst case — try counting the pairs on screen.',
        misconception: 'If you said 25, that counts every pair twice (A-vs-B and B-vs-A). Each unordered pair is compared once.',
        concept: 'algorithm-complexity',
      },
      ...(advanced ? ([{
        id: 'q-adv-bigO', trigger: 'drag:*', triggerLabel: 'you kept sorting',
        type: 'mc',
        question: 'This “compare everything” strategy grows like n². Why is that a problem for a million items?',
        choices: ['Steps grow ~10¹² — impractically many', 'It is not a problem — computers are fast', 'It uses too much memory, not time', 'It only works for numbers'],
        answer: 'Steps grow ~10¹² — impractically many',
        hint: 'Square a million.',
        whyCorrect: 'Correct — (10⁶)² = 10¹² comparisons would take years even at a billion comparisons per second; better strategies grow like n·log n.',
        misconception: '“Computers are fast” is the classic trap — growth rate beats raw speed; that is why algorithm choice matters.',
        concept: 'big-o',
      }] as LabQuestion[]) : []),
    ],
    concepts: ['comparison-sorting', 'algorithm-complexity'],
    limitations: null,
  };
}

/* ===================== topic → scene kind matching ===================== */

export function sceneKindFor(topic: string, subject: string): SceneKind {
  const t = topic.toLowerCase();
  // Specific, high-signal matches first.
  if (/circuit|current|voltage|electric|ohm|battery|resist/.test(t)) return 'circuit';
  if (/force|motion|acceler|velocity|newton|friction|momentum|pulley|lever|speed/.test(t)) return 'motion';
  if (/photosynth|cell|organelle|mitochondri|nucleus|digest|respirat|blood|heart|enzyme|body/.test(t)) return 'cell';
  if (/atom|molecule|bond|reaction|acid|base|particle|combustion|catalyst|water state|state of matter|gas|liquid/.test(t)) return 'molecules';
  if (/fraction|geometry|triangle|angle|transform|symmetry|shape|area|scale|congruen|polygon|circle/.test(t)) return 'geometry';
  if (/water cycle|cycle|evaporat|condensat|precipitat|rain|cloud|process|stages of/.test(t)) return 'cycle';
  if (/supply|demand|market|price|tax|inflation|trade|economy/.test(t)) return 'market';
  if (/sort|algorithm|binary|data|computer|search|order/.test(t)) return 'sorting';
  // Fall back by subject.
  switch (subject) {
    case 'Physics': return 'motion';
    case 'Biology': return 'cell';
    case 'Chemistry': return 'molecules';
    case 'Mathematics': return 'geometry';
    case 'Geography': return 'cycle';
    case 'Economics': return 'market';
    case 'Computer Science': return 'sorting';
    default: return 'cycle';
  }
}

/* ========================= answer evaluation ========================= */

export interface Evaluation {
  correct: boolean;
  closeMatch: boolean;      // numerically within tolerance but not exact, or keyword partial
  message: string;          // full feedback to show
}

export function evaluateAnswer(q: LabQuestion, raw: string): Evaluation {
  const given = raw.trim();
  if (!given) return { correct: false, closeMatch: false, message: 'Type an answer first — thinking counts only when shared.' };

  if (q.type === 'mc') {
    const correct = normalize(given) === normalize(q.answer) ||
      normalize(given) === normalize(q.answer).slice(0, 1); // allow "A"/"B" picks
    return {
      correct,
      closeMatch: false,
      message: correct
        ? `${q.whyCorrect}`
        : `Not quite. ${q.misconception} The correct choice is: “${q.answer}”. Take another look — you can try again.`,
    };
  }

  if (q.type === 'numeric') {
    const target = Number(q.answer);
    const val = Number(given.replace(/[^\d.-]/g, ''));
    if (!Number.isFinite(val)) {
      return { correct: false, closeMatch: false, message: `“${given}” is not a number. This question needs a numerical answer — ${q.hint}` };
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
          ? `Close — right ballpark, wrong precision. ${q.hint} Work it through again: the answer is ${q.answer}.`
          : `Not correct. ${q.misconception} The actual value is ${q.answer}. Have another go at a similar case to lock it in.`,
    };
  }

  // short: keyword-based meaning check, not exact wording
  const keys = q.answer.split('|').map(k => k.trim().toLowerCase());
  const text = normalize(given);
  const correct = keys.some(k => text.includes(k));
  return {
    correct,
    closeMatch: false,
    message: correct
      ? q.whyCorrect
      : `Not yet — I looked for the core idea, not exact wording. ${q.misconception} Key idea: ${q.hint} Try rephrasing your answer around that, or take the hint and submit again.`,
  };
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/^(a|b|c|d)[).]\s*/i, '').replace(/[^a-z0-9%°Ω.\-/ ]/gi, '').replace(/\s+/g, ' ').trim();
}

