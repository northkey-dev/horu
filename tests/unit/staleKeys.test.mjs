import test from 'node:test';
import assert from 'node:assert/strict';
import { withFreshKeys } from '../../server/src/manga/staleKeys.ts';

const BYPASS = 'Suwayomi: eu.kanade.tachiyomi.network.interceptor.CFClearance$CloudflareBypassException';

/** A source whose keys are out of date until the restart (helps: false = a real Cloudflare block). */
function setup({ helps = true, own = true } = {}) {
  const s = { stale: true, restarts: 0, calls: 0, clock: 0 };
  s.run = withFreshKeys({
    canRestart: () => own,
    now: () => s.clock,
    restart: async () => {
      s.restarts++;
      await new Promise((r) => setTimeout(r, 5));
      if (helps) s.stale = false;
    },
  });
  s.call = async () => {
    s.calls++;
    await new Promise((r) => setTimeout(r, 1));
    if (s.stale) throw new Error(BYPASS);
    return 'pages';
  };
  return s;
}

test('stale keys: one restart, then the call works', async () => {
  const s = setup();
  assert.equal(await s.run(s.call), 'pages');
  assert.deepEqual([s.restarts, s.calls], [1, 2]);
});

test('calls that fail together share one restart', async () => {
  const s = setup();
  assert.deepEqual(await Promise.all([s.run(s.call), s.run(s.call), s.run(s.call)]), ['pages', 'pages', 'pages']);
  assert.equal(s.restarts, 1);
});

test('a call cut off by the restart of another one is made again', async () => {
  const s = setup();
  let tries = 0;
  const download = async () => {
    if (++tries > 1) return 'image';
    await new Promise((r) => setTimeout(r, 3));
    throw new TypeError('terminated');
  };
  assert.deepEqual(await Promise.all([s.run(s.call), s.run(download)]), ['pages', 'image']);
  assert.equal(s.restarts, 1);
});

test('a real block: the error comes through, and no new restart within the hour', async () => {
  const s = setup({ helps: false });
  await assert.rejects(s.run(s.call), /CloudflareBypassException/);
  await assert.rejects(s.run(s.call), /CloudflareBypassException/);
  assert.equal(s.restarts, 1);
  s.clock = 3600_000;
  await assert.rejects(s.run(s.call), /CloudflareBypassException/);
  assert.equal(s.restarts, 2);
});

test('other errors, and a Suwayomi Horu did not start, are left alone', async () => {
  const s = setup();
  await assert.rejects(s.run(async () => { throw new Error('Page download failed: 404'); }), /404/);
  const other = setup({ own: false });
  await assert.rejects(other.run(other.call), /CloudflareBypassException/);
  assert.deepEqual([s.restarts, other.restarts, other.calls], [0, 0, 1]);
});
