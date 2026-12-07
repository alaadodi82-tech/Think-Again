import { supabase, getSessionUser, saveChunks, deleteChunks, loadChunks } from '@/lib/supabase';
import type { DocChunk } from '@/lib/supabase';

export interface TextbookRecord {
  id: string;
  user_id: string;
  title: string;
  subject: string;
  grade: string;
  curriculum: string;
  size_bytes: number;
  storage_path: string;
  upload_status: string;
  process_status: 'queued' | 'processing' | 'ready' | 'failed';
  process_error: string | null;
  chapters: number;
  chapter_names: string[];
  content_chars: number;
  last_page: number;
  created_at: string;
}

export const MAX_SIZE_MB = 150;
export const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB chunks stay safely under proxy body caps
const ALLOWED_TYPES = ['application/pdf'];
const DIRECT_BUFFER_THRESHOLD_BYTES = 8 * 1024 * 1024;

export function validateFile(file: File): string | null {
  if (!file) return 'No file selected.';
  const isPdf = ALLOWED_TYPES.includes(file.type) || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return `"${file.name}" is not a PDF. Textbook uploads accept PDF files only.`;
  if (file.size === 0) return `"${file.name}" is empty (0 bytes) and cannot be uploaded.`;
  if (file.size > MAX_SIZE_MB * 1024 * 1024) {
    return `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB — the maximum upload limit is ${MAX_SIZE_MB} MB.`;
  }
  return null;
}

export async function validatePdfSignature(file: File): Promise<boolean> {
  try {
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    const text = new TextDecoder('latin1').decode(head);
    return text.includes('%PDF-');
  } catch {
    return false;
  }
}

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

/** Lazily load pdf.js and point it at its bundled web worker. */
export async function getPdfjs(): Promise<typeof import('pdfjs-dist')> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      const lib = await import('pdfjs-dist');
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    })();
  }
  return pdfjsPromise;
}

export async function createPdfLoadingParams(
  source: File | string,
  pdfjsLib: typeof import('pdfjs-dist'),
): Promise<Parameters<typeof pdfjsLib.getDocument>[0]> {
  if (typeof source === 'string') {
    return {
      url: source,
      withCredentials: true,
      rangeChunkSize: 262144,
      disableAutoFetch: true,
    };
  }
  if (source.size <= DIRECT_BUFFER_THRESHOLD_BYTES) {
    return { data: new Uint8Array(await source.arrayBuffer()) };
  }

  class LocalFileRangeTransport extends pdfjsLib.PDFDataRangeTransport {
    private readonly file: File;

    constructor(file: File) {
      super(file.size, null, false, file.name);
      this.file = file;
    }

    override requestDataRange(begin: number, end: number): void {
      const safeBegin = Math.max(0, begin);
      const safeEnd = Math.min(this.file.size, end);
      this.file
        .slice(safeBegin, safeEnd)
        .arrayBuffer()
        .then(buf => {
          this.onDataRange(safeBegin, new Uint8Array(buf));
        })
        .catch(() => {
          this.onDataRange(safeBegin, null);
        });
    }
  }

  return {
    range: new LocalFileRangeTransport(source),
    length: source.size,
    rangeChunkSize: 262144,
    disableAutoFetch: true,
  };
}

export interface ExtractedPageEntry {
  pageNumber: number;
  text: string;
}

export interface ExtractedDoc {
  /** Per-page text, index 0 = page 1 (or sampled order when sampleSpread is enabled). */
  pages: string[];
  pageEntries: ExtractedPageEntry[];
  totalDocPages: number;
  chapters: { name: string; pageStart: number }[];
  totalChars: number;
  scannedPages: number;
}

export interface ExtractPdfOptions {
  maxPages?: number;
  sampleSpread?: boolean;
  onProgress?: (donePages: number, totalPages: number) => void;
}

function selectPageNumbers(totalDocPages: number, maxPages: number, sampleSpread: boolean): number[] {
  if (totalDocPages <= maxPages || !sampleSpread) {
    const cap = Math.min(totalDocPages, maxPages);
    return Array.from({ length: cap }, (_, idx) => idx + 1);
  }
  const picked = new Set<number>([1, totalDocPages]);
  const span = totalDocPages - 1;
  for (let i = 1; i < maxPages - 1; i++) {
    const p = 1 + Math.round((i / (maxPages - 1)) * span);
    picked.add(Math.min(totalDocPages, Math.max(1, p)));
  }
  return Array.from(picked).sort((a, b) => a - b);
}

/** Extract per-page text + chapter positions from a PDF without loading huge files completely into RAM. */
export async function extractPdfDocument(
  source: File | string,
  opts: ExtractPdfOptions | number = {},
): Promise<ExtractedDoc> {
  const options: ExtractPdfOptions = typeof opts === 'number' ? { maxPages: opts } : opts;
  const maxPages = options.maxPages ?? 2500;
  const sampleSpread = Boolean(options.sampleSpread);

  const pdfjsLib = await getPdfjs();
  const loadingParams = await createPdfLoadingParams(source, pdfjsLib);
  const loadingTask = pdfjsLib.getDocument(loadingParams);
  const doc = await loadingTask.promise;

  const pages: string[] = [];
  const pageEntries: ExtractedPageEntry[] = [];
  const chapters: { name: string; pageStart: number }[] = [];
  let scannedPages = 0;

  try {
    const totalDocPages = doc.numPages;
    const pageNumbers = selectPageNumbers(totalDocPages, maxPages, sampleSpread);
    const totalTarget = pageNumbers.length;

    for (let idx = 0; idx < totalTarget; idx++) {
      const pageNum = pageNumbers[idx];
      const page = await doc.getPage(pageNum);
      let text = '';
      try {
        const content = await page.getTextContent();
        text = content.items.map(it => ('str' in it ? it.str : '')).join(' ').trim();
      } finally {
        page.cleanup();
      }

      if (!text) scannedPages++;
      pages.push(text);
      pageEntries.push({ pageNumber: pageNum, text });

      for (const raw of text.split(/(?<=\.)\s+|\n+/)) {
        const line = raw.trim();
        const m = line.match(/^(chapter|unit|module|part)\s+([0-9]+|[ivxlcdm]+)\b[\s:.\-–—]*(.{0,80})/i);
        if (m) {
          const name = `${m[1]} ${m[2]}${m[3] ? ': ' + m[3].replace(/[.\s]+$/, '') : ''}`.trim();
          if (name.length <= 90 && !chapters.some(c => c.name === name)) {
            chapters.push({ name, pageStart: pageNum });
          }
        }
      }

      if ((idx + 1) % 15 === 0 || idx === totalTarget - 1) {
        options.onProgress?.(idx + 1, totalTarget);
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
    }

    if (chapters.length === 0 && totalDocPages > 0) {
      const sectionCount = totalDocPages > 120 ? 12 : 8;
      const per = Math.ceil(totalDocPages / sectionCount);
      for (let s = 0; s < sectionCount; s++) {
        const start = s * per + 1;
        if (start > totalDocPages) break;
        chapters.push({
          name: `Section ${s + 1} (pages ${start}–${Math.min(totalDocPages, (s + 1) * per)})`,
          pageStart: start,
        });
      }
    }

    return {
      pages,
      pageEntries,
      totalDocPages,
      chapters,
      totalChars: pages.reduce((a, p) => a + p.length, 0),
      scannedPages,
    };
  } finally {
    await doc.destroy().catch(() => undefined);
    await loadingTask.destroy().catch(() => undefined);
  }
}

async function serverJson<T>(urlPath: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('X-Requested-With', 'ThinkAgain');
  if (init?.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(urlPath, { credentials: 'include', ...init, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status}).`);
  }
  return data as T;
}

async function uploadChunkWithRetry(
  bookId: string,
  index: number,
  offset: number,
  blob: Blob,
): Promise<void> {
  const url = `/api/user/textbooks/${encodeURIComponent(bookId)}/upload/chunk?index=${index}&offset=${offset}`;
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Requested-With': 'ThinkAgain',
        },
        body: blob,
      });
      if (res.ok) return;
      const errData = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const msg = typeof errData.error === 'string'
        ? errData.error
        : `Upload failed on part ${index + 1} (HTTP ${res.status}).`;
      // Don't retry client errors like 413/400
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        throw new Error(msg);
      }
      lastError = new Error(msg);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Network error while uploading PDF chunk.');
      if (/exceeds|maximum|limit|not found|invalid/i.test(lastError.message)) {
        throw lastError;
      }
    }
  }
  throw lastError ?? new Error('Could not store the PDF file on the server. Please try again.');
}

export async function uploadTextbook(
  file: File,
  meta: { subject: string; grade: string; curriculum: string },
  onProgress: (pct: number) => void,
  onStatus?: (detail: string) => void,
): Promise<TextbookRecord> {
  const validPdf = await validatePdfSignature(file);
  if (!validPdf) {
    throw new Error(`"${file.name}" does not appear to be a valid PDF file.`);
  }

  if (!supabase) {
    await getSessionUser().catch(() => null);
    const safeName = file.name.replace(/[^\w.\- ]/g, '_');
    onProgress(4);
    onStatus?.('Preparing textbook upload…');
    const { item } = await serverJson<{ item: TextbookRecord }>('/api/user/textbooks', {
      method: 'POST',
      body: JSON.stringify({
        title: safeName.replace(/\.pdf$/i, ''),
        subject: meta.subject,
        grade: meta.grade,
        curriculum: meta.curriculum,
        size_bytes: file.size,
      }),
    });

    try {
      const totalMb = (file.size / (1024 * 1024)).toFixed(1);
      let offset = 0;
      let index = 0;
      while (offset < file.size) {
        const end = Math.min(file.size, offset + UPLOAD_CHUNK_BYTES);
        const chunkBlob = file.slice(offset, end);
        await uploadChunkWithRetry(item.id, index, offset, chunkBlob);
        offset = end;
        index++;
        const sentMb = (offset / (1024 * 1024)).toFixed(1);
        onStatus?.(`Uploading ${sentMb} / ${totalMb} MB…`);
        onProgress(5 + Math.round((offset / file.size) * 63));
      }

      onStatus?.('Verifying uploaded PDF…');
      const completed = await serverJson<{ ok: boolean; item: TextbookRecord }>(
        `/api/user/textbooks/${encodeURIComponent(item.id)}/upload/complete`,
        {
          method: 'POST',
          body: JSON.stringify({ expectedBytes: file.size }),
        },
      );
      onProgress(72);
      return completed.item ?? item;
    } catch (err) {
      await serverJson(`/api/user/textbooks/${encodeURIComponent(item.id)}`, { method: 'DELETE' }).catch(() => undefined);
      throw err instanceof Error ? err : new Error('Could not store the PDF file on the server. Please try again.');
    }
  }
  const { data: { user } } = await supabase.auth.getUser();
  const uid = user?.id ?? 'guest-student';

  const safeName = file.name.replace(/[^\w.\- ]/g, '_');
  const path = `${uid}/${Date.now()}_${safeName}`;

  onProgress(8);
  onStatus?.('Uploading PDF to cloud storage…');
  const { data: uploadData, error: upErr } = await supabase.storage
    .from('textbooks')
    .upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (upErr) {
    const msg = upErr.message.includes('exceeded')
      ? 'The storage quota was exceeded. Remove an older textbook and try again.'
      : `Upload failed: ${upErr.message}`;
    throw new Error(msg);
  }
  onProgress(55);

  // The file is genuinely stored; verify the backend has it before saying success.
  const { data: listed, error: listErr } = await supabase.storage
    .from('textbooks')
    .list(uid, { search: uploadData.path.split('/').pop() });
  if (listErr || !listed?.length) {
    await supabase.storage.from('textbooks').remove([path]);
    throw new Error('Upload could not be verified with the backend. Please try again.');
  }
  onProgress(70);

  const insert = {
    title: safeName.replace(/\.pdf$/i, ''),
    subject: meta.subject,
    grade: meta.grade,
    curriculum: meta.curriculum,
    size_bytes: file.size,
    storage_path: path,
    upload_status: 'uploaded',
    process_status: 'processing',
  };
  const { data: rec, error: dbErr } = await supabase
    .from('textbooks').insert(insert).select().single();
  if (dbErr) {
    await supabase.storage.from('textbooks').remove([path]);
    throw new Error(`The file was stored but the library record failed: ${dbErr.message}`);
  }
  onProgress(72);
  return rec as TextbookRecord;
}

/** Read the PDF via range requests or local file, extract text + chapters, and persist searchable chunks in batches. */
export async function processTextbook(
  rec: TextbookRecord,
  onProgress: (pct: number) => void,
  localFile?: File,
  onStatus?: (detail: string) => void,
): Promise<TextbookRecord> {
  onProgress(73);
  try {
    let source: File | string;
    if (localFile) {
      source = localFile;
    } else if (!supabase) {
      source = `/api/user/textbooks/${encodeURIComponent(rec.id)}/file`;
    } else {
      const { data: blob, error: dlErr } = await supabase.storage.from('textbooks').download(rec.storage_path);
      if (dlErr || !blob) throw new Error(dlErr?.message ?? 'Could not read the stored file');
      source = new File([blob], `${rec.title}.pdf`, { type: 'application/pdf' });
    }

    onStatus?.('Reading textbook pages…');
    const doc = await extractPdfDocument(source, {
      maxPages: 2500,
      onProgress: (done, total) => {
        onProgress(74 + Math.round((done / Math.max(1, total)) * 16));
        onStatus?.(`Reading page ${done} of ${total}…`);
      },
    });
    onProgress(90);

    // Persist chunks: ~1 chunk per page-group, tagged with chapter + page range.
    const CHARS_PER_CHUNK = 4000;
    const chunkRows: Omit<DocChunk, 'id'>[] = [];
    let current = { pageStart: 1, buffer: '' };
    let idx = 0;

    let currentPage = 0;
    const flush = () => {
      if (current.buffer.trim()) {
        const chapter = recChapterFor(doc.chapters, current.pageStart);
        chunkRows.push({
          textbook_id: rec.id,
          chunk_index: idx++,
          page_start: current.pageStart,
          page_end: currentPage,
          chapter,
          content: current.buffer.trim(),
        });
      }
      current = { pageStart: currentPage + 1, buffer: '' };
    };

    for (const entry of doc.pageEntries) {
      currentPage = entry.pageNumber;
      const pageText = entry.text || `[Page ${currentPage} contains no extractable text — likely a scanned image]`;
      current.buffer += `\n[Page ${currentPage}] ${pageText}`;
      if (current.buffer.length >= CHARS_PER_CHUNK) flush();
    }
    flush();

    await deleteChunks(rec.id);
    const BATCH_SIZE = 40;
    for (let i = 0; i < chunkRows.length; i += BATCH_SIZE) {
      const batch = chunkRows.slice(i, i + BATCH_SIZE);
      await saveChunks(rec.id, batch, { append: i > 0 });
      const done = Math.min(chunkRows.length, i + BATCH_SIZE);
      onProgress(90 + Math.round((done / Math.max(1, chunkRows.length)) * 8));
      onStatus?.(`Indexing textbook sections (${done}/${chunkRows.length})…`);
    }

    if (!supabase) {
      const { item: updated } = await serverJson<{ item: TextbookRecord }>(`/api/user/textbooks/${encodeURIComponent(rec.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          process_status: 'ready',
          chapters: doc.chapters.length,
          chapter_names: doc.chapters.map(c => c.name),
          content_chars: doc.totalChars,
        }),
      });
      onProgress(100);
      return updated;
    }

    const { data: updated, error: upErr } = await supabase
      .from('textbooks')
      .update({
        process_status: 'ready',
        chapters: doc.chapters.length,
        chapter_names: doc.chapters.map(c => c.name),
        content_chars: doc.totalChars,
      })
      .eq('id', rec.id)
      .select()
      .single();
    if (upErr) throw new Error(upErr.message);
    onProgress(100);
    return updated as TextbookRecord;
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown processing error';
    if (!supabase) {
      await serverJson(`/api/user/textbooks/${encodeURIComponent(rec.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ process_status: 'failed', process_error: message }),
      }).catch(() => undefined);
    } else {
      await supabase.from('textbooks')
        .update({ process_status: 'failed', process_error: message })
        .eq('id', rec.id);
    }
    throw new Error(`Processing failed: the file uploaded fine, but its text could not be read (${message}).`);
  }
}

function recChapterFor(chapters: { name: string; pageStart: number }[], page: number): string | null {
  let found: string | null = null;
  for (const c of chapters) {
    if (c.pageStart <= page) found = c.name;
    else break;
  }
  return found;
}

export async function saveLastPage(id: string, page: number): Promise<void> {
  if (!supabase) {
    await serverJson(`/api/user/textbooks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ last_page: page }),
    }).catch(() => undefined);
    return;
  }
  await supabase.from('textbooks').update({ last_page: page }).eq('id', id);
}

export async function loadTextbooks(): Promise<TextbookRecord[]> {
  if (!supabase) {
    try {
      const { items } = await serverJson<{ items: TextbookRecord[] }>('/api/user/textbooks');
      return items ?? [];
    } catch {
      return [];
    }
  }
  const { data, error } = await supabase
    .from('textbooks').select('*').order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as TextbookRecord[];
}

export async function deleteTextbook(rec: TextbookRecord): Promise<void> {
  if (!supabase) {
    await serverJson(`/api/user/textbooks/${encodeURIComponent(rec.id)}`, { method: 'DELETE' });
    return;
  }
  await supabase.storage.from('textbooks').remove([rec.storage_path]);
  await deleteChunks(rec.id);
  await supabase.from('textbooks').delete().eq('id', rec.id);
}

/** Fetch the stored PDF through the authenticated backend client — never a public URL. */
export async function downloadTextbook(rec: TextbookRecord): Promise<File> {
  if (!supabase) {
    const res = await fetch(`/api/user/textbooks/${encodeURIComponent(rec.id)}/file`, { credentials: 'include' });
    if (!res.ok) {
      throw new Error(`The file for "${rec.title}" is missing from storage. Re-upload it to preview.`);
    }
    const blob = await res.blob();
    return new File([blob], `${rec.title}.pdf`, { type: 'application/pdf' });
  }
  const { data, error } = await supabase.storage.from('textbooks').download(rec.storage_path);
  if (error || !data) {
    const msg = error?.message ?? '';
    if (/not found|does not exist|invalid object|404/i.test(msg)) {
      throw new Error(`The file for "${rec.title}" is missing from storage. It may have been deleted from the backend.`);
    }
    throw new Error(`Could not reach storage to fetch "${rec.title}". Check your connection and try again.`);
  }
  return new File([data], `${rec.title}.pdf`, { type: 'application/pdf' });
}

/** Retrieve the indexed chunks that best match a question, restricted to a chapter/page range if given. */
export async function retrieveChunks(
  textbookId: string,
  query: string,
  opts?: { chapter?: string | null; pageStart?: number; pageEnd?: number; limit?: number },
): Promise<DocChunk[]> {
  const all = await loadChunks(textbookId);
  let pool = all;
  if (opts?.chapter) pool = pool.filter(c => c.chapter === opts.chapter);
  if (opts?.pageStart != null) pool = pool.filter(c => c.page_end >= opts.pageStart!);
  if (opts?.pageEnd != null) pool = pool.filter(c => c.page_start <= opts.pageEnd!);

  if (query.trim()) {
    const terms = query.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    const scored = pool.map(c => {
      const lower = c.content.toLowerCase();
      const score = terms.reduce((s, t) => s + (lower.split(t).length - 1), 0);
      return { c, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const hits = scored.filter(s => s.score > 0).slice(0, opts?.limit ?? 6).map(s => s.c);
    if (hits.length) return hits;
  }
  return pool.slice(0, opts?.limit ?? 6);
}
