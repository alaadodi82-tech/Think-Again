import type { StudentProfile } from '@/lib/supabase';

export interface ConceptNode {
  id: string;
  label: string;
  kind: 'core' | 'main' | 'sub' | 'prereq';
  description: string;
  objective: string;
  prereqs: string[];
  x: number; y: number;
}

export interface GeneratedMap {
  topic: string;
  subject: string;
  level: string;
  nodes: ConceptNode[];
}

export interface ChecklistItem {
  id: string;
  concept: string;
  description: string;
  difficulty: 'Foundation' | 'Core' | 'Stretch';
  activity: string;
  status: 'todo' | 'done';
}

export interface GeneratedChecklist {
  topic: string;
  subject: string;
  level: string;
  items: ChecklistItem[];
}

/* --------------------------- Topic analysis --------------------------- */

const SUBJECT_RULES: { subject: string; keywords: RegExp }[] = [
  { subject: 'Biology', keywords: /photosynth|cell|enzyme|respirat|digest|nervous|genetic|dna|plant|animal|organism|ecosystem|blood|heart|bacteri|virus|protein|hormone|body/i },
  { subject: 'Chemistry', keywords: /atom|bond|acid|base|reaction|mole|element|compound|periodic|electron config|titrat|ion|metal|salt|ph\b|oxid|electrochem/i },
  { subject: 'Physics', keywords: /force|motion|velocity|acceler|energy|wave|sound|light|electric|circuit|current|voltage|magnet|gravity|momentum|pressure|heat|temperature|optics|newton/i },
  { subject: 'Mathematics', keywords: /fraction|algebra|equation|geometry|triangle|circle|trig|graph|function|probabilit|statistic|percent|ratio|matrix|derivative|integr|transformation|number|prime|angle/i },
  { subject: 'Geography', keywords: /climate|weather|tectonic|volcano|earthquake|population|river|coast|urban|migration|ecosystem services|erosion|map|region|country|rainfall|desert/i },
  { subject: 'History', keywords: /war|revolution|empire|civilisation|civilization|ancient|medieval|timeline|dynasty|colonial|independence|treaty|president|king|queen|battle|century|bc\b|ad\b/i },
  { subject: 'Economics', keywords: /supply|demand|market|inflation|price|gdp|economy|trade|tax|monopoly|scarcity|resource allocation|elasticity|unemployment/i },
  { subject: 'Environmental Science', keywords: /climate change|carbon|pollution|renewable|sustainab|deforest|conservation|biodiversity|greenhouse/i },
  { subject: 'Computer Science', keywords: /algorithm|program|binary|code|data structure|network|computer|ai\b|machine learning|loop|variable\b|cyber/i },
  { subject: 'English', keywords: /metaphor|simile|poem|poetry|essay|grammar|verb|noun|adjective|shakespeare|novel|character|narrat|comprehension/i },
];

export function detectSubject(topic: string, profile: StudentProfile | null): string {
  for (const r of SUBJECT_RULES) if (r.keywords.test(topic)) return r.subject;
  return (profile?.subjects ?? [])[0] ?? 'General Studies';
}

const gradeNum = (p: StudentProfile | null): number => parseInt((p?.grade ?? '').replace(/\D/g, ''), 10) || 9;

function levelFor(p: StudentProfile | null, difficulty: string): string {
  if (difficulty === 'Beginner') return 'Foundation (simplified)';
  if (difficulty === 'Advanced') return 'Stretch (advanced)';
  const g = gradeNum(p);
  return g <= 6 ? 'Foundation (simplified)' : g <= 9 ? 'Core (exam level)' : 'Stretch (advanced)';
}


export function generateConceptMap(topic: string, profile: StudentProfile | null): GeneratedMap {
  const clean = topic.trim().replace(/\?+$/, '');
  const subject = detectSubject(clean, profile);
  const core = clean.replace(/^\w/, c => c.toUpperCase());
  const n = (id: string, label: string, kind: ConceptNode['kind'], description: string, objective: string, prereqs: string[], x: number, y: number): ConceptNode =>
    ({ id, label, kind, description, objective, prereqs, x, y });

  const nodes: ConceptNode[] = [
    n('core', core, 'core', `The central idea: everything on this map connects back to ${core}.`, `Explain ${core} in one clear sentence.`, [], 50, 46),
    n('p1', 'Prior knowledge', 'prereq', `What you should already be comfortable with before going deep on ${core}.`, 'Refresh the one earlier topic ${core} builds on.'.replace('${core}', core), [], 18, 20),
    n('m1', `Definition & key terms`, 'main', `The precise vocabulary of ${core}: the words an examiner expects to see.`, 'Use the key terms of ${core} correctly in a sentence.'.replace('${core}', core), ['core'], 30, 70),
    n('m2', `How it works`, 'main', `The process or mechanism behind ${core}.`, 'Describe how ${core} works step by step.'.replace('${core}', core), ['core'], 50, 80),
    n('m3', `Why it matters`, 'main', `Where ${core} shows up in the real world and in exams.`, 'Give one real-world and one exam use of ${core}.'.replace('${core}', core), ['core'], 70, 70),
    n('s1', 'Worked example', 'sub', `A full example applying ${core} from start to finish.`, 'Reproduce a worked example of ${core} unaided.'.replace('${core}', core), ['m1', 'm2'], 30, 90),
    n('s2', 'Common mistakes', 'sub', `The errors students typically make with ${core} — and how to dodge them.`, 'Identify and correct two classic errors about ${core}.'.replace('${core}', core), ['m2'], 50, 93),
    n('s3', 'Stretch: links beyond', 'sub', `Where ${core} connects to other topics and subjects.`, 'Connect ${core} to one idea from another subject.'.replace('${core}', core), ['m3'], 70, 90),
  ];

  return { topic: core, subject, level: levelFor(profile, 'Auto'), nodes };
}

export function generateChecklist(topic: string, profile: StudentProfile | null): GeneratedChecklist {
  const clean = topic.trim().replace(/\?+$/, '');
  const subject = detectSubject(clean, profile);
  const core = clean.replace(/^\w/, c => c.toUpperCase());
  const item = (i: number, concept: string, description: string, difficulty: ChecklistItem['difficulty'], activity: string): ChecklistItem =>
    ({ id: `c${i}`, concept, description, difficulty, activity, status: 'todo' });

  const items: ChecklistItem[] = [
    item(1, `Define ${core}`, `Say exactly what ${core} means, using the correct key terms for ${profile?.curriculum ?? 'your curriculum'}.`, 'Foundation', 'Learn with AI Tutor'),
    item(2, `Prior knowledge check`, `Identify the earlier topic ${core} builds on, and confirm you remember it.`, 'Foundation', 'Quick quiz'),
    item(3, `Break it into parts`, `Name the main components or stages of ${core}.`, 'Core', 'Concept map view'),
    item(4, `Explain how it works`, `Describe the process of ${core} in order, without gaps.`, 'Core', 'Learn with AI Tutor'),
    item(5, `Key vocabulary`, `Use the essential terms of ${core} correctly, spelled and defined.`, 'Core', 'Flashcards'),
    item(6, `Worked example`, `Follow one full example of ${core} from question to answer.`, 'Core', 'Step-by-step with AI Tutor'),
    item(7, `Apply to a new situation`, `Solve a fresh problem that uses ${core} in an unfamiliar context.`, 'Core', 'Practice questions'),
    item(8, `Explain it your own way (Teach-Back)`, `Teach ${core} back in your own words and get feedback on accuracy.`, 'Stretch', 'Teach-Back Challenge'),
    item(9, `Explore it hands-on`, `Investigate ${core} in the Virtual Laboratory to see it respond to change.`, 'Stretch', 'Virtual experiment'),
    item(10, `Spot the traps`, `List two classic mistakes with ${core} and how you will avoid them.`, 'Stretch', 'Be the Detective'),
  ];

  return { topic: core, subject, level: levelFor(profile, 'Auto'), items };
}
