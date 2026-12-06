import { useEffect, useRef, useState } from 'react';
import {
  FileText, Layers, Images, Mic, CalendarClock, Route, FolderOpen,
} from 'lucide-react';
import { useApp, type StudyToolTab } from '@/context/AppContext';
import { PageHeader } from '@/components/ui';
import {
  deleteStudyArtifact,
  loadStudyArtifacts,
  type AnySavedArtifact,
  type SavedFlashcardArtifact,
  type SavedInfographicArtifact,
  type SavedLearningPathArtifact,
  type SavedSummaryArtifact,
  type SavedTeachBackArtifact,
} from '@/lib/study-store';
import { SourceMaterialBar } from '@/components/tools/SourceMaterialBar';
import { SmartSummaryTool } from '@/components/tools/SmartSummaryTool';
import { FlashcardsTool } from '@/components/tools/FlashcardsTool';
import { InfographicsTool } from '@/components/tools/InfographicsTool';
import { TeachBackTool } from '@/components/tools/TeachBackTool';
import { RevisionSchedulerTool } from '@/components/tools/RevisionSchedulerTool';
import { LearningPathTool } from '@/components/tools/LearningPathTool';
import { StudyLibraryPanel } from '@/components/tools/StudyLibraryPanel';

const TAB_ITEMS: { id: StudyToolTab; label: string; icon: JSX.Element }[] = [
  { id: 'Smart Summary', label: 'Smart Summary', icon: <FileText size={15} /> },
  { id: 'Flashcards', label: 'Flashcards', icon: <Layers size={15} /> },
  { id: 'Infographics', label: 'Infographics', icon: <Images size={15} /> },
  { id: 'Teach-Back', label: 'Teach-Back', icon: <Mic size={15} /> },
  { id: 'Revision Scheduler', label: 'Revision Scheduler', icon: <CalendarClock size={15} /> },
  { id: 'Learning Path', label: 'Learning Path', icon: <Route size={15} /> },
  { id: 'Saved Library', label: 'Saved Library', icon: <FolderOpen size={15} /> },
];

export function Tools() {
  const { profile, studyIntent, clearStudyIntent, tr, toast } = useApp();

  const [activeTab, setActiveTab] = useState<StudyToolTab>('Smart Summary');
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('auto');
  const [language, setLanguage] = useState(profile?.language ?? 'en');
  const [sourceText, setSourceText] = useState('');
  const [sourceTitle, setSourceTitle] = useState('');

  const [artifacts, setArtifacts] = useState<AnySavedArtifact[]>([]);
  const [selectedSummary, setSelectedSummary] = useState<SavedSummaryArtifact | null>(null);
  const [selectedFlashcards, setSelectedFlashcards] = useState<SavedFlashcardArtifact | null>(null);
  const [selectedInfographic, setSelectedInfographic] = useState<SavedInfographicArtifact | null>(null);
  const [selectedTeachBack, setSelectedTeachBack] = useState<SavedTeachBackArtifact | null>(null);
  const [selectedPath, setSelectedPath] = useState<SavedLearningPathArtifact | null>(null);

  const [autoSignals, setAutoSignals] = useState({ summary: 0, flashcards: 0, infographic: 0 });
  const pendingIntentRef = useRef<typeof studyIntent>(null);

  useEffect(() => {
    if (profile?.language && !pendingIntentRef.current) {
      setLanguage(profile.language);
    }
  }, [profile?.language]);

  useEffect(() => {
    loadStudyArtifacts()
      .then(list => setArtifacts(list))
      .catch(() => undefined);
  }, []);

  // Consume cross-tool launch intents cleanly
  useEffect(() => {
    if (!studyIntent || studyIntent.practiceQuizParams) return;
    pendingIntentRef.current = studyIntent;
    if (studyIntent.targetTab) setActiveTab(studyIntent.targetTab);
    if (studyIntent.topic !== undefined) setTopic(studyIntent.topic);
    if (studyIntent.subject !== undefined) setSubject(studyIntent.subject || 'auto');
    if (studyIntent.language !== undefined) setLanguage(studyIntent.language);
    if (studyIntent.sourceText !== undefined) setSourceText(studyIntent.sourceText);
    if (studyIntent.sourceTitle !== undefined) setSourceTitle(studyIntent.sourceTitle);

    if (studyIntent.autoGenerate) {
      if (studyIntent.targetTab === 'Smart Summary') {
        setAutoSignals(s => ({ ...s, summary: s.summary + 1 }));
      } else if (studyIntent.targetTab === 'Flashcards') {
        setAutoSignals(s => ({ ...s, flashcards: s.flashcards + 1 }));
      } else if (studyIntent.targetTab === 'Infographics') {
        setAutoSignals(s => ({ ...s, infographic: s.infographic + 1 }));
      }
    }
    clearStudyIntent();
  }, [studyIntent, clearStudyIntent]);

  const upsertArtifact = (art: AnySavedArtifact) => {
    setArtifacts(prev => [art, ...prev.filter(x => x.id !== art.id)]);
  };

  const handleDelete = async (id: string) => {
    await deleteStudyArtifact(id);
    setArtifacts(prev => prev.filter(x => x.id !== id));
    toast({ text: 'Removed from library', tone: 'info' });
  };

  const reopenArtifact = (art: AnySavedArtifact) => {
    setTopic(art.topic);
    setSubject(art.subject || 'auto');
    setLanguage(art.language || 'en');
    if (art.kind === 'summary') {
      setSelectedSummary(art);
      setActiveTab('Smart Summary');
    } else if (art.kind === 'flashcards') {
      setSelectedFlashcards(art);
      setActiveTab('Flashcards');
    } else if (art.kind === 'infographic') {
      setSelectedInfographic(art);
      setActiveTab('Infographics');
    } else if (art.kind === 'teachback') {
      setSelectedTeachBack(art);
      setActiveTab('Teach-Back');
    } else if (art.kind === 'learning-path') {
      setSelectedPath(art);
      setActiveTab('Learning Path');
    }
  };

  const savedFlashcards = artifacts.filter((a): a is SavedFlashcardArtifact => a.kind === 'flashcards');

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('nav.tools', 'Learning Tools')}
        subtitle={tr('tools.subtitle')}
        icon={<Layers size={22} />}
      />

      {/* Tool Navigation Bar */}
      <div className="flex gap-1.5 p-1.5 rounded-2xl surface-sub overflow-x-auto scrollbar-thin">
        {TAB_ITEMS.map(item => {
          const active = activeTab === item.id;
          const badge = item.id === 'Saved Library' && artifacts.length > 0 ? ` (${artifacts.length})` : '';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs md:text-sm font-semibold whitespace-nowrap transition-all ${
                active
                  ? 'bg-primary-500 text-white shadow-glow'
                  : 'text-ink-muted hover:text-ink-text hover:bg-primary-500/10'
              }`}
            >
              {item.icon}
              <span>{item.label}{badge}</span>
            </button>
          );
        })}
      </div>

      {/* Shared Topic, Subject, Language, Document / Textbook Input Bar */}
      {activeTab !== 'Saved Library' && activeTab !== 'Revision Scheduler' && (
        <SourceMaterialBar
          topic={topic}
          onTopicChange={setTopic}
          subject={subject}
          onSubjectChange={setSubject}
          language={language}
          onLanguageChange={setLanguage}
          sourceText={sourceText}
          sourceTitle={sourceTitle}
          onSourceChange={(text, title) => {
            setSourceText(text);
            setSourceTitle(title);
          }}
        />
      )}

      {/* Active Tool Workspace */}
      {activeTab === 'Smart Summary' && (
        <SmartSummaryTool
          topic={topic}
          subject={subject}
          language={language}
          sourceText={sourceText}
          sourceTitle={sourceTitle}
          initialArtifact={selectedSummary}
          autoGenerateSignal={autoSignals.summary}
          onSaved={upsertArtifact}
        />
      )}

      {activeTab === 'Flashcards' && (
        <FlashcardsTool
          topic={topic}
          subject={subject}
          language={language}
          sourceText={sourceText}
          sourceTitle={sourceTitle}
          savedSets={savedFlashcards}
          initialArtifact={selectedFlashcards}
          autoGenerateSignal={autoSignals.flashcards}
          onSaved={upsertArtifact}
        />
      )}

      {activeTab === 'Infographics' && (
        <InfographicsTool
          topic={topic}
          subject={subject}
          language={language}
          sourceText={sourceText}
          sourceTitle={sourceTitle}
          initialArtifact={selectedInfographic}
          autoGenerateSignal={autoSignals.infographic}
          onSaved={upsertArtifact}
        />
      )}

      {activeTab === 'Teach-Back' && (
        <TeachBackTool
          topic={topic}
          subject={subject}
          language={language}
          sourceText={sourceText}
          sourceTitle={sourceTitle}
          savedMaterials={artifacts}
          initialArtifact={selectedTeachBack}
          onTopicPicked={(t, s, txt) => {
            setTopic(t);
            setSubject(s || 'auto');
            setSourceText(txt);
            setSourceTitle(t);
          }}
          onSaved={upsertArtifact}
        />
      )}

      {activeTab === 'Revision Scheduler' && (
        <RevisionSchedulerTool topic={topic} subject={subject} language={language} />
      )}

      {activeTab === 'Learning Path' && (
        <LearningPathTool
          topic={topic}
          subject={subject}
          language={language}
          sourceText={sourceText}
          sourceTitle={sourceTitle}
          initialArtifact={selectedPath}
          onTopicChange={setTopic}
          onSaved={upsertArtifact}
        />
      )}

      {activeTab === 'Saved Library' && (
        <StudyLibraryPanel
          artifacts={artifacts}
          onReopen={reopenArtifact}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
