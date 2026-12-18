import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortWords, wordScore } from '../../shared/wordOrder.ts';

const kanji = { 日: [5, 10, 4], 本: [5, 20, 5], 鬱: [0, 2500, 29], 食: [5, 300, 9] };

test('a real frequency beats the stand-in, whatever the stand-in says', () => {
  assert.ok(wordScore('鬱', kanji, { rank: 90000 }) < wordScore('日本', kanji));
  assert.equal(wordScore('日本', kanji, { rank: 120 }), 120);
});

test('without a frequency, common kanji come before rare ones and uncommon words later', () => {
  assert.ok(wordScore('日本', kanji) < wordScore('食べる', kanji));
  assert.ok(wordScore('食べる', kanji) < wordScore('鬱', kanji));
  assert.ok(wordScore('日本', kanji, { common: false }) > wordScore('日本', kanji, { common: true }));
  assert.ok(wordScore('日本', kanji, { common: false }) > wordScore('食べる', kanji, { common: true }));
  // a kanji that is on no list counts as rare, not as missing
  assert.ok(wordScore('謎', kanji) > wordScore('日本', kanji));
});

test('sortWords is stable', () => {
  const out = sortWords(['b', 'a', 'c', 'd'], (w) => (w === 'a' ? 0 : 1));
  assert.deepEqual(out, ['a', 'b', 'c', 'd']);
});

test('counters and endings wait for the words that stand alone', () => {
  assert.ok(wordScore('～日', kanji) > wordScore('食べる', kanji));
  assert.ok(wordScore('～本', kanji) > wordScore('日本', kanji));
});
