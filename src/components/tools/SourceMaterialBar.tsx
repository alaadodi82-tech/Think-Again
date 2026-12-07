import { useRef, useState } from 'react';
import { BookOpen, ClipboardPaste, FileUp, Loader2, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { subjectOptions } from '@/lib/content';
import { buildAvailableSubjects, languageOptions } from '@/lib/i18n';
import { extractStudyDocument, trimMaterialForPrompt } from '@/lib/doc-extract';
import { MAX_SIZE_MB, loadTextbooks, type TextbookRecord } from '@/lib/textbooks';
import { loadChunks } from '@/lib/supabase';

export interface SourceMaterialBarProps {
  topic: string;
  onTopicChange: (v: string) => void;
  subject: string;
  onSubjectChange: (v: string) => void;
  language: string;
  onLanguageChange: (v: string) => void;
  sourceText: string;
  sourceTitle: string;
  onSourceChange: (text: string, title: string) => void;
  topicPlaceholder?: string;
  allowDocument?: boolean;
  topicOptionalWhenSourcePresent?: boolean;
}

export function SourceMaterialBar({
  topic,
  onTopicChange,
  subject,
  onSubjectChange,
  language,
  onLanguageChange,
  sourceText,
  sourceTitle,
  onSourceChange,
  topicPlaceholder = 'e.g. Cellular Respiration, Quadratic Equations, World War I, أنواع الخبر…',
  allowDocument = true,
  topicOptionalWhenSourcePresent = true,
}: SourceMaterialBarProps) {
  const { profile, toast, tr } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);

  const [showPaste, setShowPaste] = useState(false);
  const [showCustomSubject, setShowCustomSubject] = useState(false);
  const [customSubject, setCustomSubject] = useState('');
  const [showCustomLang, setShowCustomLang] = useState(false);
  const [customLang, setCustomLang] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const [booksOpen, setBooksOpen] = useState(false);
  const [booksLoading, setBooksLoading] = useState(false);
  const [books, setBooks] = useState<TextbookRecord[]>([]);

  const allSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);
  const subjectInList = subject === 'auto' || allSubjects.some(s => s.toLowerCase() === subject.toLowerCase());
  const langInList = languageOptions.some(l => l.code.toLowerCase() === language.toLowerCase());

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadStatus(`Preparing "${file.name}"…`);
    try {
      const extracted = await extractStudyDocument(file, (_pct, detail) => {
        setUploadStatus(detail);
      });
      onSourceChange(extracted.text, extracted.sourceName);
      if (!topic.trim()) onTopicChange(extracted.title);
      toast({
        text: `Loaded "${extracted.sourceName}" (${extracted.pageCount ? `${extracted.pageCount} pages · ` : ''}${extracted.charCount.toLocaleString()} chars)`,
        tone: 'success',
      });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Could not read document.', tone: 'error' });
    } finally {
      setUploading(false);
      setUploadStatus(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const openTextbooksPicker = async () => {
    setBooksOpen(v => !v);
    if (books.length > 0) return;
    setBooksLoading(true);
    try {
      const list = await loadTextbooks();
      setBooks(list.filter(b => b.process_status === 'ready'));
    } catch {
      toast({ text: 'Could not load textbooks.', tone: 'error' });
    } finally {
      setBooksLoading(false);
    }
  };

  const selectTextbook = async (book: TextbookRecord) => {
    setUploading(true);
    try {
      const chunks = await loadChunks(book.id);
      const joined = chunks.map(c => c.content).join('\n\n').trim();
      if (!joined) {
        toast({ text: `"${book.title}" has no extracted text chunks yet.`, tone: 'error' });
        return;
      }
      onSourceChange(trimMaterialForPrompt(joined), book.title);
      if (!topic.trim()) onTopicChange(book.title);
      if (book.subject) onSubjectChange(book.subject);
      setBooksOpen(false);
      toast({ text: `Loaded textbook "${book.title}"`, tone: 'success' });
    } catch {
      toast({ text: 'Failed to load textbook content.', tone: 'error' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="card p-4 md:p-5 space-y-3.5">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
        <div className="md:col-span-6">
          <label className="label">
            {tr('common.topic', 'Topic')}
            {topicOptionalWhenSourcePresent && sourceText.trim() ? ' (optional with material)' : ''}
          </label>
          <input
            className="input !py-2 text-xs"
            placeholder={topicPlaceholder}
            value={topic}
            onChange={e => onTopicChange(e.target.value)}
          />
        </div>

        <div className="md:col-span-3">
          <label className="label">{tr('common.subject', 'Subject')}</label>
          <select
            className="select !py-2 text-xs"
            value={showCustomSubject || !subjectInList ? '__custom__' : subject}
            onChange={e => {
              const val = e.target.value;
              if (val === '__custom__') {
                setShowCustomSubject(true);
                if (customSubject.trim()) onSubjectChange(customSubject.trim());
              } else {
                setShowCustomSubject(false);
                onSubjectChange(val);
              }
            }}
          >
            <option value="auto">{tr('common.autoDetect', 'Auto-detect subject')}</option>
            {allSubjects.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
            <option value="__custom__">Other / Custom subject…</option>
          </select>
          {(showCustomSubject || !subjectInList) && (
            <input
              className="input mt-1.5 !py-1.5 text-xs"
              placeholder="Any subject (e.g. Psychology, Latin…)"
              value={subjectInList ? customSubject : subject}
              onChange={e => {
                setCustomSubject(e.target.value);
                onSubjectChange(e.target.value || 'auto');
              }}
            />
          )}
        </div>

        <div className="md:col-span-3">
          <label className="label">{tr('common.language', 'Language')}</label>
          <select
            className="select !py-2 text-xs"
            value={showCustomLang || !langInList ? '__custom__' : language}
            onChange={e => {
              const val = e.target.value;
              if (val === '__custom__') {
                setShowCustomLang(true);
                if (customLang.trim()) onLanguageChange(customLang.trim());
              } else {
                setShowCustomLang(false);
                onLanguageChange(val);
              }
            }}
          >
            {languageOptions.map(l => (
              <option key={l.code} value={l.code}>{l.nativeLabel}</option>
            ))}
            <option value="__custom__">Other language…</option>
          </select>
          {(showCustomLang || !langInList) && (
            <input
              className="input mt-1.5 !py-1.5 text-xs"
              placeholder="e.g. Turkish, Urdu, Italian"
              value={langInList ? customLang : language}
              onChange={e => {
                setCustomLang(e.target.value);
                onLanguageChange(e.target.value || 'en');
              }}
            />
          )}
        </div>
      </div>

      {allowDocument && (
        <div className="pt-1 border-t hairline flex flex-wrap items-center gap-2 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.txt,.md,.markdown,.csv,.json,.tsv,.html,.htm,.xml"
              className="hidden"
              onChange={e => handleFile(e.target.files?.[0])}
            />
            <button
              type="button"
              className="btn-secondary text-xs !px-3 !py-1.5"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? <Loader2 size={13} className="animate-spin" /> : <FileUp size={13} />}
              Upload PDF / Doc
            </button>

            <button
              type="button"
              className="btn-ghost text-xs !px-3 !py-1.5"
              onClick={() => setShowPaste(v => !v)}
            >
              <ClipboardPaste size={13} />
              {showPaste ? 'Hide pasted notes' : 'Paste notes / text'}
            </button>

            <button
              type="button"
              className="btn-ghost text-xs !px-3 !py-1.5"
              onClick={openTextbooksPicker}
            >
              <BookOpen size={13} />
              From My Textbooks
            </button>

            <span className="text-[11px] text-ink-muted">
              {uploadStatus || `PDF & docs up to ${MAX_SIZE_MB} MB`}
            </span>
          </div>

          {sourceText.trim() && (
            <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30 max-w-full">
              <span className="truncate max-w-[240px]">
                {sourceTitle || 'Study material'} ({sourceText.length.toLocaleString()} chars)
              </span>
              <button
                type="button"
                aria-label="Clear source material"
                onClick={() => {
                  onSourceChange('', '');
                  setShowPaste(false);
                }}
                className="hover:text-ink-text"
              >
                <X size={12} />
              </button>
            </span>
          )}
        </div>
      )}

      {booksOpen && (
        <div className="surface-sub p-3 space-y-2 animate-fadeUp">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold">Choose from My Textbooks</p>
            <button type="button" className="text-xs text-ink-muted hover:text-ink-text" onClick={() => setBooksOpen(false)}>Close</button>
          </div>
          {booksLoading ? (
            <p className="text-xs text-ink-muted flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Loading textbooks…</p>
          ) : books.length === 0 ? (
            <p className="text-xs text-ink-muted">No processed textbooks found. Upload a PDF directly above or in My Textbooks.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto scrollbar-thin">
              {books.map(b => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => selectTextbook(b)}
                  className="text-left surface-sub p-2.5 hover:border-primary-300/50 transition-colors"
                >
                  <p className="text-xs font-semibold truncate">{b.title}</p>
                  <p className="text-[11px] text-ink-muted truncate">{b.subject} · {b.grade}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {showPaste && (
        <div className="space-y-2 animate-fadeUp">
          <textarea
            className="input min-h-[120px] text-xs"
            placeholder="Paste textbook passages, lecture notes, formulas, vocabulary lists, or essays here…"
            value={sourceText}
            onChange={e => onSourceChange(e.target.value, sourceTitle || 'Pasted Study Notes')}
          />
        </div>
      )}
    </div>
  );
}
