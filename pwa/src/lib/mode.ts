// Horu has two modes on the same data: Anime & Manga (watch, mark, read) and Learn (kanji, words, reviews).
// Each has its own tab bar; the mode button at the top left switches. The mode is kept per device. A page that
// belongs to one mode only (a link, a push) switches to that mode by itself; texts, the camera and settings
// are in both.

export type Mode = 'media' | 'learn';

const KEY = 'horu-mode';
const LAST = (m: Mode) => `horu-mode-last-${m}`;

export const HOME: Record<Mode, string> = { media: 'watch', learn: 'today' };

const MEDIA = new Set(['watch', 'inbox', 'history', 'manga', 'list']);
const LEARN = new Set(['today', 'kanji', 'words', 'progress', 'study', 'insights', 'practice']);

/** The mode a page belongs to; undefined for pages in both. */
export function modeOfPage(page: string): Mode | undefined {
  return MEDIA.has(page) ? 'media' : LEARN.has(page) ? 'learn' : undefined;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: the mode lasts until the app is closed
  }
}

let mode: Mode = read(KEY) === 'learn' ? 'learn' : 'media';

export const currentMode = (): Mode => mode;

/** Changes the mode; everything that shows it listens for 'horu-mode'. */
export function setMode(m: Mode): void {
  if (m === mode) return;
  mode = m;
  write(KEY, m);
  dispatchEvent(new Event('horu-mode'));
}

/** Remembers where you were in a mode, so switching back returns there. */
export const rememberPlace = (m: Mode, hash: string): void => write(LAST(m), hash);

/** Where switching to a mode goes: where you were last, else its first tab. */
export function placeOf(m: Mode): string {
  const last = read(LAST(m));
  const page = last?.replace(/^#\/?/, '').split('/')[0] ?? '';
  return last && (modeOfPage(page) === m || (page && !modeOfPage(page))) ? last : `#/${HOME[m]}`;
}

/** Old addresses of the Study tab, now tabs of their own in Learn. */
export function movedRoute(route: string[]): string | undefined {
  const [page, arg] = route;
  if (page === 'study') return arg === 'kanji' ? 'kanji' : arg === 'progress' ? 'progress' : arg === 'quiz' ? 'kanji/quiz' : 'today';
  if (page === 'insights') return 'progress';
  if (page === 'practice') return 'words';
  return undefined;
}
