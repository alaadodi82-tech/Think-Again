function safeFilename(title: string, ext: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'thinkagain-study';
  return `${base}.${ext}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Assemble one or more JPEG-encoded canvases into a standard A4 PDF binary
 * without opening popups (works safely inside sandboxed iframes & preserves Arabic/Unicode glyphs).
 */
function buildPdfFromJpegPages(pages: { jpegBytes: Uint8Array; width: number; height: number }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0];

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    offset += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    offset += b.length;
  };
  const startObj = (id: number) => {
    offsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };
  const endObj = () => pushStr('\nendobj\n');

  pushStr('%PDF-1.4\n');

  // Object 1: Catalog, Object 2: Pages
  const pageCount = pages.length;
  const pageObjIds: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjIds.push(3 + i * 3);
  }

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  startObj(2);
  pushStr(`<< /Type /Pages /Kids [${pageObjIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`);
  endObj();

  pages.forEach((p, idx) => {
    const pageId = 3 + idx * 3;
    const contentId = pageId + 1;
    const imgId = pageId + 2;

    // Fit onto A4 portrait (595.28 x 841.89 pt) or landscape if wider than tall
    const isLandscape = p.width > p.height;
    const pageW = isLandscape ? 841.89 : 595.28;
    const pageH = isLandscape ? 595.28 : 841.89;
    const margin = 16;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const scale = Math.min(maxW / p.width, maxH / p.height);
    const drawW = (p.width * scale).toFixed(2);
    const drawH = (p.height * scale).toFixed(2);
    const drawX = ((pageW - Number(drawW)) / 2).toFixed(2);
    const drawY = (pageH - margin - Number(drawH)).toFixed(2);

    const streamStr = `q\n${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm\n/Im0 Do\nQ\n`;
    const streamBytes = enc.encode(streamStr);

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    endObj();

    startObj(contentId);
    pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('endstream');
    endObj();

    startObj(imgId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream');
    endObj();
  });

  const xrefOffset = offset;
  const totalObjs = 2 + pageCount * 3;
  pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjs; id++) {
    const off = String(offsets[id] ?? 0).padStart(10, '0');
    pushStr(`${off} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function exportSummaryAsPdf(opts: {
  title: string;
  subject: string;
  markdown: string;
  rtl?: boolean;
}): Promise<void> {
  const width = 1240;
  const pad = 80;
  const maxW = width - pad * 2;
  const pageHeight = 1754; // A4 @ 150dpi proportion

  const lines = opts.markdown.replace(/\r\n/g, '\n').split('\n');

  interface DrawLine {
    text: string;
    font: string;
    color: string;
    spaceBefore: number;
    lineH: number;
    bullet?: boolean;
    headingBar?: boolean;
  }

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) throw new Error('Canvas is unavailable for PDF export.');

  const wrap = (text: string, font: string, maxWidth: number): string[] => {
    mctx.font = font;
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length === 0) return [''];
    const out: string[] = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (mctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) out.push(current);
        current = w;
      }
    }
    if (current) out.push(current);
    return out;
  };

  const drawList: DrawLine[] = [
    {
      text: `ThinkAgain · ${opts.subject}`,
      font: '600 22px system-ui, -apple-system, sans-serif',
      color: '#7652C8',
      spaceBefore: 0,
      lineH: 30,
    },
    {
      text: opts.title,
      font: '800 40px system-ui, -apple-system, sans-serif',
      color: '#18112A',
      spaceBefore: 12,
      lineH: 50,
      headingBar: true,
    },
  ];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      drawList.push({ text: '', font: '400 22px system-ui, sans-serif', color: '#241A3E', spaceBefore: 10, lineH: 14 });
      continue;
    }
    const clean = trimmed.replace(/\*\*/g, '').replace(/`/g, '');
    if (/^#{1,3}\s+/.test(clean)) {
      const heading = clean.replace(/^#{1,3}\s+/, '');
      for (const wl of wrap(heading, '700 28px system-ui, -apple-system, sans-serif', maxW)) {
        drawList.push({
          text: wl,
          font: '700 28px system-ui, -apple-system, sans-serif',
          color: '#52358C',
          spaceBefore: 22,
          lineH: 36,
        });
      }
      continue;
    }
    if (/^[-*•]\s+/.test(clean) || /^\d+[.)]\s+/.test(clean)) {
      const isNum = /^\d+[.)]\s+/.test(clean);
      const body = isNum ? clean : clean.replace(/^[-*•]\s+/, '');
      const wrapped = wrap(body, '400 22px system-ui, -apple-system, sans-serif', maxW - 28);
      wrapped.forEach((wl, wi) => {
        drawList.push({
          text: wi === 0 && !isNum ? `•  ${wl}` : wi === 0 ? wl : `    ${wl}`,
          font: '400 22px system-ui, -apple-system, sans-serif',
          color: '#241A3E',
          spaceBefore: wi === 0 ? 8 : 2,
          lineH: 31,
          bullet: true,
        });
      });
      continue;
    }
    for (const wl of wrap(clean, '400 22px system-ui, -apple-system, sans-serif', maxW)) {
      drawList.push({
        text: wl,
        font: '400 22px system-ui, -apple-system, sans-serif',
        color: '#241A3E',
        spaceBefore: 4,
        lineH: 32,
      });
    }
  }

  // Paginate onto A4 JPEG canvases
  const pages: { jpegBytes: Uint8Array; width: number; height: number }[] = [];
  let idx = 0;
  while (idx < drawList.length || pages.length === 0) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = pageHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, pageHeight);

    // Subtle top accent bar
    ctx.fillStyle = '#7652C8';
    ctx.fillRect(0, 0, width, 10);

    let y = 76;
    if (opts.rtl) {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
    } else {
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
    }
    const anchorX = opts.rtl ? width - pad : pad;

    while (idx < drawList.length) {
      const item = drawList[idx];
      const nextY = y + item.spaceBefore + item.lineH;
      if (nextY > pageHeight - 76 && y > 120) break;
      y += item.spaceBefore;
      if (item.text) {
        ctx.font = item.font;
        ctx.fillStyle = item.color;
        ctx.fillText(item.text, anchorX, y + item.lineH * 0.72);
      }
      if (item.headingBar) {
        ctx.fillStyle = '#E4DBF5';
        ctx.fillRect(pad, y + item.lineH + 10, maxW, 2);
        y += 18;
      }
      y += item.lineH;
      idx++;
    }

    // Footer page number
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillStyle = '#6F6390';
    ctx.fillText(`ThinkAgain Smart Summary · Page ${pages.length + 1}`, width / 2, pageHeight - 34);

    const jpegBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92));
    pages.push({ jpegBytes, width, height: pageHeight });
  }

  const pdfBytes = buildPdfFromJpegPages(pages);
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerDownload(blob, safeFilename(opts.title, 'pdf'));
}

async function svgElementToCanvas(svgEl: SVGSVGElement, scale = 2): Promise<HTMLCanvasElement> {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const viewBox = svgEl.getAttribute('viewBox')?.split(/\s+/).map(Number);
  const baseW = viewBox && viewBox.length === 4 ? viewBox[2] : svgEl.clientWidth || 1000;
  const baseH = viewBox && viewBox.length === 4 ? viewBox[3] : svgEl.clientHeight || 640;

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(baseW));
  clone.setAttribute('height', String(baseH));

  const xml = new XMLSerializer().serializeToString(clone);
  const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not render SVG infographic image.'));
      i.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(baseW * scale);
    canvas.height = Math.round(baseH * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, baseW, baseH);
    return canvas;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function exportSvgAsPng(svgEl: SVGSVGElement, title: string): Promise<void> {
  const canvas = await svgElementToCanvas(svgEl, 2);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('PNG export failed.'))), 'image/png');
  });
  triggerDownload(blob, safeFilename(title, 'png'));
}

export async function exportSvgAsPdf(svgEl: SVGSVGElement, title: string): Promise<void> {
  const canvas = await svgElementToCanvas(svgEl, 2);
  const jpegBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.94));
  const pdfBytes = buildPdfFromJpegPages([{ jpegBytes, width: canvas.width, height: canvas.height }]);
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerDownload(blob, safeFilename(title, 'pdf'));
}
