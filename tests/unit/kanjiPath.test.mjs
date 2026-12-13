import test from 'node:test';
import assert from 'node:assert/strict';
import { jlptProgress, nextNew, pathOrder, wordsWith } from '../../shared/kanjiPath.ts';
import { checkStroke, resample, whichStroke } from '../../shared/strokeCheck.ts';

// [jlpt, freq, strokes]
const levels = { 一: [5, 2, 1], 末: [3, 400, 5], 未: [3, 300, 5], 右: [5, 600, 5], 丙: [0, 0, 5], 乙: [1, 900, 1] };
const dic = { 一: { grade: 1 }, 末: { grade: 4 }, 未: { grade: 4 }, 右: { grade: 1 }, 丙: { grade: 8 }, 乙: { grade: 8 } };
const all = Object.keys(levels);

test('easy path: N5 first, then by JLPT level, most frequent first, unlisted kanji last', () => {
  assert.deepEqual(pathOrder({ kind: 'easy' }, all, levels, dic), ['一', '右', '未', '末', '乙', '丙']);
});

test('jlpt, grade and anime paths', () => {
  assert.deepEqual(pathOrder({ kind: 'jlpt', level: 3 }, all, levels, dic), ['未', '末']);
  assert.deepEqual(pathOrder({ kind: 'grade', grade: 8 }, all, levels, dic), ['乙', '丙']);
  assert.deepEqual(pathOrder({ kind: 'anime' }, all, levels, dic, ['末', '鬱', '一']), ['末', '一']);
});

test('nextNew skips stamped kanji; lost stamps come back; progress per level', () => {
  const skill = { 一: { box: 1, at: 'd', right: 1, wrong: 0 }, 右: { box: 0, at: 'd', right: 1, wrong: 1 } };
  const order = pathOrder({ kind: 'easy' }, all, levels, dic);
  assert.deepEqual(nextNew(order, skill, 2), ['右', '未']);
  const p = jlptProgress(all, levels, skill);
  assert.deepEqual(p.find((x) => x.level === 5), { level: 5, done: 1, total: 2 });
  assert.deepEqual(p.find((x) => x.level === 2), { level: 2, done: 0, total: 0 });
});

test('wordsWith: easiest level first, then shortest', () => {
  const words = [
    ['木曜日', 'もくようび', 'Thursday', 5],
    ['大木', 'たいぼく', 'big tree', 3],
    ['木', 'き', 'tree', 5],
    ['日', 'ひ', 'day', 5],
  ];
  assert.deepEqual(wordsWith('木', words).map((w) => w[0]), ['木', '木曜日', '大木']);
});

const line = (x0, y0, x1, y1, n = 10) => Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * i) / (n - 1), y0 + ((y1 - y0) * i) / (n - 1)]);

test('strokes: right, reversed, off, short', () => {
  const across = line(20, 40, 90, 38);
  assert.equal(resample(across, 24).length, 24);
  assert.equal(checkStroke(line(22, 43, 87, 41, 30), across), 'ok');
  assert.equal(checkStroke(line(88, 40, 21, 41, 30), across), 'reversed');
  assert.equal(checkStroke(line(20, 80, 90, 80), across), 'off');
  assert.equal(checkStroke(line(20, 40, 35, 40), across), 'short');
  const down = line(54, 10, 54, 98);
  assert.equal(whichStroke(line(55, 12, 53, 95), [across, down], 0), 1);
  assert.equal(whichStroke(line(5, 5, 6, 100), [across, down], 0), -1);
});

import { afterGrade, meaningChoices, statusForBox, toCheck, wordOrder } from '../../shared/wordSkill.ts';

test('word grades: Again drops, Hard restarts the wait, Good climbs when due, Easy two boxes', () => {
  let s = afterGrade(undefined, 'good', '2026-12-01');
  assert.equal(s.box, 1);
  assert.equal(afterGrade(undefined, 'easy', '2026-12-01').box, 2);
  assert.equal(afterGrade(undefined, 'hard', '2026-12-01').box, 1);
  assert.equal(afterGrade(s, 'good', '2026-12-01').box, 1, 'not due yet');
  s = afterGrade(s, 'good', '2026-12-02');
  assert.equal(s.box, 2);
  assert.equal(afterGrade(s, 'again', '2026-12-03').box, 1);
  assert.equal(afterGrade(s, 'hard', '2026-12-03').at, '2026-12-03');
  assert.deepEqual([0, 1, 2, 3, 4, 7].map(statusForBox), [0, 1, 2, 3, 4, 4]);
});

test('word order: a JLPT level in list order; with my kanji needs every kanji stamped', () => {
  const words = [
    ['木曜日', 'もくようび', 'Thursday', 5],
    ['大木', 'たいぼく', 'big tree', 3],
    ['木', 'き', 'tree', 5],
    ['ああ', 'ああ', 'Ah!', 5],
    ['木', 'もく', 'wood', 5],
  ];
  const stamped = { 木: { box: 1, at: 'd', right: 1, wrong: 0 }, 大: { box: 2, at: 'd', right: 2, wrong: 0 } };
  assert.deepEqual(wordOrder({ kind: 'jlpt', level: 5 }, words, (w) => w === 'ああ', {}).map((w) => w[0]), ['木曜日', '木']);
  assert.deepEqual(wordOrder({ kind: 'kanji' }, words, () => false, stamped).map((w) => w[0]), ['木', '大木']);
  const choices = meaningChoices(words[0], words, () => 0.4);
  assert.equal(choices.length, 4);
  assert.ok(choices.includes('Thursday'));
});

test('N5/N4 check: missed words come first, also into a harder level; checked words are not asked again', () => {
  const words = [
    ['会う', 'あう', 'to meet', 5],
    ['青', 'あお', 'blue', 5],
    ['赤', 'あか', 'red', 5],
    ['空港', 'くうこう', 'airport', 4],
    ['赤', 'せき', 'red (on)', 5],
  ];
  const missed = (w) => w === '赤';
  assert.deepEqual(wordOrder({ kind: 'jlpt', level: 5 }, words, () => false, {}, missed).map((w) => w[0]), ['赤', '会う', '青']);
  assert.deepEqual(wordOrder({ kind: 'jlpt', level: 4 }, words, () => false, {}, missed).map((w) => w[0]), ['赤', '空港']);
  assert.deepEqual(toCheck(5, words, (w) => w === '会う').map((w) => w[0]), ['青', '赤']);
});

import { kanjiOfWords } from '../../shared/kanjiPath.ts';

test('my words path: kanji of the words, the one in most words first', () => {
  assert.deepEqual(kanjiOfWords(['朝', '毎朝', '毎日', '朝ご飯', 'ああ']), ['朝', '毎', '日', '飯']);
  assert.deepEqual(pathOrder({ kind: 'words' }, ['日', '朝', '毎'], {}, {}, ['朝', '毎', '飯']), ['朝', '毎']);
});
