import test from 'node:test';
import assert from 'node:assert/strict';
import { eventText, seasonEvents, whenText } from '../../shared/seasonWatch.ts';

const seq = (o) => ({ id: 2, parentId: 1, parentTitle: 'Show', title: 'Show 2', format: 'TV', genres: [], type: 'ANIME', ...o });

test('seasonEvents: silent until a concrete date, then date, then started', () => {
  let r = seasonEvents({}, [seq({ status: 'NOT_YET_RELEASED' })]);
  assert.equal(r.events.length, 0); // announced, no date
  r = seasonEvents(r.next, [seq({ status: 'NOT_YET_RELEASED', start: '2027-00-00' })]);
  assert.equal(r.events.length, 0); // only the year
  r = seasonEvents(r.next, [seq({ status: 'NOT_YET_RELEASED', start: '2027-01-00' })]);
  assert.equal(r.events.length, 0); // no day yet
  r = seasonEvents(r.next, [seq({ status: 'NOT_YET_RELEASED', start: '2027-01-04' })]);
  assert.equal(r.events[0].kind, 'date');
  r = seasonEvents(r.next, [seq({ status: 'NOT_YET_RELEASED', start: '2027-01-04' })]);
  assert.equal(r.events.length, 0); // unchanged
  r = seasonEvents(r.next, [seq({ status: 'NOT_YET_RELEASED', start: '2027-01-11' })]);
  assert.equal(r.events[0].kind, 'date'); // moved
  r = seasonEvents(r.next, [seq({ status: 'RELEASING', start: '2027-01-11' })]);
  assert.equal(r.events[0].kind, 'started');
});

test('seasonEvents: a new sequel that is already dated or already airing is reported at once', () => {
  assert.equal(seasonEvents({}, [seq({ status: 'NOT_YET_RELEASED', start: '2027-04-05' })]).events[0].kind, 'date');
  assert.equal(seasonEvents({}, [seq({ status: 'RELEASING', start: '2026-10-05' })]).events[0].kind, 'started');
});

test('seasonEvents: specials and cancelled are ignored, others keep their state', () => {
  const r = seasonEvents({ 9: { status: 'FINISHED' } }, [seq({ format: 'SPECIAL', status: 'NOT_YET_RELEASED' }), seq({ id: 3, status: 'CANCELLED' })]);
  assert.equal(r.events.length, 0);
  assert.deepEqual(r.next, { 9: { status: 'FINISHED' } });
});

test('texts', () => {
  assert.equal(whenText('2027-01-04'), '4 Jan 2027');
  assert.equal(whenText('2027-03-00'), 'Mar 2027');
  assert.equal(whenText('2027-00-00'), '2027');
  assert.equal(eventText({ id: 2, kind: 'date', title: 'Show 2', parent: 'Show', start: '2027-01-04' }), 'Release date set: Show 2 starts 4 Jan 2027.');
  assert.equal(eventText({ id: 2, kind: 'started', title: 'Show 2', parent: 'Show' }), 'Now airing: Show 2.');
});

test('releaseLine: an unreleased title shows its start date', async () => {
  const { releaseLine } = await import('../../shared/anilist.ts');
  assert.deepEqual(releaseLine({ type: 'ANIME', status: 'NOT_YET_RELEASED', format: 'TV', episodes: 12, start: '2027-01-04' }), { status: 'Not out yet', count: 'Starts 4 Jan 2027 · 12 episodes planned' });
  assert.equal(releaseLine({ type: 'ANIME', status: 'NOT_YET_RELEASED', format: 'MOVIE' }).count, undefined);
  assert.equal(releaseLine({ type: 'ANIME', status: 'FINISHED', format: 'TV', episodes: 12, start: '2020-01-01' }).count, '12 episodes');
});
