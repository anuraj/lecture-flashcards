import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCards, textToPages, toCsv, parseDeck } from './generator.js';
import { itemsToLines } from './pdf-text.js';

const fronts = (text) => generateCards(textToPages(text)).map((c) => c.front);

test('finds definitions and question/answer pairs', () => {
  assert.deepEqual(fronts([
    'Osmosis: the movement of water across a membrane.',
    'A mitochondrion is an organelle that produces ATP.',
    'Entropy refers to the amount of disorder in a system.',
    'The powerhouse process of a cell is called cellular respiration.',
    'Q: What carries oxygen in blood?',
    'A: Haemoglobin',
  ].join('\n')), [
    'Define: Osmosis',
    'What is a mitochondrion?',
    'Define: Entropy',
    'Define: cellular respiration',
    'What carries oxygen in blood?',
  ]);
});

test('ignores pronouns and labels', () => {
  assert.deepEqual(fronts('It is a very important idea in biology.\nNote: bring your lab coat on Monday.'), []);
});

test('turns a heading with bullets into one card and keeps negative numbers', () => {
  const [card] = generateCards(textToPages('Storage rules:\n- Keep samples cold\n- Freeze at\n-20 degrees'));
  assert.equal(card.front, 'What are the key points of “Storage rules”?');
  assert.equal(card.back, '• Keep samples cold\n• Freeze at');
});

test('drops running headers and records the page number', () => {
  const pages = [1, 2, 3].map((n) => [
    { text: 'Biology 101: Cells and their parts' },
    { text: `Term${'ABC'[n - 1]}: a distinct definition for this page` },
  ]);
  assert.deepEqual(generateCards(pages).map((c) => [c.front, c.page]),
    [['Define: TermA', 1], ['Define: TermB', 2], ['Define: TermC', 3]]);
});

test('groups PDF text items into lines and paragraph breaks', () => {
  const item = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y], height: 10, width: str.length * 5 });
  assert.deepEqual(
    itemsToLines([item('Cell', 0, 700), item('wall', 30, 700), item('Next', 0, 688), item('Later', 0, 600)])
      .map((l) => l.text),
    ['Cell wall', 'Next', '', 'Later']);
});

test('CSV escapes quotes and neutralises formulas', () => {
  assert.equal(toCsv([{ front: '=1+1', back: 'say "hi"' }]), '"\'=1+1","say ""hi"""');
});

test('deck import rejects non-decks and drops malformed cards', () => {
  assert.throws(() => parseDeck('{"x":1}'), /does not contain/);
  assert.deepEqual(parseDeck('[{"front":"a","back":"b"},{"front":1}]'), [{ front: 'a', back: 'b', page: null }]);
});
