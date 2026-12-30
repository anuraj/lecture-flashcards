// Deterministic, rule-based flashcard generation. No DOM, no network.

// Dashes and asterisks only count as bullets when followed by a space, so "-5 °C" survives.
const BULLET = /^\s*(?:[•●▪■◦‣○➢➤►\uf0b7\uf0a7]|(?:[-–*·]|\d{1,2}[.)]|[a-z]\))(?=\s))\s*/;
const PRONOUNS = new Set([
  'it', 'this', 'that', 'these', 'those', 'they', 'he', 'she', 'we', 'you', 'i',
  'there', 'here', 'which', 'what', 'who', 'one', 'each', 'such', 'its', 'their',
]);
const LABELS = new Set([
  'example', 'note', 'notes', 'figure', 'fig', 'table', 'source', 'lecture', 'chapter',
  'slide', 'page', 'date', 'email', 'course', 'instructor', 'agenda', 'outline',
  'summary', 'question', 'answer', 'q', 'a', 'http', 'https', 'reference',
  'references', 'professor', 'office hours', 'reading', 'homework', 'examples',
]);

export const MAX_CARDS = 300;

const clean = (s) => s.replace(/\s+/g, ' ').trim();
const normalizeKey = (s) => clean(s).toLowerCase().replace(/\d+/g, '#');

/** Lines that recur on most pages (running headers, footers, page numbers). */
function repeatedLines(pages) {
  const counts = new Map();
  for (const lines of pages) {
    // Only the top and bottom of a page can be a header or footer.
    const text = lines.filter((l) => clean(l.text));
    const edges = [...text.slice(0, 2), ...text.slice(-2)];
    for (const key of new Set(edges.map((l) => normalizeKey(l.text)))) {
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.6));
  return new Set([...counts].filter(([, n]) => n >= threshold).map(([k]) => k));
}

function isHeading(line, bodySize) {
  const text = clean(line.text);
  if (!text || text.length > 80 || BULLET.test(text) || /[.;,?!]$/.test(text)) return false;
  if (line.size && bodySize && line.size >= bodySize * 1.15) return true;
  return text.endsWith(':') && text.split(' ').length <= 8;
}

/** Median font size weighted by text length, so large titles do not skew it. */
function medianSize(pages) {
  const sizes = pages.flat().filter((l) => l.size).map((l) => [l.size, l.text.length]);
  sizes.sort((a, b) => a[0] - b[0]);
  const half = sizes.reduce((sum, [, n]) => sum + n, 0) / 2;
  let seen = 0;
  for (const [size, n] of sizes) {
    seen += n;
    if (seen >= half) return size;
  }
  return 0;
}

/** Turns raw lines into headings, list items and paragraphs, rejoining wrapped lines. */
function toBlocks(lines, bodySize) {
  const blocks = [];
  for (const line of lines) {
    const text = clean(line.text);
    if (!text) {
      blocks.push({ type: 'break', text: '' });
      continue;
    }
    const prev = blocks[blocks.length - 1];
    if (isHeading(line, bodySize)) {
      blocks.push({ type: 'heading', text: text.replace(/:$/, '') });
    } else if (BULLET.test(text)) {
      blocks.push({ type: 'item', text: clean(text.replace(BULLET, '')) });
    } else if (
      (prev?.type === 'para' || prev?.type === 'item') &&
      !/[.!?:]$/.test(prev.text) && /^[a-z(]/.test(text)
    ) {
      // Keep the hyphen: it may belong to the word ("well-\nknown").
      prev.text += /[a-z]-$/.test(prev.text) ? text : ` ${text}`;
    } else {
      blocks.push({ type: 'para', text });
    }
  }
  return blocks;
}

const sentences = (text) =>
  text
    .split(/(?<=[.!?])(?<!\b(?:e\.g|i\.e|vs|etc|Dr|Fig)\.)\s+(?=[A-Z0-9])/)
    .map(clean)
    .filter(Boolean);

function validTerm(term) {
  const words = term.split(' ');
  if (term.length < 2 || term.length > 70 || words.length > 7) return false;
  if (!/\p{L}/u.test(term) || /[?!;:]|\.\s/.test(term)) return false;
  if (PRONOUNS.has(words[0].toLowerCase())) return false;
  return !LABELS.has(term.toLowerCase().replace(/\s*[\d.]+$/, ''));
}

function definitionFrom(sentence) {
  const text = sentence.replace(/\.$/, '');

  // "Term: definition" or "Term - definition"
  let m = text.match(/^([^:–—]{2,70}?)(?::\s+|\s+[–—-]\s+)(.+)$/);
  if (m && validTerm(clean(m[1])) && m[2].length >= 15 && m[2].split(' ').length >= 3) {
    return { front: `Define: ${clean(m[1])}`, back: clean(m[2]) };
  }

  // "X is defined as / refers to / means Y"
  m = text.match(/^(.{2,70}?)\s+(?:(?:is|are)\s+defined as|refers? to|means|denotes)\s+(.{10,})$/i);
  if (m && validTerm(clean(m[1]))) return { front: `Define: ${clean(m[1])}`, back: text };

  // "Y is called / known as X": the term is on the right.
  m = text.match(/^.{10,}?\s+(?:is|are)\s+(?:called|known as)\s+(?:(?:a|an|the)\s+)?(.{2,50})$/i);
  if (m && validTerm(m[1]) && m[1].split(' ').length <= 4) return { front: `Define: ${m[1]}`, back: text };

  // "X is a/an/the Y"
  m = text.match(/^(.{2,60}?)\s+(is|are)\s+(?:a|an|the)\s+.{12,}$/i);
  if (m) {
    const term = clean(m[1]);
    if (validTerm(term) && term.split(' ').length <= 5 && !/,|\b(?:when|if|because|which)\b/i.test(term)) {
      const subject = term.replace(/^(?:A|An|The)\b/, (article) => article.toLowerCase());
      return { front: `What ${m[2].toLowerCase()} ${subject}?`, back: text };
    }
  }
  return null;
}

/**
 * @param {Array<Array<{text: string, size?: number}>>} pages lines for each page
 * @returns {Array<{front: string, back: string, page: number}>}
 */
export function generateCards(pages) {
  const repeated = pages.length >= 3 ? repeatedLines(pages) : new Set();
  const filtered = pages.map((lines) =>
    lines.filter((l) => !repeated.has(normalizeKey(l.text)) && !/^\s*\d{1,4}\s*$/.test(l.text)));
  const bodySize = medianSize(filtered);
  const cards = [];
  const seen = new Set();

  const add = (front, back, page) => {
    if (cards.length >= MAX_CARDS || back.length > 700) return;
    const key = `${front}|${back}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    cards.push({ front, back, page });
  };
  const addDefinition = (text, page) => {
    const card = definitionFrom(text);
    if (card) add(card.front, card.back, page);
  };

  filtered.forEach((lines, index) => {
    const page = index + 1;
    const blocks = toBlocks(lines, bodySize);
    let heading = '';
    let items = [];

    const flush = () => {
      if (heading && items.length >= 2 && items.length <= 8) {
        add(`What are the key points of “${heading}”?`, items.map((i) => `• ${i}`).join('\n'), page);
      }
      items = [];
    };

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      if (block.type === 'heading') {
        flush();
        heading = block.text;
        continue;
      }
      const question = block.text.match(/^(?:Q|Question)\s*[:.]\s*(.+)$/i);
      const answer = question && blocks[i + 1]?.text.match(/^(?:A|Answer)\s*[:.]\s*(.+)$/i);
      if (answer) {
        add(question[1], answer[1], page);
        i++;
      } else if (block.type === 'item') {
        items.push(block.text);
        addDefinition(block.text, page);
      } else if (block.type === 'para') {
        flush();
        for (const sentence of sentences(block.text)) addDefinition(sentence, page);
      }
    }
    flush();
  });

  return cards;
}

/** Converts pasted plain text into the single-page line format. */
export const textToPages = (text) => [text.split(/\r?\n/).map((line) => ({ text: line }))];

export function toCsv(cards) {
  const cell = (value) => {
    let s = String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // prevent spreadsheet formula execution
    return `"${s.replace(/"/g, '""')}"`;
  };
  return cards.map((c) => `${cell(c.front)},${cell(c.back)}`).join('\r\n');
}

/** Validates untrusted JSON (imported file or browser storage). */
export function parseDeck(json) {
  const data = JSON.parse(json);
  const list = Array.isArray(data) ? data : data?.cards;
  if (!Array.isArray(list)) throw new Error('This file does not contain a flashcard deck.');
  return list
    .filter((c) => c && typeof c.front === 'string' && typeof c.back === 'string')
    .slice(0, 2000)
    .map((c) => ({ front: c.front, back: c.back, page: Number.isInteger(c.page) ? c.page : null }));
}
