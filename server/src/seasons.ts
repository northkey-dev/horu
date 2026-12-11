import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, getSettings, writeJsonAtomic } from './config.ts';
import { log } from './log.ts';
import { broadcast, hasDevices } from './reminder.ts';
import { sequelsOf } from '../../shared/anilist.ts';
import { getWatchlist, watchHistory } from './watchlist.ts';
import { markedItems } from '../../shared/watchlist.ts';
import { eventText, seasonEvents, type SeenSeason } from '../../shared/seasonWatch.ts';

// New-season alerts: every few hours, look up the sequels of the anime you watched in Horu (episodes played, or
// marked "Seen" in the List tab) and send a push when one is announced, gets a date or starts airing. No AniList
// account needed. The first run only records what exists.

const FILE = path.join(DATA_DIR, 'seasons.json');
const EVERY_MS = 6 * 3_600_000;
const MIN_WATCHED_S = 5 * 60; // a few minutes of playing counts as "watched"; a misclick does not

type Db = { baselined: boolean; seen: Record<string, SeenSeason> };

function load(): Db {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Db;
    if (d && typeof d.seen === 'object') return { baselined: Boolean(d.baselined), seen: d.seen };
  } catch {
    // first run
  }
  return { baselined: false, seen: {} };
}

async function check(): Promise<void> {
  if (!getSettings().seasonAlerts) return;
  const hour = new Date().getHours();
  const db = load();
  if (db.baselined && (hour < 8 || hour >= 22 || !hasDevices())) return; // no pushes at night; try again later

  const played = watchHistory().anime.filter((a) => a.anilistId && a.seconds >= MIN_WATCHED_S).map((a) => a.anilistId!);
  const seen = markedItems(getWatchlist(), 'seen').filter((m) => !m.off && m.media.type === 'ANIME').map((m) => m.media.id);
  const own = new Set([...played, ...seen]);
  const watched = [...own];
  if (!watched.length) return;
  const sequels = (await sequelsOf(watched)).filter((s) => !own.has(s.id)); // already watched: nothing to announce
  const { events, next } = seasonEvents(db.seen, sequels);

  if (!db.baselined) {
    writeJsonAtomic(FILE, { baselined: true, seen: next });
    log.info(`Season alerts: ${Object.keys(next).length} sequels of ${watched.length} anime recorded`);
    return;
  }
  if (!events.length) return writeJsonAtomic(FILE, { baselined: true, seen: next });

  const sent =
    events.length <= 3
      ? (await Promise.all(events.map((e) => broadcast({ title: e.parent, body: eventText(e), tag: `horu-season-${e.id}`, url: `#/list/title/${e.id}` })))).every(Boolean)
      : Boolean(await broadcast({ title: 'Horu', body: `${events.length} anime have season news: ${events.slice(0, 3).map((e) => e.parent).join(', ')} and more.`, tag: 'horu-season', url: '#/list' }));
  if (!sent) return; // nobody received it: keep the old state and try again next round
  writeJsonAtomic(FILE, { baselined: true, seen: next });
  log.info(`Season alerts sent: ${events.map((e) => `${e.kind} ${e.title}`).join('; ')}`);
}

let checking = false;

export function startSeasonWatch(): void {
  const run = () => {
    if (checking) return;
    checking = true;
    void check()
      .catch((e) => log.warn('Season alerts:', (e as Error).message))
      .finally(() => (checking = false));
  };
  setTimeout(run, 90_000).unref();
  setInterval(run, EVERY_MS).unref();
}
