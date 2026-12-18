import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, answerFor, boxFromInterval, daysFrom, intervalForBox, skillFromAnki } from '../../shared/ankiSkill.ts';
import { afterRound, dueDay, isDue, mergeSkill } from '../../shared/kanjiSkill.ts';

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (day, hour = 12) => Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);

test('box and interval map back and forth for every box', () => {
  for (let box = 1; box <= 8; box++) assert.equal(boxFromInterval(intervalForBox(box)), box);
  assert.equal(boxFromInterval(0), 1);
  assert.equal(boxFromInterval(2), 1);
  assert.equal(boxFromInterval(20), 2);
  assert.equal(boxFromInterval(21), 3); // Anki's mature card is the gold stamp
  assert.equal(boxFromInterval(1000), 8);
});

test('day arithmetic', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(daysFrom('2026-12-01', '2026-12-18'), 17);
});

test('a new card has no skill; a seeded one takes its seed', () => {
  assert.equal(skillFromAnki({ type: 0, queue: 0, interval: 0, due: 5 }, [], { right: 0, wrong: 0 }, undefined, dayOf), undefined);
  const s = skillFromAnki({ type: 2, queue: 2, interval: 21, due: 600 }, [], { right: 4, wrong: 1 }, { at: '2026-12-10', due: '2026-12-31' }, dayOf);
  assert.deepEqual(s, { box: 3, at: '2026-12-10', right: 4, wrong: 1, due: '2026-12-31' });
});

test('reviews give the last day, the counters and the due day; reschedule rows are ignored', () => {
  const reviews = [
    { id: ms('2026-12-01'), ease: 3, type: 0 },
    { id: ms('2026-12-02'), ease: 1, type: 1 },
    { id: ms('2026-12-05'), ease: 3, type: 1 },
    { id: ms('2026-12-20'), ease: 0, type: 4 }, // "set due date" row
  ];
  const s = skillFromAnki({ type: 2, queue: 2, interval: 8, due: 0 }, reviews, { right: 2, wrong: 0 }, undefined, dayOf);
  assert.deepEqual(s, { box: 2, at: '2026-12-05', right: 4, wrong: 1, due: '2026-12-13' });
});

test('learning and suspended cards', () => {
  const learning = skillFromAnki({ type: 1, queue: 1, interval: 0, due: ms('2026-12-18') / 1000 }, [{ id: ms('2026-12-18', 8), ease: 3, type: 0 }], { right: 0, wrong: 0 }, undefined, dayOf);
  assert.equal(learning.box, 1);
  assert.equal(learning.due, '2026-12-18');
  const suspended = skillFromAnki({ type: 2, queue: -1, interval: 40, due: 0 }, [{ id: ms('2026-12-01'), ease: 3, type: 1 }], { right: 0, wrong: 0 }, undefined, dayOf);
  assert.equal(suspended.box, 4);
  assert.equal(suspended.due, undefined);
});

test('answerFor: Again for a wrong round, Good for a right one, Easy for a jump, Hard for a repeat', () => {
  const before = { box: 2, at: '2026-12-10', right: 3, wrong: 1 };
  assert.equal(answerFor(before, { box: 1, at: '2026-12-18', right: 3, wrong: 2 }), 1);
  assert.equal(answerFor(before, { box: 3, at: '2026-12-18', right: 4, wrong: 1 }), 3);
  assert.equal(answerFor(before, { box: 4, at: '2026-12-18', right: 4, wrong: 1 }), 4);
  assert.equal(answerFor(before, { box: 2, at: '2026-12-18', right: 4, wrong: 1 }), 2);
  assert.equal(answerFor(before, before), undefined);
  assert.equal(answerFor(undefined, { box: 1, at: '2026-12-18', right: 1, wrong: 0 }), 3);
});

test('due from Anki decides when a review is asked', () => {
  const s = { box: 3, at: '2026-12-10', right: 5, wrong: 0, due: '2026-12-31' };
  assert.equal(isDue(s, '2026-12-17'), false); // Horu's own rule would say due (7 days)
  assert.equal(isDue(s, '2026-12-31'), true);
  assert.equal(dueDay(s), '2026-12-31');
  assert.equal(isDue({ box: 3, at: '2026-12-10', right: 5, wrong: 0 }, '2026-12-17'), true);
});

test('a round without a due day falls back to Horu\'s own waits until Anki answers', () => {
  const s = { box: 2, at: '2026-12-01', right: 3, wrong: 0, due: '2026-12-10' };
  const after = afterRound(s, true, '2026-12-12');
  assert.equal(after.due, undefined);
  assert.equal(after.box, 3);
});

test('merge: the later round wins, on a tie the card from Anki, then the higher box', () => {
  const horu = { 日: { box: 3, at: '2026-12-18', right: 5, wrong: 0 } };
  const anki = { 日: { box: 2, at: '2026-12-18', right: 5, wrong: 0, due: '2026-12-22' } };
  assert.deepEqual(mergeSkill(horu, anki)['日'], anki['日']);
  assert.deepEqual(mergeSkill(anki, horu)['日'], anki['日']);
  const older = { 日: { box: 6, at: '2026-12-01', right: 9, wrong: 0, due: '2027-01-01' } };
  assert.deepEqual(mergeSkill(horu, older)['日'], horu['日']); // Horu's round is later
  assert.equal(mergeSkill({ 月: { box: 1, at: '2026-12-01', right: 1, wrong: 0 } }, { 月: { box: 2, at: '2026-12-01', right: 1, wrong: 0 } })['月'].box, 2);
});

test('applyAnki: Anki wins a tie (a second review the same day), Horu keeps a later round', async () => {
  const { applyAnki } = await import('../../shared/ankiSkill.ts');
  const horu = { 日: { box: 2, at: '2026-12-18', right: 3, wrong: 0, due: '2026-12-22' }, 月: { box: 2, at: '2026-12-19', right: 3, wrong: 0 } };
  const anki = { 日: { box: 1, at: '2026-12-18', right: 3, wrong: 1, due: '2026-12-18' }, 月: { box: 5, at: '2026-12-18', right: 9, wrong: 0, due: '2027-01-30' }, 火: { box: 1, at: '2026-12-18', right: 1, wrong: 0, due: '2026-12-19' } };
  const out = applyAnki(horu, anki);
  assert.deepEqual(out['日'], anki['日']);
  assert.deepEqual(out['月'], horu['月']);
  assert.deepEqual(out['火'], anki['火']);
});
