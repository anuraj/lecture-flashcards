import { generateCards, textToPages, toCsv, parseDeck, MAX_CARDS } from './generator.js';
import { extractPdf } from './pdf-text.js';

const STORAGE_KEY = 'lecture-flashcards:deck';
const $ = (id) => document.getElementById(id);

let deck = [];
let queue = [];
let total = 0;
let flipped = false;
let controller = null;

function setStatus(message, isError = false) {
  $('status').textContent = message;
  $('status').classList.toggle('text-danger', isError);
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(deck));
  } catch {
    setStatus('Could not save in this browser. Use “Save deck file” to keep your cards.', true);
  }
}

function updateControls() {
  $('count').textContent = `${deck.length} card${deck.length === 1 ? '' : 's'}`;
  $('empty').hidden = deck.length > 0;
  for (const id of ['review-start', 'export-csv', 'export-json', 'clear']) {
    $(id).disabled = deck.length === 0;
  }
}

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function cardRow(card, index) {
  const field = (key, label) => {
    const area = element('textarea', { value: card[key], rows: key === 'front' ? 2 : 3, className: 'form-control mt-1' });
    area.addEventListener('input', () => { card[key] = area.value; save(); });
    return element('div', { className: 'col-md-6' },
      element('label', { className: 'd-block small text-body-secondary' }, label, area));
  };
  const remove = element('button', { type: 'button', className: 'btn btn-sm btn-outline-danger' },
    element('i', { className: 'bi bi-trash me-1', ariaHidden: 'true' }), 'Delete');
  remove.setAttribute('aria-label', `Delete card ${index + 1}`);
  remove.addEventListener('click', () => {
    deck.splice(index, 1);
    save();
    render();
    ($('cards').children[index]?.querySelector('button') ?? $('add')).focus();
  });
  const title = `Card ${index + 1}${card.page ? ` · page ${card.page}` : ''}`;
  return element('li', { className: 'card' },
    element('div', { className: 'card-header d-flex justify-content-between align-items-center' },
      element('span', { className: 'small text-body-secondary', textContent: title }), remove),
    element('div', { className: 'card-body row g-3' }, field('front', 'Front'), field('back', 'Back')));
}

function render() {
  $('cards').replaceChildren(...deck.map(cardRow));
  updateControls();
}

let lastDialog = Promise.resolve();

// In-app replacement for confirm(). Requests made while the dialog is open wait their turn.
function ask(title, message, action) {
  lastDialog = lastDialog.then(() => new Promise((resolve) => {
    const dialog = $('confirm');
    $('confirm-title').textContent = title;
    $('confirm-message').textContent = message;
    $('confirm-ok').textContent = action;
    dialog.returnValue = ''; // Escape closes without setting a value
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.showModal();
  }));
  return lastDialog;
}

async function replaceDeck(cards) {
  const count = `${deck.length} card${deck.length === 1 ? '' : 's'}`;
  if (deck.length && !(await ask('Replace deck?', `Your current deck of ${count} will be replaced.`, 'Replace'))) return false;
  deck = cards;
  save();
  render();
  return true;
}

async function useCards(cards, notes = []) {
  if (!cards.length) {
    setStatus(['No cards found. See “How cards are made” for the patterns that work.', ...notes].join(' '), true);
  } else if (await replaceDeck(cards)) {
    const limit = cards.length === MAX_CARDS ? [`Stopped at the ${MAX_CARDS}-card limit.`] : [];
    setStatus([`Made ${cards.length} ${cards.length === 1 ? 'card. Check it' : 'cards. Check them'} before studying.`, ...limit, ...notes].join(' '));
  } else {
    setStatus('Kept your current deck.');
  }
}

async function handlePdf(file) {
  if (!file) return;
  controller?.abort();
  const current = (controller = new AbortController());
  const bar = $('progress');
  bar.removeAttribute('value');
  bar.hidden = $('cancel').hidden = false;
  setStatus(`Reading ${file.name}…`);
  try {
    const { pages, emptyPages, truncated } = await extractPdf(file, (n, count) => {
      if (current !== controller) return;
      bar.max = count;
      bar.value = n;
    }, current.signal);
    if (current !== controller || current.signal.aborted) return;
    if (emptyPages.length === pages.length) {
      setStatus('No readable text found. This looks like a scanned or image-only PDF. Run OCR on it first, or paste the text.', true);
      return;
    }
    const notes = [];
    if (emptyPages.length) {
      const shown = emptyPages.slice(0, 10).join(', ') + (emptyPages.length > 10 ? '…' : '');
      notes.push(`${emptyPages.length} page(s) had little or no text (possibly images): ${shown}.`);
    }
    if (truncated) notes.push(`Only the first ${pages.length} pages were read.`);
    bar.hidden = $('cancel').hidden = true;
    await useCards(generateCards(pages), notes);
  } catch (error) {
    if (current === controller && !current.signal.aborted) {
      setStatus(error.message || 'Could not read this PDF.', true);
    }
  } finally {
    if (current === controller) bar.hidden = $('cancel').hidden = true;
  }
}

function download(name, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  element('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showReview(active) {
  $('review').hidden = !active;
  $('source').hidden = $('deck').hidden = active;
}

function showCard() {
  const card = queue[0];
  const done = !card;
  $('review-progress').textContent = done
    ? `Finished: you got all ${total} cards.`
    : `${total - queue.length} of ${total} learned`;
  $('card-side').textContent = done ? '' : flipped ? 'Answer' : 'Question · select to flip';
  const text = done ? 'Well done!' : flipped ? card.back : card.front;
  $('card-text').textContent = text;
  $('card-text').classList.toggle('list', text.includes('\n'));
  $('card').dataset.side = !done && flipped ? 'back' : 'front';
  $('review-bar').max = total;
  $('review-bar').value = total - queue.length;
  $('card').disabled = $('again').disabled = $('got').disabled = done;
}

function startReview(shuffle = false) {
  queue = deck.filter((c) => c.front.trim() && c.back.trim());
  if (!queue.length) return setStatus('Add text to both sides of a card before reviewing.', true);
  if (shuffle) {
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
  }
  total = queue.length;
  flipped = false;
  showReview(true);
  showCard();
  $('card').focus();
}

function grade(known) {
  if (!queue.length) return;
  const card = queue.shift();
  if (!known) queue.push(card);
  flipped = false;
  showCard();
  (queue.length ? $('card') : $('shuffle')).focus();
}

function endReview() {
  showReview(false);
  $('review-start').focus();
}

$('file').addEventListener('change', (event) => {
  handlePdf(event.target.files[0]);
  event.target.value = '';
});
$('cancel').addEventListener('click', () => {
  controller?.abort();
  $('progress').hidden = $('cancel').hidden = true;
  setStatus('Cancelled.');
});

// Accept drops anywhere so that a missed drop does not navigate away to the file.
document.addEventListener('dragover', (event) => {
  event.preventDefault();
  $('drop').classList.add('over');
});
document.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) $('drop').classList.remove('over');
});
document.addEventListener('drop', (event) => {
  event.preventDefault();
  $('drop').classList.remove('over');
  if ($('review').hidden && !$('confirm').open) handlePdf(event.dataTransfer.files[0]);
});

$('from-text').addEventListener('click', () => {
  const text = $('paste').value;
  if (!text.trim()) return setStatus('Paste some text first.', true);
  useCards(generateCards(textToPages(text)));
});

$('add').addEventListener('click', () => {
  deck.push({ front: '', back: '', page: null });
  save();
  render();
  $('cards').lastElementChild.querySelector('textarea').focus();
});
$('clear').addEventListener('click', async () => {
  if (!(await ask('Delete all cards?', 'This removes your deck from this browser and cannot be undone.', 'Delete all'))) return;
  deck = [];
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* storage unavailable */ }
  render();
  setStatus('Deck deleted.');
  $('add').focus(); // the Delete all button is now disabled
});
$('export-csv').addEventListener('click', () => {
  download('flashcards.csv', 'text/csv;charset=utf-8', `\ufeff${toCsv(deck)}`);
});
$('export-json').addEventListener('click', () => {
  download('flashcards.json', 'application/json', JSON.stringify({ cards: deck }, null, 2));
});
$('import').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const cards = parseDeck(await file.text());
    if (!cards.length) throw new Error('This file does not contain any cards.');
    if (await replaceDeck(cards)) setStatus(`Opened ${cards.length} cards.`);
  } catch (error) {
    setStatus(error instanceof SyntaxError ? 'This is not a valid deck file.' : error.message, true);
  }
});

$('review-start').addEventListener('click', () => startReview());
$('shuffle').addEventListener('click', () => startReview(true));
$('review-end').addEventListener('click', endReview);
$('card').addEventListener('click', () => { flipped = !flipped; showCard(); });
$('again').addEventListener('click', () => grade(false));
$('got').addEventListener('click', () => grade(true));
document.addEventListener('keydown', (event) => {
  if ($('review').hidden || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.key === 'Escape') endReview();
  else if (event.key === '1') grade(false);
  else if (event.key === '2') grade(true);
  else if (event.key === ' ' && event.target === document.body && queue.length) {
    event.preventDefault(); // a focused button already handles Space itself
    $('card').click();
  }
});

try {
  deck = parseDeck(localStorage.getItem(STORAGE_KEY) || '[]');
} catch {
  setStatus('The saved deck could not be loaded.', true);
}
render();
