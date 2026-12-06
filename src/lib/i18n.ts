export interface LanguageOption {
  code: string;
  name: string;
  nativeLabel: string;
  rtl?: boolean;
}

export const languageOptions: LanguageOption[] = [
  { code: 'en', name: 'English', nativeLabel: 'English' },
  { code: 'ar', name: 'Arabic', nativeLabel: 'العربية (Arabic)', rtl: true },
  { code: 'fr', name: 'French', nativeLabel: 'Français (French)' },
  { code: 'es', name: 'Spanish', nativeLabel: 'Español (Spanish)' },
  { code: 'de', name: 'German', nativeLabel: 'Deutsch (German)' },
];

export function isRtlLanguage(lang?: string | null): boolean {
  const clean = (lang ?? '').trim().toLowerCase();
  return (
    clean === 'ar' ||
    clean.startsWith('ar-') ||
    clean === 'arabic' ||
    clean === 'العربية' ||
    clean === 'he' ||
    clean === 'hebrew' ||
    clean === 'fa' ||
    clean === 'persian' ||
    clean === 'ur' ||
    clean === 'urdu'
  );
}

export function resolveLanguageName(lang?: string | null): string {
  const clean = (lang ?? '').trim();
  if (!clean) return 'English';
  const found = languageOptions.find(
    l => l.code.toLowerCase() === clean.toLowerCase() || l.name.toLowerCase() === clean.toLowerCase(),
  );
  return found ? found.name : clean;
}

export function resolveLanguageLabel(lang?: string | null): string {
  const clean = (lang ?? '').trim();
  if (!clean) return 'English';
  const found = languageOptions.find(
    l => l.code.toLowerCase() === clean.toLowerCase() || l.name.toLowerCase() === clean.toLowerCase(),
  );
  return found ? found.nativeLabel : clean;
}

type LangCode = 'en' | 'ar' | 'fr' | 'es' | 'de';

const UI_STRINGS: Record<string, Partial<Record<LangCode, string>>> = {
  // Navigation & shell
  'nav.dashboard': { en: 'Dashboard', ar: 'لوحة التحكم', fr: 'Tableau de bord', es: 'Panel', de: 'Übersicht' },
  'nav.tutor': { en: 'AI Tutor', ar: 'المعلم الذكي', fr: 'Tuteur IA', es: 'Tutor IA', de: 'KI-Tutor' },
  'nav.map': { en: 'Learning Map', ar: 'خريطة التعلم', fr: 'Carte d’apprentissage', es: 'Mapa de aprendizaje', de: 'Lernkarte' },
  'nav.lab': { en: 'Virtual Laboratory', ar: 'المختبر الافتراضي', fr: 'Laboratoire virtuel', es: 'Laboratorio virtual', de: 'Virtuelles Labor' },
  'nav.detective': { en: 'Be the Detective', ar: 'كن المحقق', fr: 'Menez l’enquête', es: 'Sé el detective', de: 'Sei der Detektiv' },
  'nav.practice': { en: 'Practice & Assess', ar: 'التمرين والتقييم', fr: 'Pratique & Évaluation', es: 'Práctica y evaluación', de: 'Übung & Test' },
  'nav.progress': { en: 'My Progress', ar: 'تقدمي', fr: 'Mes progrès', es: 'Mi progreso', de: 'Mein Fortschritt' },
  'nav.textbooks': { en: 'My Textbooks', ar: 'كتبي الدراسية', fr: 'Mes manuels', es: 'Mis libros', de: 'Meine Lehrbücher' },
  'nav.tools': { en: 'Learning Tools', ar: 'أدوات التعلم', fr: 'Outils d’apprentissage', es: 'Herramientas', de: 'Lernwerkzeuge' },
  'nav.settings': { en: 'Settings', ar: 'الإعدادات', fr: 'Paramètres', es: 'Ajustes', de: 'Einstellungen' },
  'nav.tagline': { en: 'Learn step by step', ar: 'تعلّم خطوة بخطوة', fr: 'Apprenez étape par étape', es: 'Aprende paso a paso', de: 'Schritt für Schritt lernen' },
  'mode.focus': { en: 'Focus', ar: 'التركيز', fr: 'Focus', es: 'Enfoque', de: 'Fokus' },
  'mode.playful': { en: 'Playful', ar: 'تفاعلي', fr: 'Ludique', es: 'Dinámico', de: 'Spielerisch' },

  // Page subtitles & common labels
  'tutor.subtitle': {
    en: 'Deep explanations across every academic subject with live research grounding.',
    ar: 'شروحات علمية وأكاديمية معمّقة في جميع المواد الدراسية مع بحث موثق.',
    fr: 'Explications approfondies dans toutes les matières scolaires avec recherche vérifiée.',
    es: 'Explicaciones profundas en todas las asignaturas con respaldo de investigación.',
    de: 'Fundierte Erklärungen in allen Schulfächern mit verifizierter Recherche.',
  },
  'practice.subtitle': {
    en: 'Enter any topic across any subject — generate questions and get instant feedback.',
    ar: 'أدخل أي موضوع في أي مادة دراسية — أنشئ أسئلة مخصصة واحصل على تصحيح فوري.',
    fr: 'Saisissez n’importe quel sujet et matière — générez des questions adaptées avec correction immédiate.',
    es: 'Introduce cualquier tema de cualquier asignatura — genera preguntas con corrección instantánea.',
    de: 'Gib jedes beliebige Thema in jedem Fach ein — erstelle passende Aufgaben mit sofortigem Feedback.',
  },
  'detective.subtitle': {
    en: 'Spot deliberately planted mistakes in any academic subject and prove the truth.',
    ar: 'اكتشف الأخطاء المزروعة في أي مادة دراسية وفسّر الصواب بدقة.',
    fr: 'Repérez les erreurs glissées dans n’importe quelle matière et justifiez la bonne réponse.',
    es: 'Detecta errores intencionados en cualquier asignatura y explica la respuesta correcta.',
    de: 'Finde absichtlich eingebaute Fehler in jedem Schulfach und begründe die richtige Lösung.',
  },
  'tools.subtitle': {
    en: 'Smart summaries, flashcards, infographics, Teach-Back, revision scheduler and learning paths.',
    ar: 'ملخصات ذكية، بطاقات استذكار، مخططات بصرية، تحدي اشرح لي، وجدول المراجعة الذكي.',
    fr: 'Résumés intelligents, cartes mémoire, infographies, défi Teach-Back et révision.',
    es: 'Resúmenes inteligentes, tarjetas, infografías, reto Teach-Back y plan de repaso.',
    de: 'Smarte Zusammenfassungen, Lernkarten, Infografiken, Teach-Back und Lernpläne.',
  },
  'settings.subtitle': {
    en: 'Personal information, academic subjects, language, appearance, and notifications.',
    ar: 'المعلومات الشخصية، المواد الدراسية، اللغة المفضلة، المظهر والإشعارات.',
    fr: 'Informations personnelles, matières, langue préférée, apparence et notifications.',
    es: 'Información personal, asignaturas, idioma preferido, apariencia y notificaciones.',
    de: 'Persönliche Daten, Fächer, bevorzugte Sprache, Darstellung und Benachrichtigungen.',
  },
  'common.subject': { en: 'Subject', ar: 'المادة الدراسية', fr: 'Matière', es: 'Asignatura', de: 'Fach' },
  'common.topic': { en: 'Topic', ar: 'الموضوع', fr: 'Sujet', es: 'Tema', de: 'Thema' },
  'common.language': { en: 'Language', ar: 'اللغة', fr: 'Langue', es: 'Idioma', de: 'Sprache' },
  'common.difficulty': { en: 'Difficulty', ar: 'مستوى الصعوبة', fr: 'Difficulté', es: 'Dificultad', de: 'Schwierigkeit' },
  'common.autoDetect': { en: 'Auto-detect subject', ar: 'تحديد المادة تلقائياً', fr: 'Détection automatique', es: 'Detectar asignatura', de: 'Fach automatisch erkennen' },
};

export function translateUi(key: string, lang?: string | null, fallback?: string): string {
  const clean = (lang ?? 'en').trim().toLowerCase().slice(0, 2) as LangCode;
  const entry = UI_STRINGS[key];
  if (!entry) return fallback ?? key;
  return entry[clean] ?? entry.en ?? fallback ?? key;
}

export function buildAvailableSubjects(profileSubjects?: string[] | null, baseSubjects: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of [...(profileSubjects ?? []), ...baseSubjects]) {
    const clean = s.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}
