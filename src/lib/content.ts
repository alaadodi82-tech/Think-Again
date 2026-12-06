export type NodeStatus = 'locked' | 'learning' | 'revision' | 'mastered';

export interface MapNode {
  id: string;
  subject: string;
  chapter: string;
  title: string;
  status: NodeStatus;
  mastery: number;
  x: number;
  y: number;
  prereqs: string[];
  description: string;
  objectives: string[];
}

export const learningMap: MapNode[] = [
  {
    id: 'n-photosynthesis', subject: 'Biology', chapter: 'Plant Systems', title: 'Photosynthesis',
    status: 'mastered', mastery: 92, x: 22, y: 24, prereqs: [],
    description: 'How plants convert light energy into chemical energy stored in glucose.',
    objectives: ['Describe the light-dependent reactions', 'Explain the Calvin cycle', 'Interpret limiting-factor graphs'],
  },
  {
    id: 'n-cellrespiration', subject: 'Biology', chapter: 'Plant Systems', title: 'Cell Respiration',
    status: 'learning', mastery: 58, x: 40, y: 34, prereqs: ['n-photosynthesis'],
    description: 'How cells release energy from glucose through aerobic and anaerobic pathways.',
    objectives: ['Write the respiration equation', 'Compare aerobic vs anaerobic respiration', 'Explain the role of mitochondria'],
  },
  {
    id: 'n-enzymes', subject: 'Biology', chapter: 'Cell Biology', title: 'Enzymes & Reactions',
    status: 'revision', mastery: 44, x: 18, y: 55, prereqs: [],
    description: 'Biological catalysts, the lock-and-key model, and factors affecting reaction rate.',
    objectives: ['Explain enzyme specificity', 'Describe the effect of temperature and pH', 'Interpret rate graphs'],
  },
  {
    id: 'n-celldivision', subject: 'Biology', chapter: 'Cell Biology', title: 'Cell Division',
    status: 'learning', mastery: 62, x: 38, y: 70, prereqs: ['n-enzymes'],
    description: 'Mitosis, meiosis, and how genetic information passes to new cells.',
    objectives: ['Order the stages of mitosis', 'Compare mitosis and meiosis', 'Explain why daughter cells are identical'],
  },
  {
    id: 'n-genetics', subject: 'Biology', chapter: 'Inheritance', title: 'Genetics & Inheritance',
    status: 'locked', mastery: 0, x: 62, y: 78, prereqs: ['n-celldivision'],
    description: 'Punnett squares, dominant and recessive alleles, and predicting offspring.',
    objectives: ['Draw Punnett squares', 'Use terms: allele, genotype, phenotype', 'Predict inheritance ratios'],
  },
  {
    id: 'n-forces', subject: 'Physics', chapter: 'Mechanics', title: 'Forces & Motion',
    status: 'mastered', mastery: 88, x: 70, y: 18, prereqs: [],
    description: 'Newtons three laws, friction, and free-body force diagrams.',
    objectives: ['State Newtons laws', 'Calculate F = ma', 'Draw force diagrams'],
  },
  {
    id: 'n-energy', subject: 'Physics', chapter: 'Mechanics', title: 'Energy & Work',
    status: 'learning', mastery: 55, x: 84, y: 38, prereqs: ['n-forces'],
    description: 'Kinetic and potential energy, work done, and the principle of energy conservation.',
    objectives: ['Calculate KE and GPE', 'Explain energy conservation', 'Analyse sankey diagrams'],
  },
  {
    id: 'n-waves', subject: 'Physics', chapter: 'Waves', title: 'Waves & Sound',
    status: 'revision', mastery: 40, x: 66, y: 55, prereqs: ['n-forces'],
    description: 'Wave properties, frequency, wavelength, and the speed of sound.',
    objectives: ['Use v = f x wavelength', 'Compare longitudinal and transverse waves', 'Describe the electromagnetic spectrum'],
  },
  {
    id: 'n-circuits', subject: 'Physics', chapter: 'Electricity', title: 'Electric Circuits',
    status: 'locked', mastery: 0, x: 82, y: 72, prereqs: ['n-energy'],
    description: 'Current, voltage, resistance, and series versus parallel circuits.',
    objectives: ['Apply Ohms law', 'Build virtual series and parallel circuits', 'Calculate power dissipation'],
  },
  {
    id: 'n-bonding', subject: 'Chemistry', chapter: 'Atomic Structure', title: 'Chemical Bonding',
    status: 'mastered', mastery: 85, x: 8, y: 20, prereqs: [],
    description: 'Ionic, covalent, and metallic bonding and how they explain material properties.',
    objectives: ['Compare bond types', 'Draw dot-and-cross diagrams', 'Relate bonding to melting points'],
  },
  {
    id: 'n-reactions', subject: 'Chemistry', chapter: 'Reactions', title: 'Reaction Rates',
    status: 'learning', mastery: 51, x: 12, y: 40, prereqs: ['n-bonding'],
    description: 'Collision theory and the factors that change how fast reactions happen.',
    objectives: ['Explain collision theory', 'Predict effects of temperature and concentration', 'Evaluate rate graphs'],
  },
  {
    id: 'n-acids', subject: 'Chemistry', chapter: 'Reactions', title: 'Acids & Bases',
    status: 'locked', mastery: 0, x: 24, y: 88, prereqs: ['n-reactions'],
    description: 'pH scale, neutralisation reactions, and titration calculations.',
    objectives: ['Use the pH scale', 'Write neutralisation equations', 'Complete titration calculations'],
  },
  {
    id: 'n-algebra', subject: 'Mathematics', chapter: 'Algebra', title: 'Algebraic Fractions',
    status: 'learning', mastery: 60, x: 50, y: 10, prereqs: [],
    description: 'Simplifying, adding, and solving equations involving algebraic fractions.',
    objectives: ['Simplify algebraic fractions', 'Add with different denominators', 'Solve fractional equations'],
  },
  {
    id: 'n-quadratics', subject: 'Mathematics', chapter: 'Algebra', title: 'Quadratic Equations',
    status: 'locked', mastery: 0, x: 62, y: 26, prereqs: ['n-algebra'],
    description: 'Solving quadratics by factorising, completing the square, and the quadratic formula.',
    objectives: ['Factorise quadratics', 'Use the quadratic formula', 'Interpret discriminant values'],
  },
  {
    id: 'n-trig', subject: 'Mathematics', chapter: 'Geometry', title: 'Trigonometry',
    status: 'revision', mastery: 38, x: 48, y: 48, prereqs: ['n-algebra'],
    description: 'SOHCAHTOA, sine and cosine rules, and angles of elevation.',
    objectives: ['Apply SOHCAHTOA', 'Use sine and cosine rules', 'Solve triangle problems'],
  },
];

export const nodeStatusMeta: Record<NodeStatus, { label: string; color: string; glow: string }> = {
  mastered: { label: 'Mastered', color: '#4CC98D', glow: 'rgba(76,201,141,0.45)' },
  learning: { label: 'Learning', color: '#9F7BE0', glow: 'rgba(159,123,224,0.5)' },
  revision: { label: 'Needs Revision', color: '#F5B04C', glow: 'rgba(245,176,76,0.45)' },
  locked: { label: 'Locked', color: '#6F6390', glow: 'rgba(111,99,144,0.25)' },
};

/* ---------------------------------- Tutor ---------------------------------- */

export interface TutorReply {
  text: string;
  misconception?: string;
  followUps?: string[];
}

interface ExplanationStyle {
  title: string;
  icon: string;
  desc: string;
}

export const explanationStyles: ExplanationStyle[] = [
  { title: 'Simple Explanation', icon: 'Lightbulb', desc: 'Plain words, no jargon' },
  { title: 'Real-Life Example', icon: 'Home', desc: 'Everyday connections' },
  { title: 'Visual Explanation', icon: 'Image', desc: 'Picture it in your mind' },
  { title: 'Step-by-Step', icon: 'Footprints', desc: 'Build it piece by piece' },
  { title: 'Interactive Explanation', icon: 'SlidersHorizontal', desc: 'Questions that guide you' },
];

const topicKnowledge: Record<string, { core: string; steps: string[]; example: string; visual: string; simple: string; interactive: string[] }> = {
  photosynthesis: {
    simple: 'Plants make their own food. They take in sunlight, water and carbon dioxide, and turn them into glucose (a sugar) and oxygen. Light energy becomes stored chemical energy.',
    core: 'Photosynthesis converts light energy into chemical energy. In the light-dependent reactions (thylakoid membranes), chlorophyll absorbs light, splits water, and produces ATP and NADPH while releasing oxygen. In the Calvin cycle (stroma), CO2 is fixed using that ATP and NADPH to build glucose.',
    steps: ['Chlorophyll in the thylakoid absorbs light energy', 'Water molecules are split; oxygen is released as waste', 'The energy is stored temporarily as ATP and NADPH', 'In the Calvin cycle, CO2 combines with these to build glucose'],
    example: 'A leaf works like a solar-powered kitchen: sunlight is the electricity, CO2 and water are the ingredients, and glucose is the meal it cooks. The oxygen is like steam escaping from the pot.',
    visual: 'Picture a green solar panel (the leaf). Arrows flow in from the sun and from the soil (water) and air (CO2). Inside, two connected machines: the light machine charging batteries (ATP), and the sugar factory consuming those batteries to produce glucose.',
    interactive: ['What three inputs does a plant need for photosynthesis?', 'Where exactly does the light-dependent reaction happen?', 'Why is oxygen released, from which molecule does it come?'],
  },
  respiration: {
    simple: 'Respiration is how cells unlock the energy stored in food. Glucose is broken down, and the energy is captured in a usable form called ATP.',
    core: 'Aerobic respiration fully oxidises glucose: glycolysis in the cytoplasm, then the Krebs cycle and electron transport chain in mitochondria, yielding about 32 ATP per glucose. Anaerobic respiration happens without oxygen, giving only 2 ATP plus lactate (muscles) or ethanol and CO2 (yeast).',
    steps: ['Glucose enters the cell through the membrane', 'Glycolysis splits glucose into pyruvate in the cytoplasm', 'With oxygen: Krebs cycle + electron transport chain in mitochondria produce ~32 ATP', 'Without oxygen: fermentation produces only 2 ATP plus lactate or ethanol'],
    example: 'Glucose is like a payasam mix with lots of stored energy. Your cells "burn" it slowly and safely, and instead of heat they bank the energy as ATP, the currency every cell can spend.',
    visual: 'Imagine a glucose coin entering a currency exchange (the mitochondrion) and coming out as a stack of 32 smaller ATP coins. Without oxygen, the exchange is closed and you only get 2 coins plus a leftover (lactate).',
    interactive: ['Where in the cell does aerobic respiration take place?', 'How many ATP does anaerobic respiration produce compared with aerobic?', 'Why do your muscles ache after sprinting?'],
  },
  enzymes: {
    simple: 'Enzymes are helpers that speed up reactions in your body. Each enzyme fits only one specific molecule, like a key fits one lock.',
    core: 'Enzymes are globular proteins that catalyse reactions by lowering activation energy. The substrate binds the active site (lock-and-key / induced-fit model). Rate rises with temperature until denaturation, and each enzyme has an optimal pH.',
    steps: ['Substrate collides with the enzymes active site', 'An enzyme-substrate complex forms', 'The reaction happens and products are released', 'The enzyme is unchanged and can be reused'],
    example: 'Amylase in your saliva starts breaking down bread into sugar while you chew. That is why a plain cracker starts tasting sweet after a minute.',
    visual: 'Picture a jigsaw piece (substrate) clicking into its matching socket (active site). Heat the picture too much and the socket melts out of shape, the piece no longer fits: that is denaturation.',
    interactive: ['What happens at the active site?', 'Why does very high temperature stop the enzyme working?', 'What does "specific" mean for an enzyme?'],
  },
};

function keyFor(topic: string): string {
  const t = topic.toLowerCase();
  for (const k of Object.keys(topicKnowledge)) {
    if (t.includes(k.slice(0, 6))) return k;
  }
  if (t.includes('photo')) return 'photosynthesis';
  if (t.includes('respir') || t.includes('energy release')) return 'respiration';
  if (t.includes('enzyme') || t.includes('catalys')) return 'enzymes';
  return 'photosynthesis';
}

export function tutorReply(question: string, topic: string): TutorReply {
  const q = question.toLowerCase();
  const key = keyFor(topic || question);
  const k = topicKnowledge[key];

  if (q.includes('hint') || q.includes('stuck') || q.includes('help me start')) {
    return { text: `Here is a hint to get you moving on ${topic || 'this topic'}:\n\nThink about the inputs first. Every process in biology has something coming in and something going out. Sketch the two sides before writing any full answer — half of understanding is just knowing what goes where.\n\nWhen you have a sketch, tell me what you think happens in the middle step and I will check it.`, followUps: ['Give me a worked example', 'What am I likely to get wrong?'] };
  }
  if (q.includes('why') && (q.includes('important') || q.includes('matter'))) {
    return { text: `Great question — examiners love this one.\n\n${k.core}\n\nThe big idea: without this process, energy and matter could not move through living systems the way they do. If you can explain that sentence in your own words, you truly understand it.` };
  }
  if (q.includes('example') || q.includes('real life') || q.includes('real-life')) {
    return { text: `Here is a real-life way to see it:\n\n${k.example}\n\nNotice how every technical term maps onto something familiar. Try re-telling this example back to me in your own words — that is the fastest way to lock it in.` };
  }
  if (q.includes('dont understand') || q.includes("don't understand") || q.includes('confus') || q.includes('hard') || q.includes('difficult')) {
    return { text: `No problem — let us strip it right back.\n\n${k.simple}\n\nIf that clicks, we can layer the detail back on top one step at a time. Which part still feels foggy: the inputs, the steps, or why it happens?`, misconception: 'Often what feels like confusion here is a missing prerequisite: make sure you can describe the molecules involved before revisiting the full process.' };
  }
  const num = q.match(/\b\d+\s*[+\-x*/]\s*\d+\b/);
  if (num) {
    return { text: `Let us work through ${num[0]} together.\n\nStep 1: identify what kind of operation this is.\nStep 2: apply the order of operations (brackets first, then multiplication/division, then addition/subtraction).\nStep 3: simplify.\n\nWalk me through your first step and I will tell you straight away if you are on track.` };
  }
  return {
    text: `${k.core}\n\nHere is the process broken into steps:\n${k.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nWant me to explain it a different way, give a real-life example, or test you on it?`,
    followUps: ['Explain it more simply', 'Give me a real-life example', 'Quiz me on this'],
  };
}

export function explainInStyle(style: string, topic: string): string {
  const k = topicKnowledge[keyFor(topic)];
  switch (style) {
    case 'Simple Explanation': return k.simple;
    case 'Real-Life Example': return k.example;
    case 'Visual Explanation': return k.visual;
    case 'Step-by-Step': return k.steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
    case 'Interactive Explanation': return 'Answer these and I will adapt:\n\n' + k.interactive.map(q => `- ${q}`).join('\n');
    default: return k.simple;
  }
}

export interface DiagnosisRow { area: string; state: 'strong' | 'partial' | 'missing' | 'misconception'; detail: string; }

export const aiDiagnosis: DiagnosisRow[] = [
  { area: 'Light-dependent reactions', state: 'strong', detail: 'You can name the inputs and outputs accurately. Keep this strength.' },
  { area: 'Calvin cycle stages', state: 'partial', detail: 'You describe the outcome but skip intermediates. A 10-minute targeted walkthrough is recommended.' },
  { area: 'Role of chlorophyll', state: 'misconception', detail: 'You wrote that chlorophyll "makes" energy. It absorbs and converts light energy — it does not create it.' },
  { area: 'Limiting factors', state: 'missing', detail: 'Not yet studied. This is a prerequisite for the upcoming yield-optimisation lesson.' },
];

/* --------------------------------- Detective -------------------------------- */

export interface DetectiveMistake {
  id: string;
  wrong: string;
  correct: string;
  explanation: string;
}

export interface DetectiveCase {
  subject: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  intro: string;
  statements: { id: string; text: string; isMistake: boolean }[];
  mistakes: DetectiveMistake[];
}

export function generateCase(subject: string, topicInput: string, difficulty: string, count: number): DetectiveCase {
  const topic = topicInput.trim() || 'Photosynthesis';
  const t = topic.toLowerCase();

  const templates: Record<string, DetectiveCase> = {
    photosynthesis: {
      subject, topic, difficulty: difficulty as DetectiveCase['difficulty'],
      intro: 'A student submitted this explanation of photosynthesis. Some statements are wrong. Identify them.',
      statements: [
        { id: 's1', text: 'Photosynthesis takes place in the chloroplasts of plant cells.', isMistake: false },
        { id: 's2', text: 'The light-dependent reactions occur in the mitochondria, where glucose is first split.', isMistake: true },
        { id: 's3', text: 'Chlorophyll absorbs light energy and converts it into chemical energy.', isMistake: false },
        { id: 's4', text: 'Carbon dioxide is released as a waste product of photosynthesis.', isMistake: true },
        { id: 's5', text: 'The Calvin cycle uses ATP and NADPH to build glucose from CO2.', isMistake: false },
        { id: 's6', text: 'Oxygen released during photosynthesis comes from the breakdown of water molecules.', isMistake: false },
        { id: 's7', text: 'Photosynthesis absorbs light energy, converting it into stored chemical energy in glucose.', isMistake: false },
        { id: 's8', text: 'Plants respire only at night, switching photosynthesis off during the day.', isMistake: true },
        { id: 's9', text: 'Water travels up the stem to the leaves through the xylem.', isMistake: false },
        { id: 's10', text: 'Green light is absorbed most strongly by chlorophyll, which is why leaves look green.', isMistake: true },
      ],
      mistakes: [
        { id: 's2', wrong: 'Light-dependent reactions occur in the mitochondria.', correct: 'They occur in the thylakoid membranes inside chloroplasts. Mitochondria host respiration, not photosynthesis.', explanation: 'Mixing up the organelles is one of the most common exam errors.' },
        { id: 's4', wrong: 'Carbon dioxide is released as waste.', correct: 'CO2 is an input (reactant). Oxygen is the waste product released.', explanation: 'The gas released is oxygen, from the splitting of water.' },
        { id: 's8', wrong: 'Plants respire only at night.', correct: 'Respiration happens continuously, day and night. Photosynthesis happens only in light.', explanation: 'Both processes run in parallel; plants respire all the time.' },
        { id: 's10', wrong: 'Green light is absorbed most strongly.', correct: 'Chlorophyll reflects green light — that reflection is why leaves appear green.', explanation: 'Absorption peaks in red and blue wavelengths.' },
      ],
    },
    respiration: {
      subject, topic, difficulty: difficulty as DetectiveCase['difficulty'],
      intro: 'A classmate wrote this summary of cell respiration. Several statements contain errors.',
      statements: [
        { id: 's1', text: 'Aerobic respiration requires oxygen and produces about 32 ATP per glucose.', isMistake: false },
        { id: 's2', text: 'Glycolysis takes place inside the mitochondria.', isMistake: true },
        { id: 's3', text: 'Anaerobic respiration produces more ATP than aerobic respiration.', isMistake: true },
        { id: 's4', text: 'In yeast, anaerobic respiration produces ethanol and carbon dioxide.', isMistake: false },
        { id: 's5', text: 'The Krebs cycle happens in the mitochondrial matrix.', isMistake: false },
        { id: 's6', text: 'During intense exercise, muscles produce lactate when oxygen runs low.', isMistake: false },
        { id: 's7', text: 'Respiration is the same thing as breathing.', isMistake: true },
        { id: 's8', text: 'The word equation for aerobic respiration is glucose + oxygen -> carbon dioxide + water.', isMistake: false },
      ],
      mistakes: [
        { id: 's2', wrong: 'Glycolysis takes place inside the mitochondria.', correct: 'Glycolysis happens in the cytoplasm; only the later stages occur inside mitochondria.', explanation: 'Glycolysis precedes mitochondrial stages.' },
        { id: 's3', wrong: 'Anaerobic respiration produces more ATP.', correct: 'Anaerobic produces only ~2 ATP versus ~32 for aerobic.', explanation: 'Without oxygen the electron transport chain cannot run.' },
        { id: 's7', wrong: 'Respiration is the same as breathing.', correct: 'Breathing (ventilation) moves air in and out; respiration is the chemical release of energy inside cells.', explanation: 'A classic terminology confusion worth locking in now.' },
      ],
    },
    enzymes: {
      subject, topic, difficulty: difficulty as DetectiveCase['difficulty'],
      intro: 'This passage about enzymes was found in an old revision guide — but the guide contains mistakes.',
      statements: [
        { id: 's1', text: 'Enzymes are biological catalysts that speed up reactions.', isMistake: false },
        { id: 's2', text: 'Each enzyme can catalyse many different types of reaction.', isMistake: true },
        { id: 's3', text: 'The active site has a shape complementary to its substrate.', isMistake: false },
        { id: 's4', text: 'Raising temperature always increases enzyme activity without limit.', isMistake: true },
        { id: 's5', text: 'Above the optimum temperature, enzymes denature and stop working.', isMistake: false },
        { id: 's6', text: 'Every enzyme has an optimum pH at which it works best.', isMistake: false },
        { id: 's7', text: 'Enzymes are used up as they catalyse reactions.', isMistake: true },
        { id: 's8', text: 'Pepsin in the stomach works best around pH 2.', isMistake: false },
      ],
      mistakes: [
        { id: 's2', wrong: 'Each enzyme catalyses many different reactions.', correct: 'Enzymes are specific: the active site fits only one substrate type (lock and key).', explanation: 'Specificity comes from the complementary shape of the active site.' },
        { id: 's4', wrong: 'Higher temperature always means more activity.', correct: 'Activity rises to an optimum, then denaturation destroys the active site shape.', explanation: 'Rate graphs peak then fall sharply.' },
        { id: 's7', wrong: 'Enzymes are used up in reactions.', correct: 'Enzymes are catalysts: they are unchanged and reusable.', explanation: 'That is the definition of a catalyst.' },
      ],
    },
  };

  const matchKey = Object.keys(templates).find(k => t.includes(k)) ?? 'photosynthesis';
  const base = templates[matchKey];
  const shown = Math.min(count, base.statements.filter(s => s.isMistake).length);
  const picked = base.statements.filter(s => s.isMistake).slice(0, shown);
  const clean = base.statements.filter(s => !s.isMistake);
  const statements = [...picked, ...clean]
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, Math.min(base.statements.length, 8));
  return {
    ...base,
    difficulty: difficulty as DetectiveCase['difficulty'],
    mistakes: statements.filter(s => s.isMistake).map(s => base.mistakes.find(m => m.id === s.id)!),
  };
}

export function scoreInvestigation(caseData: DetectiveCase, selected: string[]) {
  const truePositives = caseData.mistakes.filter(m => selected.includes(m.id));
  const missed = caseData.mistakes.filter(m => !selected.includes(m.id));
  const falsePositives = selected.filter(id => !caseData.mistakes.some(m => m.id === id));
  const precision = selected.length ? truePositives.length / selected.length : 0;
  const recall = caseData.mistakes.length ? truePositives.length / caseData.mistakes.length : 0;
  const accuracy = Math.round(((precision + recall) / 2) * 100);
  const score = truePositives.length * 100 - falsePositives.length * 25;
  return { found: truePositives, missed, falsePositives, accuracy, score: Math.max(0, score) };
}

export const detectiveReport = {
  criticalThinking: 82,
  strongTopics: ['Understanding passage structure', 'Spotting organelle mix-ups'],
  misconceptions: ['Confused chloroplast vs mitochondria roles'],
  improvements: ['Verify every gas input and output against equations'],
  recommendations: ['Review photosynthesis equations with AI Tutor', 'Try the Light Intensity experiment in the Virtual Lab', 'Practise 5 quiz questions on Gas Exchange'],
};

/* ---------------------------------- Quizzes --------------------------------- */

export interface QuizQuestion {
  id: string;
  type: string;
  prompt: string;
  options?: string[];
  answer: number | string;
  explanation: string;
  subject?: string;
}

export function generateQuiz(subject: string, chapter: string, topic: string, count: number, difficulty: string): QuizQuestion[] {
  const bank: QuizQuestion[] = [
    { id: 'q1', type: 'Multiple Choice', prompt: 'Where do the light-dependent reactions of photosynthesis take place?', options: ['Mitochondrial matrix', 'Thylakoid membranes', 'Cell nucleus', 'Cytoplasm'], answer: 1, explanation: 'Chlorophyll is embedded in the thylakoid membranes inside chloroplasts.' },
    { id: 'q2', type: 'True or False', prompt: 'Oxygen released during photosynthesis comes from carbon dioxide.', answer: 'False', explanation: 'It comes from the splitting of water molecules (photolysis).' },
    { id: 'q3', type: 'Short Answer', prompt: 'State the word equation for aerobic respiration.', answer: 'glucose + oxygen -> carbon dioxide + water', explanation: 'Glucose plus oxygen produces carbon dioxide and water, releasing energy as ATP.' },
    { id: 'q4', type: 'Application', prompt: 'A plant is placed in a sealed, dark container with a CO2 sensor. After 2 hours the CO2 level rises. Explain why.', answer: 'Only respiration occurs in darkness, releasing CO2; photosynthesis has stopped because there is no light.', explanation: 'In the dark the plant still respires, releasing CO2, while photosynthesis cannot run.' },
    { id: 'q5', type: 'Multiple Choice', prompt: 'Which factor is NOT a direct limiting factor of photosynthesis?', options: ['Light intensity', 'CO2 concentration', 'Temperature', 'Leaf colour'], answer: 3, explanation: 'Leaf colour affects absorption somewhat, but the classical limiting factors are light, CO2 and temperature.' },
    { id: 'q6', type: 'Exam-Style', prompt: 'Compare aerobic and anaerobic respiration. Include site, ATP yield and products. (6 marks)', answer: 'Aerobic: cytoplasm + mitochondria, ~32 ATP, CO2 + water. Anaerobic: cytoplasm only, ~2 ATP, lactate (muscle) or ethanol + CO2 (yeast).', explanation: 'Full marks require all three comparison points in context.' },
    { id: 'q7', type: 'True or False', prompt: 'Enzymes are consumed by the reactions they catalyse.', answer: 'False', explanation: 'Enzymes are catalysts and remain unchanged, so they can be reused.' },
    { id: 'q8', type: 'Multiple Choice', prompt: 'Which bond forms when sodium reacts with chlorine?', options: ['Covalent', 'Ionic', 'Metallic', 'Hydrogen'], answer: 1, explanation: 'Sodium donates an electron to chlorine, forming Na+ and Cl- ions held by ionic bonding.' },
    { id: 'q9', type: 'Short Answer', prompt: 'Newtons second law links force, mass and acceleration. State the equation.', answer: 'F = ma', explanation: 'Force equals mass times acceleration.' },
    { id: 'q10', type: 'Extended Response', prompt: 'Explain how enzymes denature at high temperatures. (4 marks)', answer: 'Heat vibrations break the hydrogen bonds holding the tertiary structure; the active site loses its complementary shape; the substrate no longer fits; the enzyme can no longer catalyse.', explanation: 'Marks are for: bond breakage, shape change, substrate fit, loss of function.' },
  ];
  let filtered = bank;
  if (difficulty === 'Easy') filtered = bank.filter(q => ['True or False', 'Multiple Choice'].includes(q.type));
  if (difficulty === 'Hard') filtered = bank.filter(q => ['Exam-Style', 'Extended Response', 'Application'].includes(q.type) || q.type === 'Short Answer');
  return filtered.slice(0, Math.max(1, Math.min(count, filtered.length)));
}

export function normaliseAnswer(user: string, q: QuizQuestion): boolean {
  if (!user) return false;
  if (q.type === 'True or False') return user.toLowerCase() === String(q.answer).toLowerCase();
  if (typeof q.answer === 'number') return Number(user) === q.answer;
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9>=+\s-]/g, '').replace(/\s+/g, ' ').trim();
  return clean(String(user)).includes(clean(String(q.answer)).slice(0, 20));
}

/* -------------------------------- Laboratory -------------------------------- */

export interface Experiment {
  id: string;
  title: string;
  subject: string;
  topic: string;
  minutes: number;
  difficulty: string;
  description: string;
  variables: { name: string; min: number; max: number; step: number; unit: string; initial: number }[];
  recommended?: boolean;
}

export const experiments: Experiment[] = [
  {
    id: 'exp-light', title: 'Light Intensity & Photosynthesis', subject: 'Biology', topic: 'Photosynthesis',
    minutes: 15, difficulty: 'Medium', recommended: true,
    description: 'Investigate how light intensity changes the rate of oxygen production in pondweed.',
    variables: [
      { name: 'Light intensity', min: 0, max: 100, step: 5, unit: '%', initial: 60 },
      { name: 'CO2 concentration', min: 0, max: 100, step: 5, unit: '%', initial: 80 },
      { name: 'Temperature', min: 5, max: 45, step: 5, unit: '°C', initial: 25 },
    ],
  },
  {
    id: 'exp-rate', title: 'Reaction Rate: Concentration', subject: 'Chemistry', topic: 'Reaction Rates',
    minutes: 12, difficulty: 'Easy', recommended: true,
    description: 'Marble chips in hydrochloric acid: measure gas volume as concentration changes.',
    variables: [
      { name: 'Acid concentration', min: 10, max: 100, step: 10, unit: '%', initial: 40 },
      { name: 'Temperature', min: 15, max: 60, step: 5, unit: '°C', initial: 25 },
      { name: 'Surface area', min: 1, max: 5, step: 1, unit: 'x', initial: 2 },
    ],
  },
  {
    id: 'exp-motion', title: 'Force, Mass & Acceleration', subject: 'Physics', topic: 'Forces & Motion',
    minutes: 10, difficulty: 'Easy', recommended: true,
    description: 'Push a trolley with different forces and masses; measure acceleration on a track.',
    variables: [
      { name: 'Force', min: 1, max: 20, step: 1, unit: 'N', initial: 8 },
      { name: 'Mass', min: 1, max: 10, step: 0.5, unit: 'kg', initial: 2 },
      { name: 'Friction', min: 0, max: 10, step: 1, unit: 'N', initial: 1 },
    ],
  },
  {
    id: 'exp-enzyme', title: 'Enzyme Activity vs Temperature', subject: 'Biology', topic: 'Enzymes & Reactions',
    minutes: 14, difficulty: 'Medium', recommended: true,
    description: 'Watch amylase break down starch and find the optimum temperature.',
    variables: [
      { name: 'Temperature', min: 5, max: 80, step: 5, unit: '°C', initial: 37 },
      { name: 'pH', min: 1, max: 14, step: 1, unit: 'pH', initial: 7 },
    ],
  },
];

export function simulate(expId: string, vars: Record<string, number>): { value: number; unit: string; label: string; reading: string } {
  switch (expId) {
    case 'exp-rate': {
      const rate = (vars['Acid concentration'] / 100) * Math.pow(1.12, vars['Temperature'] - 25) * vars['Surface area'];
      return { value: rate * 40, unit: 'cm³/min', label: 'Gas produced', reading: `At ${vars['Acid concentration']}% acid and ${vars['Temperature']}°C, particles collide ${rate > 20 ? 'much' : ''} more frequently — the rate of gas production rises.` };
    }
    case 'exp-motion': {
      const a = (vars['Force'] - vars['Friction']) / vars['Mass'];
      return { value: a, unit: 'm/s²', label: 'Acceleration', reading: `Net force = ${vars['Force']} - ${vars['Friction']} = ${vars['Force'] - vars['Friction']} N. Dividing by mass ${vars['Mass']} kg gives a = ${(a).toFixed(2)} m/s² (F = ma).` };
    }
    case 'exp-enzyme': {
      const t = vars['Temperature'];
      const peak = 37;
      const activity = Math.max(0, 100 - Math.abs(t - peak) * 2.6 - Math.abs(vars['pH'] - 7) * 8);
      return { value: activity, unit: '%', label: 'Enzyme activity', reading: t > 55 ? 'The enzyme has denatured: its active site has lost its shape, so activity collapses to near zero.' : `Close to body temperature the active site works best; deviation of ${Math.abs(t - peak)}°C reduces activity to ${activity.toFixed(0)}%.` };
    }
    default: {
      const light = vars['Light intensity'] ?? 60;
      const co2 = vars['CO2 concentration'] ?? 80;
      const temp = vars['Temperature'] ?? 25;
      const limit = Math.min(light, co2, temp > 35 ? Math.max(10, 100 - (temp - 35) * 12) : temp < 10 ? 20 : 100);
      return { value: (limit / 100) * 96, unit: ' bubbles/min', label: 'Oxygen production', reading: limit === light ? 'Light intensity is the limiting factor right now.' : limit === co2 ? 'CO2 is the limiting factor — more light would not help yet.' : temp > 35 ? 'High temperature is denaturing enzymes; rate is falling.' : 'Temperature is limiting the reaction rate.' };
    }
  }
}

export const labStages = ['Introduction', 'Prediction', 'Hypothesis', 'Experiment', 'Observation', 'Analysis', 'Conclusion'] as const;

export const whatIfExplanation = 'When light intensity increases and nothing else limits the reaction, more light energy is absorbed by chlorophyll, so more oxygen bubbles appear per minute. Notice how the graph flattens: once light stops being the limiting factor, CO2 or temperature takes over. This is exactly how exam graphs of limiting factors are built.';

/* -------------------------------- Flashcards -------------------------------- */

export interface Flashcard { q: string; a: string; }
export const flashcardSets: { id: string; title: string; subject: string; cards: Flashcard[] }[] = [
  {
    id: 'fc-photo', title: 'Photosynthesis Essentials', subject: 'Biology',
    cards: [
      { q: 'Word equation for photosynthesis?', a: 'Carbon dioxide + water -> glucose + oxygen (light energy, chlorophyll).' },
      { q: 'Where do light-dependent reactions occur?', a: 'Thylakoid membranes of the chloroplast.' },
      { q: 'What does chlorophyll do?', a: 'Absorbs light energy and converts it into chemical energy (ATP and NADPH).' },
      { q: 'Three limiting factors?', a: 'Light intensity, CO2 concentration, temperature.' },
      { q: 'Where does the Calvin cycle occur?', a: 'In the stroma of the chloroplast.' },
    ],
  },
  {
    id: 'fc-resp', title: 'Respiration Recap', subject: 'Biology',
    cards: [
      { q: 'ATP yield: aerobic vs anaerobic?', a: 'Aerobic ~32 ATP; anaerobic only ~2 ATP per glucose.' },
      { q: 'Where does glycolysis happen?', a: 'In the cytoplasm — before any oxygen is needed.' },
      { q: 'Product of anaerobic respiration in muscles?', a: 'Lactic acid (lactate), causing fatigue.' },
      { q: 'Is respiration the same as breathing?', a: 'No — breathing ventilates the lungs; respiration releases energy inside cells.' },
    ],
  },
];

/* ---------------------------------- Library --------------------------------- */

export const textbooksSeed = [
  { id: 'tb1', title: 'IGCSE Biology — Coursebook', subject: 'Biology', grade: 'Grade 9', curriculum: 'British Curriculum / IGCSE', chapters: 21, status: 'Ready', uploaded: true },
  { id: 'tb2', title: 'Physics for You — Extended', subject: 'Physics', grade: 'Grade 9', curriculum: 'British Curriculum / IGCSE', chapters: 18, status: 'Ready', uploaded: true },
  { id: 'tb3', title: 'Chemistry Matters', subject: 'Chemistry', grade: 'Grade 9', curriculum: 'British Curriculum / IGCSE', chapters: 16, status: 'Processing', uploaded: true },
];

export const revisionToday = [
  { topic: 'Enzymes & Reactions', subject: 'Biology', reason: 'Last revised 9 days ago — memory strength fading', urgency: 'high' },
  { topic: 'Waves & Sound', subject: 'Physics', reason: 'Quiz score 52% on wave calculations', urgency: 'high' },
  { topic: 'Cell Respiration', subject: 'Biology', reason: 'New misconception detected in Teach-Back', urgency: 'medium' },
  { topic: 'Algebraic Fractions', subject: 'Mathematics', reason: 'Scheduled for today by your revision plan', urgency: 'low' },
];

export const subjectMastery = [
  { subject: 'Biology', mastery: 68 },
  { subject: 'Physics', mastery: 61 },
  { subject: 'Chemistry', mastery: 55 },
  { subject: 'Mathematics', mastery: 49 },
];

export const quizHistory = [
  { name: 'Newtons Laws', score: 86, date: 'Nov 26' },
  { name: 'Chemical Bonding', score: 92, date: 'Nov 22' },
  { name: 'Cell Division', score: 75, date: 'Nov 18' },
  { name: 'Wave Calculations', score: 52, date: 'Nov 14' },
  { name: 'Algebraic Fractions', score: 61, date: 'Nov 9' },
  { name: 'Enzyme Action', score: 70, date: 'Nov 3' },
];

export const strengths = [
  { area: 'Chemical Bonding', score: 92 },
  { area: 'Newtons Laws', score: 86 },
  { area: 'Photosynthesis', score: 92 },
];
export const weaknesses = [
  { area: 'Wave Calculations', score: 52 },
  { area: 'Trigonometry', score: 38 },
  { area: 'Enzyme Graphs', score: 44 },
];

export const curriculumOptions = [
  'Saudi National Curriculum',
  'British Curriculum / IGCSE',
  'American Curriculum',
  'International Baccalaureate',
  'Other',
];

export const subjectOptions = [
  'Mathematics',
  'English',
  'Arabic',
  'Biology',
  'Chemistry',
  'Physics',
  'History',
  'Geography',
  'Computer Science',
  'Economics',
  'Business Studies',
  'French',
  'Spanish',
  'German',
  'Literature',
  'Social Studies',
  'Art',
];

export const gradeOptions = ['Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];

export const countryOptions = ['Saudi Arabia', 'United Arab Emirates', 'Egypt', 'Qatar', 'Kuwait', 'Jordan', 'United Kingdom', 'United States', 'Other'];
