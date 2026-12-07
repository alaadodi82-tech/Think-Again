import { useCallback, useEffect, useRef, useState } from 'react';
import {
  X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize, Minimize,
  Search, Loader2, AlertTriangle, RotateCcw, FileText,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { createPdfLoadingParams, downloadTextbook, getPdfjs, type TextbookRecord } from '@/lib/textbooks';

const ZOOM_STEPS = [0.5, 0.65, 0.8, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const BASE_WIDTH = 800;

type LoadError = { kind: 'missing' | 'network' | 'corrupted' | 'unknown'; message: string };

function classifyError(e: unknown): LoadError {
  const raw = e instanceof Error ? e.message : 'Something went wrong';
  if (/missing from storage/i.test(raw)) return { kind: 'missing', message: raw };
  if (/reach storage|connection/i.test(raw)) return { kind: 'network', message: raw };
  return { kind: 'corrupted', message: `This PDF could not be opened — it may be corrupted or use an unsupported format. (${raw})` };
}

export default function PdfViewer({
  book, initialPage, onClose, onProgress,
}: {
  book: TextbookRecord;
  initialPage: number;
  onClose: () => void;
  onProgress?: (page: number) => void;
}) {
  const [doc, setDoc] = useState<object | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(Math.max(1, initialPage));
  const [zoomIdx, setZoomIdx] = useState(3); // 1x
  const [pageInput, setPageInput] = useState('');
  const [query, setQuery] = useState('');
  const [searchInfo, setSearchInfo] = useState<{ idx: number; total: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTask = useRef<{ cancel: () => void; promise: Promise<unknown> } | null>(null);
  const docRef = useRef<import('pdfjs-dist').PDFDocumentProxy | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const matchesRef = useRef<Array<{ page: number; snippet: string }>>([]);
  const searchSeq = useRef(0);
  const scale = ZOOM_STEPS[zoomIdx];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (docRef.current) {
      await docRef.current.destroy().catch(() => undefined);
      docRef.current = null;
    }
    setDoc(null);
    try {
      const pdfjsLib = await getPdfjs();
      let pdf: import('pdfjs-dist').PDFDocumentProxy;
      if (!supabase) {
        const fileUrl = `/api/user/textbooks/${encodeURIComponent(book.id)}/file`;
        const probe = await fetch(fileUrl, {
          method: 'GET',
          credentials: 'include',
          headers: { Range: 'bytes=0-1023' },
        });
        if (!probe.ok && probe.status !== 206) {
          throw new Error(`The file for "${book.title}" is missing from storage. Re-upload it to preview.`);
        }
        try {
          const params = await createPdfLoadingParams(fileUrl, pdfjsLib);
          pdf = await pdfjsLib.getDocument(params).promise;
        } catch {
          throw new Error('bad pdf');
        }
      } else {
        const file = await downloadTextbook(book);
        try {
          const params = await createPdfLoadingParams(file, pdfjsLib);
          pdf = await pdfjsLib.getDocument(params).promise;
        } catch {
          throw new Error('bad pdf');
        }
      }
      docRef.current = pdf;
      const n = pdf.numPages;
      setDoc(pdf);
      setNumPages(n);
      setPage(p => Math.min(p, n));
    } catch (e) {
      setError(classifyError(e));
    } finally {
      setLoading(false);
    }
  }, [book]);

  useEffect(() => {
    load();
    return () => {
      if (docRef.current) {
        docRef.current.destroy().catch(() => undefined);
        docRef.current = null;
      }
    };
  }, [load]);

  // Render the current page onto the canvas.
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    (async () => {
      let pdfPage: import('pdfjs-dist').PDFPageProxy | null = null;
      try {
        await getPdfjs();
        const pdf = doc as import('pdfjs-dist').PDFDocumentProxy;
        renderTask.current?.cancel();
        pdfPage = await pdf.getPage(page);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = pdfPage.getViewport({ scale: scale * dpr });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const task = pdfPage.render({ canvasContext: canvas.getContext('2d')!, viewport });
        renderTask.current = task;
        await task.promise;
      } catch (e) {
        const name = (e as { name?: string }).name;
        if (name !== 'RenderingCancelledException' && !cancelled) setError({ kind: 'corrupted', message: `This page could not be rendered: ${e instanceof Error ? e.message : 'unknown error'}` });
      } finally {
        pdfPage?.cleanup();
      }
    })();
    return () => { cancelled = true; };
  }, [doc, page, scale]);

  // Remember reading position and report it upward.
  useEffect(() => {
    if (!numPages) return;
    try { localStorage.setItem(`thinkagain_pdf_page_${book.id}`, String(page)); } catch { /* private mode */ }
    onProgress?.(page);
  }, [page, numPages, book.id, onProgress]);

  // Fullscreen plumbing.
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else shellRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, onClose]);

  const goto = (p: number) => setPage(Math.min(numPages, Math.max(1, p)));

  const runSearch = async () => {
    const q = query.trim();
    if (!doc || !q) return;
    const seq = ++searchSeq.current;
    setSearchInfo({ idx: 0, total: 0 });
    const pdf = doc as import('pdfjs-dist').PDFDocumentProxy;
    const needle = q.toLowerCase();
    const matches: Array<{ page: number; snippet: string }> = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const pdfPage = await pdf.getPage(i);
      let text = '';
      try {
        const content = await pdfPage.getTextContent();
        text = content.items.map(it => ('str' in it ? it.str : '')).join(' ');
      } finally {
        pdfPage.cleanup();
      }
      const lower = text.toLowerCase();
      let at = lower.indexOf(needle);
      while (at !== -1 && matches.length < 50) {
        matches.push({ page: i, snippet: text.slice(Math.max(0, at - 30), at + needle.length + 30).trim() });
        at = lower.indexOf(needle, at + needle.length);
      }
      if (seq !== searchSeq.current) return; // a newer search superseded this one
      if (i % 15 === 0) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
    }
    matchesRef.current = matches;
    if (seq !== searchSeq.current) return;
    setSearchInfo({ idx: matches.length ? 1 : 0, total: matches.length });
    if (matches.length) setPage(matches[0].page);
  };

  const stepMatch = (dir: 1 | -1) => {
    const total = searchInfo?.total ?? 0;
    if (!total) return;
    const next = ((searchInfo!.idx - 1 + dir + total) % total) + 1;
    setSearchInfo({ idx: next, total });
    setPage(matchesRef.current[next - 1].page);
  };

  const pageNav = (
    <div className="flex items-center gap-1.5">
      <button className="btn-ghost !p-2" disabled={page <= 1} onClick={() => goto(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
      <div className="flex items-center gap-1 text-xs">
        <input
          className="input !w-14 !py-1.5 text-center text-xs"
          value={pageInput || String(page)}
          onChange={e => setPageInput(e.target.value.replace(/\D/g, ''))}
          onKeyDown={e => { if (e.key === 'Enter') { const n = Number(pageInput); if (n) goto(n); setPageInput(''); } }}
          onBlur={() => setPageInput('')}
          aria-label="Page number"
        />
        <span className="text-ink-muted whitespace-nowrap">/ {numPages || '…'}</span>
      </div>
      <button className="btn-ghost !p-2" disabled={!numPages || page >= numPages} onClick={() => goto(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
    </div>
  );

  const zoomNav = (
    <div className="flex items-center gap-1">
      <button className="btn-ghost !p-2" disabled={zoomIdx === 0} onClick={() => setZoomIdx(i => i - 1)} aria-label="Zoom out"><ZoomOut size={16} /></button>
      <span className="text-xs text-ink-muted w-11 text-center">{Math.round(scale * 100)}%</span>
      <button className="btn-ghost !p-2" disabled={zoomIdx === ZOOM_STEPS.length - 1} onClick={() => setZoomIdx(i => i + 1)} aria-label="Zoom in"><ZoomIn size={16} /></button>
      <button className="btn-ghost !p-2" onClick={toggleFullscreen} aria-label="Toggle full screen">
        {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
      </button>
    </div>
  );

  const searchNav = (
    <div className="flex items-center gap-1.5">
      <div className="relative">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input
          className="input !pl-8 !py-1.5 !w-44 text-xs"
          placeholder="Search in textbook…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } }}
        />
      </div>
      {searchInfo && searchInfo.total > 0 && (
        <>
          <span className="text-xs text-ink-muted whitespace-nowrap">{searchInfo.idx}/{searchInfo.total}</span>
          <button className="btn-ghost !p-1.5" onClick={() => stepMatch(-1)} aria-label="Previous match"><ChevronLeft size={13} /></button>
          <button className="btn-ghost !p-1.5" onClick={() => stepMatch(1)} aria-label="Next match"><ChevronRight size={13} /></button>
        </>
      )}
      {searchInfo && searchInfo.total === 0 && <span className="text-xs text-ink-muted whitespace-nowrap">No matches</span>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4" onClick={onClose}>
      <div
        ref={shellRef}
        onClick={e => e.stopPropagation()}
        className={`bg-ink-card border border-white/10 rounded-2xl shadow-2xl w-full flex flex-col overflow-hidden ${fullscreen ? 'h-full max-w-none rounded-none border-0' : 'max-w-4xl h-[92vh]'}`}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-ink-bg2/60">
          <h3 className="font-bold text-sm truncate flex items-center gap-2 min-w-0">
            <FileText size={15} className="text-primary-300 shrink-0" />
            <span className="truncate">{book.title}</span>
          </h3>
          <button className="btn-ghost !p-2 shrink-0" onClick={onClose} aria-label="Close textbook"><X size={17} /></button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-white/10 bg-ink-bg2/40">
          {pageNav}
          {searchNav}
          {zoomNav}
        </div>

        <div className="flex-1 overflow-auto scrollbar-thin grid place-items-center p-4 bg-ink-bg">
          {loading && (
            <div className="text-center">
              <Loader2 size={26} className="mx-auto animate-spin text-primary-300" />
              <p className="mt-3 text-sm text-ink-muted">Opening “{book.title}” from your library…</p>
            </div>
          )}

          {!loading && error && (
            <div className="max-w-md text-center">
              <AlertTriangle size={28} className="mx-auto text-error-400" />
              <p className="mt-3 text-sm text-ink-body">{error.message}</p>
              {error.kind !== 'corrupted' && (
                <button className="btn-primary mt-4 mx-auto text-xs" onClick={load}><RotateCcw size={14} /> Try again</button>
              )}
            </div>
          )}

          {!loading && !error && <canvas ref={canvasRef} className="rounded-lg shadow-xl bg-white max-w-full" style={{ width: BASE_WIDTH * scale }} />}
        </div>
      </div>
    </div>
  );
}
