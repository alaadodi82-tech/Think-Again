import { useEffect, useRef, useState } from 'react';
import {
  BookOpen, Upload, Search, FileText, ChevronDown, Loader2, AlertTriangle,
  CheckCircle2, Trash2, BookMarked,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, Progress } from '@/components/ui';
import PdfViewer from '@/components/PdfViewer';
import {
  MAX_SIZE_MB, validateFile, uploadTextbook, processTextbook, loadTextbooks, deleteTextbook,
  saveLastPage, type TextbookRecord,
} from '@/lib/textbooks';
import { subjectOptions } from '@/lib/content';
import { buildAvailableSubjects } from '@/lib/i18n';

type Phase = 'idle' | 'selected' | 'uploading' | 'processing' | 'ready' | 'failed';
const PHASE_LABEL: Record<Phase, string> = {
  idle: 'Waiting for file selection',
  selected: 'File selected',
  uploading: 'Uploading…',
  processing: 'Indexing content…',
  ready: 'Uploaded successfully',
  failed: 'Failed',
};

export default function Textbooks() {
  const { profile, toast, t } = useApp();
  const [books, setBooks] = useState<TextbookRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [pct, setPct] = useState(0);
  const [statusDetail, setStatusDetail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [subject, setSubject] = useState(profile?.subjects[0] ?? 'Biology');
  const [preview, setPreview] = useState<TextbookRecord | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const allSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);

  useEffect(() => {
    loadTextbooks().then(setBooks).catch(() => undefined).finally(() => setLoading(false));
  }, []);

  const reset = () => {
    setPhase('idle'); setPct(0); setStatusDetail(''); setError(null); setPendingFile(null);
  };

  const accept = (file: File | undefined | null) => {
    if (!file) {
      setError('No file was selected. Click Upload Textbook and choose a PDF.');
      setPhase('failed');
      return;
    }
    const problem = validateFile(file);
    if (problem) {
      setError(problem);
      setPhase('failed');
      return;
    }
    setError(null);
    setPendingFile(file);
    setPhase('selected');
  };

  const startUpload = async () => {
    if (!pendingFile) return;
    setPhase('uploading');
    setPct(4);
    setStatusDetail('Starting upload…');
    try {
      const rec = await uploadTextbook(
        pendingFile,
        { subject, grade: profile?.grade ?? '', curriculum: profile?.curriculum ?? '' },
        p => setPct(p),
        d => setStatusDetail(d),
      );
      setBooks(prev => [rec, ...prev]);
      setPhase('processing');
      try {
        const done = await processTextbook(
          rec,
          p => setPct(p),
          pendingFile,
          d => setStatusDetail(d),
        );
        setBooks(prev => prev.map(b => (b.id === done.id ? done : b)));
        setPhase('ready');
        toast({ text: `"${done.title}" uploaded and indexed: ${done.chapters} chapters found.`, tone: 'success' });
        setTimeout(reset, 2500);
      } catch (pe) {
        const message = pe instanceof Error ? pe.message : 'Processing failed';
        setBooks(prev => prev.map(b => (b.id === rec.id ? { ...b, process_status: 'failed', process_error: message } : b)));
        setPhase('failed');
        setError(message);
      }
    } catch (ue) {
      const message = ue instanceof Error ? ue.message : 'Upload failed';
      setPhase('failed');
      setError(message);
    }
  };

  const remove = async (rec: TextbookRecord) => {
    await deleteTextbook(rec);
    setBooks(prev => prev.filter(b => b.id !== rec.id));
    toast({ text: `"${rec.title}" removed from your library.`, tone: 'info' });
  };

  const filtered = books.filter(b => b.title.toLowerCase().includes(query.toLowerCase()) || b.subject.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="space-y-6">
      <PageHeader title={t('My Textbooks', 'كتابي الدراسي')} subtitle="Upload your curriculum books — ThinkAgain reads them so lessons and quizzes can reference them." icon={<BookOpen size={22} />} />
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden"
        onChange={e => { accept(e.target.files?.[0]); e.target.value = ''; }} />

      <div
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); accept(e.dataTransfer.files?.[0]); }}
        className={`card p-10 text-center border-2 border-dashed transition-colors ${dragOver ? 'border-primary-300 bg-primary-500/10' : 'border-white/15'}`}
      >
        <Upload size={32} className="mx-auto text-primary-300" />
        <h3 className="mt-3 font-bold">Drag & drop a PDF here</h3>
        <p className="text-sm text-ink-muted mt-1">or</p>
        <button className="btn-primary mt-3" onClick={() => fileInput.current?.click()} disabled={phase === 'uploading' || phase === 'processing'}>
          {phase === 'uploading' ? 'Uploading…' : phase === 'processing' ? 'Indexing…' : 'Upload Textbook'}
        </button>
        <p className="mt-3 text-xs text-ink-muted">PDF only · up to {MAX_SIZE_MB} MB</p>

        <div className="max-w-md mx-auto mt-6 text-left">
          <p className={`text-xs font-semibold mb-2 ${phase === 'failed' ? 'text-error-300' : phase === 'ready' ? 'text-success-300' : 'text-ink-muted'}`}>
            Status: {PHASE_LABEL[phase]}
          </p>

          {phase === 'idle' && <p className="text-xs text-ink-muted">No file selected yet.</p>}

          {phase === 'selected' && pendingFile && (
            <div className="rounded-xl bg-ink-bg2 border border-white/10 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <FileText size={16} className="text-primary-300 shrink-0" />
                <span className="text-sm font-semibold truncate">{pendingFile.name}</span>
                <span className="text-xs text-ink-muted shrink-0">{(pendingFile.size / (1024 * 1024)).toFixed(1)} MB</span>
              </div>
              <div>
                <label className="label">Subject</label>
                <select className="select !py-2 text-sm" value={subject} onChange={e => setSubject(e.target.value)}>
                  {allSubjects.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div className="flex gap-2">
                <button className="btn-primary flex-1 text-xs" onClick={startUpload}><Upload size={14} /> Start Upload</button>
                <button className="btn-ghost text-xs" onClick={reset}>Cancel</button>
              </div>
            </div>
          )}

          {(phase === 'uploading' || phase === 'processing') && (
            <div className="space-y-2">
              <Progress value={pct} showLabel />
              <p className="text-xs text-ink-muted">
                {statusDetail || (phase === 'uploading' ? 'Transferring your PDF to secure storage…' : 'Reading the PDF and extracting chapters and headings…')}
              </p>
            </div>
          )}

          {phase === 'ready' && (
            <p className="text-sm text-success-300 flex items-center gap-2"><CheckCircle2 size={16} /> The backend confirmed your textbook is stored and indexed.</p>
          )}

          {phase === 'failed' && error && (
            <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex items-start gap-2">
              <AlertTriangle size={15} className="text-error-400 shrink-0 mt-0.5" />
              <p className="text-xs text-error-300">{error}</p>
            </div>
          )}
        </div>
      </div>

      <div className="relative max-w-md">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input className="input pl-9" placeholder="Search your library…" value={query} onChange={e => setQuery(e.target.value)} />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{[0, 1, 2].map(i => <div key={i} className="skeleton h-44" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <BookOpen size={28} className="mx-auto text-primary-300" />
          <h3 className="mt-3 font-bold">Your library is empty</h3>
          <p className="mt-1 text-sm text-ink-muted">Upload a PDF textbook above and it will appear here — saved to your account permanently.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(b => (
            <div key={b.id} className="card card-hover p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-primary-500/15 grid place-items-center text-primary-300"><FileText size={18} /></div>
                <div className="flex flex-col items-end gap-1.5">
                  <span className={`chip ${b.process_status === 'ready' ? 'bg-success-500/15 text-success-300 border border-success-500/30' : b.process_status === 'failed' ? 'bg-error-500/15 text-error-300 border border-error-500/30' : 'bg-warning-500/15 text-warning-300 border border-warning-500/30'}`}>
                    {b.process_status === 'ready' ? 'Ready' : b.process_status === 'failed' ? 'Processing failed' : 'Processing…'}
                  </span>
                  <span className="text-[10px] text-ink-muted">{b.upload_status === 'uploaded' ? 'Stored' : b.upload_status}</span>
                </div>
              </div>
              <h3 className="mt-3 font-bold text-sm break-words">{b.title}</h3>
              <p className="text-xs text-ink-muted mt-1">{b.subject} · {b.grade || '—'}</p>
              <p className="text-xs text-ink-muted">{b.curriculum || ''} · {(b.size_bytes / (1024 * 1024)).toFixed(1)} MB</p>
              {b.process_status === 'ready' ? (
                <p className="mt-2 text-xs text-ink-muted">{b.chapters} chapters · {b.content_chars.toLocaleString()} characters read</p>
              ) : b.process_status === 'failed' ? (
                <p className="mt-2 text-xs text-error-300">{b.process_error}</p>
              ) : (
                <p className="mt-2 text-xs text-warning-300 flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> Indexing content…</p>
              )}
              {b.last_page > 1 && b.process_status === 'ready' && (
                <p className="mt-2 text-xs text-primary-300 flex items-center gap-1.5"><BookMarked size={12} /> Continue from page {b.last_page}</p>
              )}
              <div className="mt-3 flex gap-2">
                <button className="btn-ghost flex-1 text-xs" onClick={() => setPreview(b)}><BookOpen size={13} /> {b.last_page > 1 ? 'Continue reading' : 'Open'}</button>
                <button className="btn-ghost !p-2.5" title="Remove" onClick={() => remove(b)}><Trash2 size={14} /></button>
              </div>
              {b.chapter_names.length > 0 && (
                <details className="mt-3">
                  <summary className="text-xs font-semibold text-primary-300 cursor-pointer flex items-center gap-1">
                    Chapters <ChevronDown size={13} />
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {b.chapter_names.slice(0, 10).map(c => (
                      <li key={c} className="text-xs text-ink-muted rounded-lg bg-ink-bg2 px-3 py-1.5">{c}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ))}
        </div>
      )}

      {preview && (
        <PdfViewer
          book={preview}
          initialPage={preview.last_page}
          onClose={() => setPreview(null)}
          onProgress={p => {
            setBooks(prev => prev.map(b => (b.id === preview.id && b.last_page !== p ? { ...b, last_page: p } : b)));
            saveLastPage(preview.id, p);
          }}
        />
      )}
    </div>
  );
}
