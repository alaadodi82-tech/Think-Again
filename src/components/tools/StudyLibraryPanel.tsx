import { useState } from 'react';
import {
  FolderOpen, FileText, Layers, Images, Mic, Route, Trash2, ExternalLink, Sparkles,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { AnySavedArtifact, StudyArtifactKind } from '@/lib/study-store';

interface StudyLibraryPanelProps {
  artifacts: AnySavedArtifact[];
  onReopen: (artifact: AnySavedArtifact) => void;
  onDelete: (id: string) => Promise<void>;
}

const FILTERS: { id: 'all' | StudyArtifactKind; label: string }[] = [
  { id: 'all', label: 'All Saved' },
  { id: 'summary', label: 'Summaries' },
  { id: 'flashcards', label: 'Flashcards' },
  { id: 'infographic', label: 'Infographics' },
  { id: 'teachback', label: 'Teach-Back' },
  { id: 'learning-path', label: 'Learning Paths' },
];

export function StudyLibraryPanel({ artifacts, onReopen, onDelete }: StudyLibraryPanelProps) {
  const { openTool, openPracticeFromMaterial } = useApp();
  const [filter, setFilter] = useState<'all' | StudyArtifactKind>('all');
  const [query, setQuery] = useState('');

  const filtered = artifacts.filter(a => {
    if (filter !== 'all' && a.kind !== filter) return false;
    if (query.trim()) {
      const hay = `${a.topic} ${a.subject} ${'title' in a ? a.title : ''}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  const kindIcon = (kind: AnySavedArtifact['kind']) => {
    switch (kind) {
      case 'summary': return <FileText size={16} className="text-primary-300" />;
      case 'flashcards': return <Layers size={16} className="text-success-300" />;
      case 'infographic': return <Images size={16} className="text-warning-300" />;
      case 'teachback': return <Mic size={16} className="text-error-300" />;
      case 'learning-path': return <Route size={16} className="text-primary-300" />;
    }
  };

  return (
    <div className="space-y-5">
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2">
              <FolderOpen size={19} className="text-primary-300" /> Saved Study Library
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Reopen saved summaries, flashcard sets, infographics, Teach-Back progress, and learning paths or convert them into other formats.
            </p>
          </div>
          <input
            className="input !w-56 !py-1.5 text-xs"
            placeholder="Search saved materials…"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(f => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`chip ${filter === f.id ? 'bg-primary-500 text-white' : 'surface-sub text-ink-muted hover:text-ink-text'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-8 text-center space-y-2">
          <Sparkles size={24} className="mx-auto text-primary-300" />
          <p className="font-bold text-sm">No saved study materials yet</p>
          <p className="text-xs text-ink-muted">
            Generate a Smart Summary, Flashcard deck, Infographic, Teach-Back evaluation, or Learning Path and it will automatically save here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map(item => {
            const title = 'title' in item ? item.title : item.topic;
            const subtitle =
              item.kind === 'flashcards'
                ? `${item.cards.length} flashcards · ${item.difficulty}`
                : item.kind === 'teachback'
                  ? `${item.attempts.length} attempt(s) · Latest ${item.attempts[item.attempts.length - 1]?.scores.accuracy ?? 0}%`
                  : item.kind === 'learning-path'
                    ? `${item.stages.filter(s => s.completed).length}/${item.stages.length} stages complete`
                    : item.kind === 'infographic'
                      ? `${item.layout} diagram · ${item.nodes.length} nodes`
                      : `${item.length} summary`;

            return (
              <div key={item.id} className="card card-hover p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-primary-500/15 grid place-items-center shrink-0">
                        {kindIcon(item.kind)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm truncate">{title}</h3>
                        <p className="text-[11px] text-ink-muted">
                          {item.subject} · {subtitle} · {new Date(item.created_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete saved item"
                      className="btn-ghost !p-1.5 text-ink-muted hover:text-error-300 shrink-0"
                      onClick={() => onDelete(item.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t hairline">
                  <button
                    type="button"
                    className="btn-primary text-xs !px-3 !py-1.5"
                    onClick={() => onReopen(item)}
                  >
                    <ExternalLink size={13} /> Open
                  </button>

                  {item.kind === 'summary' && (
                    <>
                      <button
                        type="button"
                        className="btn-secondary text-xs !px-2.5 !py-1.5"
                        onClick={() => openTool({
                          targetTab: 'Flashcards',
                          topic: item.topic,
                          subject: item.subject,
                          sourceText: item.fullMarkdown,
                          sourceTitle: item.title,
                          language: item.language,
                          autoGenerate: true,
                        })}
                      >
                        To Flashcards
                      </button>
                      <button
                        type="button"
                        className="btn-ghost text-xs !px-2.5 !py-1.5"
                        onClick={() => openPracticeFromMaterial({
                          topic: item.topic,
                          subject: item.subject,
                          sourceText: item.fullMarkdown,
                          language: item.language,
                        })}
                      >
                        To Quiz
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
