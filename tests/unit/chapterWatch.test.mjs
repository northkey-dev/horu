import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterAlertText, chapterNews } from '../../shared/chapterWatch.ts';

const ch = (n, o = {}) => ({ id: n, name: `Ch. ${n}`, chapterNumber: n, sourceOrder: n, isRead: false, ...o });
const list = (upTo, readUpTo) => Array.from({ length: upTo }, (_, i) => ch(i + 1, { isRead: i + 1 <= readUpTo }));
const none = () => false;

test('chapterNews: caught up, a new chapter comes out: reported', () => {
  const l = list(143, 142);
  const r = chapterNews(l, l, 142, none);
  assert.deepEqual(r.fresh.map((c) => c.chapterNumber), [143]);
  assert.equal(r.newest, 143);
  assert.equal(r.caughtUp, false);
});

test('chapterNews: still catching up (50 of 180): chapter 181 stays quiet', () => {
  const l = list(181, 50);
  assert.equal(chapterNews(l, l, 180, none).fresh.length, 0);
});

test('chapterNews: first look only records', () => {
  const l = list(143, 143);
  const r = chapterNews(l, l, undefined, none);
  assert.equal(r.fresh.length, 0);
  assert.equal(r.newest, 143);
  assert.equal(r.caughtUp, true);
});

test('chapterNews: nothing new, nothing reported', () => {
  const l = list(142, 142);
  assert.equal(chapterNews(l, l, 142, none).fresh.length, 0);
});

test('chapterNews: read in Horu, or in a left-out twin entry, counts as read', () => {
  const l = list(143, 141);
  assert.deepEqual(chapterNews(l, l, 142, (c) => c.id === 142).fresh.map((c) => c.chapterNumber), [143]);
  const twin = { ...ch(142, { isRead: true }), id: 9142, scanlator: 'fans' };
  assert.equal(chapterNews([...l, twin], l, 142, none).fresh.length, 1);
});

test('chapterNews: two at once, both listed; volume bundles and unnumbered entries ignored', () => {
  const l = [...list(144, 142), ch(-1, { id: 999, name: 'Extra' })];
  const vol = ch(0, { id: 500, name: 'Ch. 0 - Volume 15', isRead: true });
  const r = chapterNews([...l, vol], l, 142, none);
  assert.deepEqual(r.fresh.map((c) => c.chapterNumber), [143, 144]);
});

test('chapterNews: half chapters count', () => {
  const l = [...list(142, 142), ch(142.5)];
  assert.deepEqual(chapterNews(l, l, 142, none).fresh.map((c) => c.chapterNumber), [142.5]);
});

test('chapterAlertText', () => {
  assert.equal(chapterAlertText(1, 'Ch. 143 - Title'), 'Ch. 143 - Title is ready to read.');
  assert.equal(chapterAlertText(2, 'Ch. 143'), '2 new chapters, starting with Ch. 143.');
});
