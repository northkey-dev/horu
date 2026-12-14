import { getSettings } from '../config.ts';
import { log } from '../log.ts';
import { broadcast, hasDevices } from '../reminder.ts';
import { chapterAlertText } from '../../../shared/chapterWatch.ts';
import * as lib from './library.ts';

// New-chapter alerts (shared/chapterWatch.ts decides which chapters): the push goes once the first new chapter is
// prepared, so tapping it opens the chapter ready to read. Waits through the night like the season alerts.

const GIVE_UP_MS = 3 * 86400_000; // a chapter that cannot be prepared for days: no late push

let sending = false;

export async function sendChapterAlerts(): Promise<void> {
  if (sending) return;
  sending = true;
  try {
    const waiting = lib.listManga().filter((m) => m.chapterAlert);
    if (!waiting.length) return;
    const drop = (key: string) => lib.updateManga(key, { chapterAlert: undefined });
    if (!getSettings().chapterAlerts) return waiting.forEach((m) => drop(m.key));
    const hour = new Date().getHours();
    const quiet = hour < 8 || hour >= 22 || !hasDevices();
    for (const m of waiting) {
      const alert = m.chapterAlert!;
      const unread = alert.keys.filter((k) => !lib.getChapter(k)?.readAt);
      const first = unread[0] ? lib.getChapter(unread[0]) : undefined;
      if (!unread.length || m.status !== 'reading' || first?.status === 'cancelled' || Date.now() - Date.parse(alert.since) > GIVE_UP_MS) {
        drop(m.key);
        continue;
      }
      if (quiet || first?.status !== 'ready') continue;
      const sent = await broadcast({ title: m.title, body: chapterAlertText(unread.length, first.name), tag: `horu-chapter-${m.key}`, url: `#/manga/read/${first.key}` });
      if (!sent) continue; // nobody received it: try again with the next sync
      drop(m.key);
      log.info(`Chapter alert sent: ${m.title} / ${first.name}${unread.length > 1 ? ` (+${unread.length - 1})` : ''}`);
    }
  } finally {
    sending = false;
  }
}
