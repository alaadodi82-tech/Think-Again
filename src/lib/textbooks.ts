import { supabase, getSessionUser, saveChunks, deleteChunks, loadChunks } from '@/lib/supabase';
import type { DocChunk } from '@/lib/supabase';

const mockFiles = new Map<string, File>();
const MOCK_BOOKS_KEY = 'thinkagain_mock_textbooks';

function getMockBooks(userId: string): TextbookRecord[] {
  try {
    const raw = window.localStorage.getItem(`${MOCK_BOOKS_KEY}_${userId}`);
    return raw ? (JSON.parse(raw) as TextbookRecord[]) : [];
  } catch {
    return [];
  }
}

function setMockBooks(userId: string, list: TextbookRecord[]): void {
  try {
    window.localStorage.setItem(`${MOCK_BOOKS_KEY}_${userId}`, JSON.stringify(list));
  } catch {
    /* ignore quota errors */
  }
}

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

export const MAX_SIZE_MB = 50;
const ALLOWED_TYPES = ['application/pdf'];

export function validateFile(file: File): string | null {
  if (!file) return 'No file selected.';
  const isPdf = ALLOWED_TYPES.includes(file.type) || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return `"${file.name}" is not a PDF. Textbook uploads accept PDF files only.`;
  if (file.size === 0) return `"${file.name}" is empty (0 bytes) and cannot be uploaded.`;
  if (file.size > MAX_SIZE_MB * 1024 * 1024) return `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB — the limit is ${MAX_SIZE_MB} MB.`;
  return null;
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

export interface ExtractedDoc {
  /** Per-page text, index 0 = page 1. Empty string for scanned pages with no text layer. */
  pages: string[];
  chapters: { name: string; pageStart: number }[];
  totalChars: number;
  scannedPages: number;
}

/** Extract per-page text + chapter positions from a PDF. */
export async function extractPdfDocument(file: File, maxPages = 120): Promise<ExtractedDoc> {
  const pdfjsLib = await getPdfjs();
  const buf = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buf }).promise;
  const pages: string[] = [];
  const chapters: { name: string; pageStart: number }[] = [];
  let scannedPages = 0;
  const total = Math.min(doc.numPages, maxPages);

  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map(it => ('str' in it ? it.str : '')).join(' ').trim();
    if (!text) scannedPages++;
    pages.push(text);

    // chapter heading detection per page
    for (const raw of text.split(/(?<=\.)\s+|\n+/)) {
      const line = raw.trim();
      const m = line.match(/^(chapter|unit|module|part)\s+([0-9]+|[ivxlcdm]+)\b[\s:.\-–—]*(.{0,80})/i);
      if (m) {
        const name = `${m[1]} ${m[2]}${m[3] ? ': ' + m[3].replace(/[.\s]+$/, '') : ''}`.trim();
        if (name.length <= 90 && !chapters.some(c => c.name === name)) chapters.push({ name, pageStart: i });
      }
    }
  }

  if (chapters.length === 0 && total > 0) {
    // fallback: split into ~8 even sections when no explicit headings exist
    const per = Math.ceil(total / 8);
    for (let s = 0; s < 8; s++) {
      const start = s * per + 1;
      if (start > total) break;
      chapters.push({ name: `Section ${s + 1} (pages ${start}–${Math.min(total, (s + 1) * per)})`, pageStart: start });
    }
  }

  return { pages, chapters, totalChars: pages.reduce((a, p) => a + p.length, 0), scannedPages };
}

export async function uploadTextbook(
  file: File,
  meta: { subject: string; grade: string; curriculum: string },
  onProgress: (pct: number) => void,
): Promise<TextbookRecord> {
  if (!supabase) {
    const user = await getSessionUser();
    if (!user) throw new Error('You must be signed in to upload a textbook.');
    const safeName = file.name.replace(/[^\w.\- ]/g, '_');
    const path = `${user.id}/${Date.now()}_${safeName}`;
    onProgress(35);
    mockFiles.set(path, file);
    onProgress(70);
    const rec: TextbookRecord = {
      id: crypto.randomUUID(),
      user_id: user.id,
      title: safeName.replace(/\.pdf$/i, ''),
      subject: meta.subject,
      grade: meta.grade,
      curriculum: meta.curriculum,
      size_bytes: file.size,
      storage_path: path,
      upload_status: 'uploaded',
      process_status: 'processing',
      process_error: null,
      chapters: 0,
      chapter_names: [],
      content_chars: 0,
      last_page: 1,
      created_at: new Date().toISOString(),
    };
    setMockBooks(user.id, [rec, ...getMockBooks(user.id)]);
    onProgress(80);
    return rec;
  }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('You must be signed in to upload a textbook.');

  const safeName = file.name.replace(/[^\w.\- ]/g, '_');
  const path = `${user.id}/${Date.now()}_${safeName}`;

  onProgress(8);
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
    .list(user.id, { search: uploadData.path.split('/').pop() });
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
  onProgress(80);
  return rec as TextbookRecord;
}

/** Read the stored PDF back, extract text + chapters, and persist searchable chunks. */
export async function processTextbook(rec: TextbookRecord, onProgress: (pct: number) => void): Promise<TextbookRecord> {
  onProgress(84);
  try {
    let file: File;
    if (!supabase) {
      const local = mockFiles.get(rec.storage_path);
      if (!local) throw new Error('Could not read the stored file');
      file = local;
    } else {
      const { data: blob, error: dlErr } = await supabase.storage.from('textbooks').download(rec.storage_path);
      if (dlErr || !blob) throw new Error(dlErr?.message ?? 'Could not read the stored file');
      file = new File([blob], `${rec.title}.pdf`, { type: 'application/pdf' });
    }
    onProgress(88);
    const doc = await extractPdfDocument(file);
    onProgress(94);

    // Persist chunks: ~1 chunk per page-group, tagged with chapter + page range.
    const CHARS_PER_CHUNK = 4000;
    const chunkRows: Omit<DocChunk, 'id'>[] = [];
    let current = { pageStart: 1, buffer: '' };
    let chapterIdx = 0;
    let idx = 0;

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
    let currentPage = 0;

    for (let i = 0; i < doc.pages.length; i++) {
      currentPage = i + 1;
      const pageText = doc.pages[i] || `[Page ${currentPage} contains no extractable text — likely a scanned image]`;
      current.buffer += `\n[Page ${currentPage}] ${pageText}`;
      // update chapter context as we pass chapter starts
      while (chapterIdx < doc.chapters.length && doc.chapters[chapterIdx].pageStart <= currentPage) chapterIdx++;
      if (current.buffer.length >= CHARS_PER_CHUNK) flush();
    }
    flush();

    await deleteChunks(rec.id);
    await saveChunks(rec.id, chunkRows);

    if (!supabase) {
      const updated: TextbookRecord = {
        ...rec,
        process_status: 'ready',
        chapters: doc.chapters.length,
        chapter_names: doc.chapters.map(c => c.name),
        content_chars: doc.totalChars,
      };
      setMockBooks(rec.user_id, getMockBooks(rec.user_id).map(b => (b.id === rec.id ? updated : b)));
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
      setMockBooks(rec.user_id, getMockBooks(rec.user_id).map(b => (b.id === rec.id ? { ...b, process_status: 'failed', process_error: message } : b)));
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
    const user = await getSessionUser();
    if (!user) return;
    setMockBooks(user.id, getMockBooks(user.id).map(b => (b.id === id ? { ...b, last_page: page } : b)));
    return;
  }
  await supabase.from('textbooks').update({ last_page: page }).eq('id', id);
}

export async function loadTextbooks(): Promise<TextbookRecord[]> {
  if (!supabase) {
    const user = await getSessionUser();
    return user ? getMockBooks(user.id) : [];
  }
  const { data, error } = await supabase
    .from('textbooks').select('*').order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as TextbookRecord[];
}

export async function deleteTextbook(rec: TextbookRecord): Promise<void> {
  if (!supabase) {
    mockFiles.delete(rec.storage_path);
    await deleteChunks(rec.id);
    setMockBooks(rec.user_id, getMockBooks(rec.user_id).filter(b => b.id !== rec.id));
    return;
  }
  await supabase.storage.from('textbooks').remove([rec.storage_path]);
  await deleteChunks(rec.id);
  await supabase.from('textbooks').delete().eq('id', rec.id);
}

/** Fetch the stored PDF through the authenticated backend client — never a public URL. */
export async function downloadTextbook(rec: TextbookRecord): Promise<File> {
  if (!supabase) {
    const local = mockFiles.get(rec.storage_path);
    if (!local) {
      throw new Error(`The file for "${rec.title}" is missing from storage. Re-upload it in this session to preview.`);
    }
    return local;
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
