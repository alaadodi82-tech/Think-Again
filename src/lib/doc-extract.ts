import { extractPdfDocument } from '@/lib/textbooks';

export interface ExtractedStudyMaterial {
  title: string;
  text: string;
  charCount: number;
  pageCount?: number;
  sourceName: string;
}

const MAX_CONTEXT_CHARS = 28000;

export function trimMaterialForPrompt(raw: string, maxChars = MAX_CONTEXT_CHARS): string {
  const clean = raw.split('\0').join('').trim();
  if (clean.length <= maxChars) return clean;
  // Sample beginning, middle, and end so Gemini sees coverage across the whole document
  const head = Math.floor(maxChars * 0.45);
  const mid = Math.floor(maxChars * 0.30);
  const tail = maxChars - head - mid;
  const midStart = Math.floor((clean.length - mid) / 2);
  return [
    clean.slice(0, head),
    '\n\n[... middle section excerpt ...]\n\n',
    clean.slice(midStart, midStart + mid),
    '\n\n[... later section excerpt ...]\n\n',
    clean.slice(clean.length - tail),
  ].join('');
}

const TEXT_EXTENSIONS = ['.txt', '.md', '.markdown', '.csv', '.json', '.tsv', '.html', '.htm', '.xml'];

export function isSupportedStudyFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) return true;
  if (file.type.startsWith('text/')) return true;
  return TEXT_EXTENSIONS.some(ext => lower.endsWith(ext));
}

export async function extractStudyDocument(file: File): Promise<ExtractedStudyMaterial> {
  if (!file) throw new Error('No file selected.');
  if (file.size === 0) throw new Error(`"${file.name}" is empty (0 bytes).`);
  if (file.size > 50 * 1024 * 1024) {
    throw new Error(`"${file.name}" exceeds the 50 MB file limit.`);
  }
  if (!isSupportedStudyFile(file)) {
    throw new Error(
      `"${file.name}" is not a supported document format. Upload a PDF, TXT, Markdown (.md), CSV, or JSON study file.`,
    );
  }

  const lower = file.name.toLowerCase();
  const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded Document';

  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
    const doc = await extractPdfDocument(file, 100);
    const joined = doc.pages
      .map((pageText, i) => (pageText.trim() ? `[Page ${i + 1}]\n${pageText.trim()}` : ''))
      .filter(Boolean)
      .join('\n\n');

    if (!joined.trim()) {
      throw new Error(
        `No selectable text was found in "${file.name}". If it is a scanned PDF, paste the relevant text directly into the notes box.`,
      );
    }
    const text = trimMaterialForPrompt(joined);
    return {
      title: cleanTitle,
      text,
      charCount: joined.length,
      pageCount: doc.pages.length,
      sourceName: file.name,
    };
  }

  const rawText = await file.text();
  const normalized = lower.endsWith('.html') || lower.endsWith('.htm')
    ? rawText.replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : rawText.trim();

  if (!normalized) {
    throw new Error(`"${file.name}" contains no readable text.`);
  }

  const text = trimMaterialForPrompt(normalized);
  return {
    title: cleanTitle,
    text,
    charCount: normalized.length,
    sourceName: file.name,
  };
}
