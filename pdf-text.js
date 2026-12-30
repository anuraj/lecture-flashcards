// PDF text extraction with PDF.js. The file is read and parsed entirely in the browser;
// only the library's own code and font data are downloaded from the CDN.

const BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';

export const MAX_BYTES = 50 * 1024 * 1024;
export const MAX_PAGES = 500;
const MIN_PAGE_CHARS = 20;

let library;
function loadLibrary() {
  if (!library) {
    library = import(`${BASE}legacy/build/pdf.min.mjs`).then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = `${BASE}legacy/build/pdf.worker.min.mjs`;
      return pdfjs;
    });
    library.catch(() => { library = undefined; });
  }
  return library;
}

/** Groups PDF.js text items into visual lines, in content-stream order. */
export function itemsToLines(items) {
  const lines = [];
  let line = null;
  let lastY = 0;
  let lastEnd = 0;
  const finish = () => {
    if (line) lines.push(line);
    line = null;
  };
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const blank = !item.str.trim();
    const x = item.transform[4];
    const y = item.transform[5];
    const size = Math.round(item.height * 10) / 10;
    if (line && !blank && Math.abs(y - lastY) > Math.max(2, (size || line.size) * 0.5)) finish();
    if (!line) {
      if (blank) continue;
      // A large vertical gap ends the paragraph.
      const previous = lines[lines.length - 1];
      if (previous && lastY - y > (previous.size || size) * 2) lines.push({ text: '', size: 0 });
      line = { text: item.str, size };
      lastY = y;
    } else {
      const spaced = x - lastEnd > (line.size || 10) * 0.15;
      line.text += (spaced && !/\s$/.test(line.text) && !/^\s/.test(item.str) ? ' ' : '') + item.str;
      if (!blank) line.size = Math.max(line.size, size);
    }
    lastEnd = x + (item.width || 0);
    if (item.hasEOL) finish();
  }
  finish();
  return lines;
}

/** @returns {Promise<{pages: Array, emptyPages: number[], truncated: boolean}>} */
export async function extractPdf(file, onProgress, signal) {
  if (file.size > MAX_BYTES) throw new Error('This PDF is larger than 50 MB. Split it into smaller files.');
  let pdfjs;
  try {
    pdfjs = await loadLibrary();
  } catch {
    throw new Error('Could not load the PDF reader. Check your connection or content blocker, then reload.');
  }
  const data = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  const task = pdfjs.getDocument({
    data,
    cMapUrl: `${BASE}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${BASE}standard_fonts/`,
  });
  try {
    const doc = await task.promise;
    const count = Math.min(doc.numPages, MAX_PAGES);
    const pages = [];
    const emptyPages = [];
    for (let n = 1; n <= count; n++) {
      signal?.throwIfAborted();
      const page = await doc.getPage(n);
      const lines = itemsToLines((await page.getTextContent()).items);
      if (lines.reduce((sum, l) => sum + l.text.trim().length, 0) < MIN_PAGE_CHARS) emptyPages.push(n);
      pages.push(lines);
      page.cleanup();
      onProgress?.(n, count);
    }
    return { pages, emptyPages, truncated: doc.numPages > count };
  } catch (error) {
    if (error?.name === 'PasswordException') {
      throw new Error('This PDF is password-protected. Remove the password and try again.');
    }
    if (error?.name === 'InvalidPDFException') throw new Error('This file is not a valid PDF, or it is damaged.');
    throw error;
  } finally {
    await task.destroy();
  }
}
