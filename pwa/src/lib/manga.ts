// Manga client: server API + offline storage (Cache Storage + localStorage) so
// prepared chapters can be read without the laptop.

import type { EpisodeInsight } from './api.ts';
import type { Printed } from '../../../shared/readings.ts';
import { laptopBase, laptopUrl } from './laptop.ts';
import { friendlyMangaError } from '../../../shared/mangaErrors.ts';

/** Japanese manga are for learning; English ones are only read (no text recognition, no stats). */
export type MangaLang = 'ja' | 'en';

export type LibraryManga = {
  key: string;
  /** Not set = Japanese */
  lang?: MangaLang;
  title: string;
  source: string;
  status: 'reading' | 'paused';
  hasThumb: boolean;
  description?: string;
  chapterKey?: string;
  page?: number;
  lastReadAt?: string;
  /** The text turned out to be Chinese: the laptop stopped preparing chapters */
  notJapanese?: boolean;
  ready: number;
  preparing: number;
  failed: number;
  /** The other edition (Japanese ↔ English), paired through AniList or by hand */
  pair?: string;
};

export type PreparedChapter = {
  key: string;
  mangaKey: string;
  name: string;
  order: number;
  status: 'queued' | 'downloading' | 'ocr' | 'ready' | 'error' | 'paused' | 'cancelled';
  error?: string;
  pageCount: number;
  pagesDone: number;
  preparedAt?: string;
  /** The laptop reads the text again; the chapter stays readable */
  rereading?: boolean;
  /** Pages read so far; not set while the chapter waits for its turn */
  rereadPages?: number;
  readAt?: string;
  chinese?: boolean;
};

export type PageBlock = { readings?: Printed[]; box: [number, number, number, number]; vertical: boolean; text: string; framed?: boolean };
export type ChapterData = {
  key: string;
  mangaKey: string;
  mangaTitle: string;
  name: string;
  order: number;
  pages: { file: string; w: number; h: number; blocks: PageBlock[] }[];
};

export type Extension = { pkgName: string; name: string; lang: string; isInstalled: boolean; hasUpdate: boolean; iconUrl: string; isNsfw?: boolean };
export type Source = { id: string; name: string; lang: string; displayName: string; iconUrl: string };
export type RemoteManga = { id: number; title: string; thumbnailUrl: string | null; inLibrary: boolean };
export type RemoteChapter = {
  id: number;
  key: string;
  name: string;
  chapterNumber: number;
  isRead: boolean;
  pageCount: number;
  prepared?: PreparedChapter;
};

type OfflineEntry = { key: string; mangaKey: string; name: string; order: number; preparedAt?: string; files: string[]; cachedAt: string; finishedAt?: string; pinned?: boolean };

const CACHE = 'horu-manga';
const INDEX_KEY = 'horu-offline-chapters';
const LIBRARY_KEY = 'horu-manga-library';
const PENDING_KEY = 'horu-pending';

// ---- tiny storage helpers (storage can be unavailable in private mode) ----

function readJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') as T;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota or private mode
  }
}

// A switched-off laptop behind Tailscale never answers instead of refusing. Generous, because
// the first source search starts Suwayomi (Java), which takes a while.
const LAPTOP_WAIT = 90_000;

async function get<T>(path: string): Promise<T> {
  const res = await fetch(laptopUrl(path), { credentials: 'same-origin', signal: AbortSignal.timeout(LAPTOP_WAIT) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ? friendlyMangaError(data.error) : `HTTP ${res.status}`);
  return data as T;
}

// Over a weak link (laptop on the phone's hotspot, Tailscale through a relay) a page request can stall
// without ever failing. One that gets no data for this long is dropped and asked again.
const PAGE_STALL = 15_000;
const PAGE_TRIES = 4;

/** The laptop answered a page request with an error status (not worth asking again). */
export class PageStatusError extends Error {}

/** A page image as a blob: stalled requests are cut and tried again, up to PAGE_TRIES times. */
export async function fetchPage(url: string, signal?: AbortSignal): Promise<Blob> {
  for (let attempt = 1; ; attempt++) {
    signal?.throwIfAborted();
    const ctl = new AbortController();
    const cut = () => ctl.abort();
    signal?.addEventListener('abort', cut, { once: true });
    let timer = setTimeout(cut, PAGE_STALL);
    const moving = () => {
      clearTimeout(timer);
      timer = setTimeout(cut, PAGE_STALL);
    };
    try {
      const res = await fetch(url, { credentials: 'same-origin', signal: ctl.signal });
      if (!res.ok) throw new PageStatusError(`HTTP ${res.status}`);
      const type = res.headers.get('Content-Type') ?? 'image/jpeg';
      if (!res.body) return new Blob([await res.arrayBuffer()], { type });
      const reader = res.body.getReader();
      const parts: BlobPart[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        moving();
      }
      return new Blob(parts, { type });
    } catch (e) {
      if (signal?.aborted || e instanceof PageStatusError) throw e;
      if (attempt >= PAGE_TRIES) throw new Error('The connection to the laptop keeps stalling (weak network). Try again; pages loaded so far stay.');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cut);
    }
  }
}

/** An error from a laptop call in words for the reader of the screen. */
export function describeError(e: unknown): string {
  const err = e as Error;
  if (err.name === 'TimeoutError') return 'The laptop took too long to answer. The source may be slow or blocked; try again.';
  if (err instanceof TypeError) return 'The laptop cannot be reached.';
  return err.message;
}
async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(laptopUrl(path), {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(LAPTOP_WAIT),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ? friendlyMangaError(data.error) : `HTTP ${res.status}`);
  return data as T;
}

export const mangaApi = {
  status: () => get<{ suwayomiInstalled: boolean; ocrAvailable: boolean }>('/api/manga/status'),
  extensions: (lang: MangaLang) => get<Extension[]>(`/api/manga/extensions?lang=${lang}`),
  setExtension: (pkg: string, install: boolean) => send('POST', `/api/manga/extensions/${encodeURIComponent(pkg)}`, { install }),
  sources: (lang: MangaLang) => get<Source[]>(`/api/manga/sources?lang=${lang}`),
  search: (source: string, q: string, page = 1) =>
    get<{ mangas: RemoteManga[]; hasNextPage: boolean }>(`/api/manga/search?source=${source}&q=${encodeURIComponent(q)}&page=${page}`),
  remote: (id: number, refresh = false) =>
    get<{ manga: RemoteManga & { key: string; description: string | null; author: string | null; active?: LibraryManga }; chapters: RemoteChapter[]; volumes?: RemoteChapter[] }>(
      `/api/manga/remote/${id}${refresh ? '?refresh=1' : ''}`,
    ),
  library: async () => {
    const lib = await get<LibraryManga[]>('/api/manga/library');
    writeJson(LIBRARY_KEY, lib);
    return lib;
  },
  cachedLibrary: () => readJson<LibraryManga[]>(LIBRARY_KEY, []),
  /** `lang`: the side it is added from, for sources that carry several languages */
  /** `startAt`: a chapter number to carry on from (read elsewhere up to there) */
  addToLibrary: (mangaId: number, chapterKey?: string, lang: MangaLang = mangaSide(), startAt?: number) =>
    send<LibraryManga>('POST', '/api/manga/library', { mangaId, chapterKey, lang, startAt }),
  /** Your place in a manga of the library: chapter number. The chapters before count as read in the source, not for XP. */
  setPlace: (key: string, chapter: number) => send<LibraryManga>('POST', `/api/manga/library/${key}/place`, { chapter }),
  setStatus: (key: string, status: 'reading' | 'paused') => send<LibraryManga>('PATCH', `/api/manga/library/${key}`, { status }),
  /** Pairs the Japanese and the English edition by hand (null: none) */
  setPair: (key: string, pair: string | null) => send<LibraryManga>('PATCH', `/api/manga/library/${key}`, { pair }),
  /** The matching chapter of the other edition; fetched on the laptop when it is not there yet */
  pairChapter: (key: string) => send<{ manga?: { key: string; title: string }; chapter?: PreparedChapter; missing?: boolean }>('POST', `/api/manga/chapters/${key}/pair`),
  /** Moves a manga to the other side (Japanese with text recognition, or English, only read) */
  setLang: (key: string, lang: MangaLang) => send<LibraryManga>('PATCH', `/api/manga/library/${key}`, { lang }),
  remove: (key: string) => send('DELETE', `/api/manga/library/${key}`),
  chapterInsight: (key: string) => get<EpisodeInsight>(`/api/manga/chapters/${key}/insight`),
  chapters: (key: string) => get<PreparedChapter[]>(`/api/manga/library/${key}/chapters`),
  prepare: (key: string, mangaKey: string, name: string, order: number) =>
    send<PreparedChapter>('POST', `/api/manga/chapters/${key}/prepare`, { mangaKey, name, order }),
  chapter: (key: string) => get<{ chapter: PreparedChapter; data?: ChapterData }>(`/api/manga/chapters/${key}`),
  /** pause keeps the pages so far; cancel removes them (on a ready chapter: deletes it, also from this phone) */
  stopChapter: async (key: string, how: 'pause' | 'cancel') => {
    const c = await send<PreparedChapter>('POST', `/api/manga/chapters/${key}/${how}`);
    if (how === 'cancel') await removeOfflineChapter(key);
    return c;
  },
  markRead: (key: string, read: boolean) => send<PreparedChapter>('POST', `/api/manga/chapters/${key}/read`, { read }),
  storage: () => get<{ bytes: number; chapters: number; readBytes: number; readChapters: number }>('/api/manga/storage'),
  /** Deletes all read chapters on the laptop and the phone's copies of them; returns the bytes freed on the laptop. */
  freeReadChapters: async () => {
    const { keys, freed } = await send<{ keys: string[]; freed: number }>('POST', '/api/manga/cleanup');
    const index = offlineIndex();
    for (const key of Object.keys(index)) if (keys.includes(key) || index[key].finishedAt) await removeOfflineChapter(key);
    return freed;
  },
  resumeChapter: (key: string) => send<PreparedChapter>('POST', `/api/manga/chapters/${key}/resume`),
  rereadChapter: (key: string) => send<PreparedChapter>('POST', `/api/manga/chapters/${key}/reread`),
  /** Reads a speech bubble again inside a new frame (page pixels). Needs the laptop; a copy saved on this phone gets the new text too. */
  readFrame: async (key: string, page: number, block: number, box: PageBlock['box']) => {
    const fixed = await send<PageBlock>('POST', `/api/manga/chapters/${key}/pages/${page}/blocks/${block}/frame`, { box });
    await saveBlockOffline(key, page, block, fixed);
    return fixed;
  },
  /** Adds a speech bubble the text recognition missed, read in a frame (page pixels); it goes after the others. */
  addFrame: async (key: string, page: number, box: PageBlock['box']) => {
    const added = await send<{ block: PageBlock; index: number }>('POST', `/api/manga/chapters/${key}/pages/${page}/blocks`, { box });
    await saveBlockOffline(key, page, added.index, added.block);
    return added;
  },
  rereadManga: (key: string) => send<PreparedChapter[]>('POST', `/api/manga/library/${key}/reread`),
  pauseDownloads: (mangaKey: string, pause: boolean) => send<PreparedChapter[]>('POST', `/api/manga/library/${mangaKey}/downloads`, { pause }),
  serverSearch: (q: string) => get<{ id: string; name: string; books?: number }[]>(`/api/manga/server/search?q=${encodeURIComponent(q)}`),
  serverBooks: (id: string) => get<{ id: string; name: string }[]>(`/api/manga/server/series/${encodeURIComponent(id)}`),
  serverImport: (seriesId: string, seriesName: string, bookId: string, bookName: string, lang: MangaLang) =>
    send<LibraryManga>('POST', '/api/manga/server/import', { seriesId, seriesName, bookId, bookName, lang }),
  importFile: async (file: File, lang: MangaLang) => {
    const res = await fetch(laptopUrl('/api/manga/import'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'x-filename': encodeURIComponent(file.name), 'x-lang': lang, 'Content-Type': 'application/octet-stream' },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
    return data as LibraryManga;
  },
};

// ---- Japanese or English: the side of the Manga screen, remembered on this phone ----

const SIDE_KEY = 'horu-manga-lang';

export function mangaSide(): MangaLang {
  try {
    return localStorage.getItem(SIDE_KEY) === 'en' ? 'en' : 'ja';
  } catch {
    return 'ja';
  }
}

export function setMangaSide(lang: MangaLang): void {
  try {
    localStorage.setItem(SIDE_KEY, lang);
  } catch {
    // private mode: back to Japanese next time
  }
}

export const langOf = (m?: { lang?: MangaLang }): MangaLang => m?.lang ?? 'ja';

/** The language of a manga by its key, from the library this phone knows (also offline). */
export const mangaLangByKey = (mangaKey: string): MangaLang => langOf(mangaApi.cachedLibrary().find((m) => m.key === mangaKey));

// How many pages the English edition is ahead (+) or behind (-) the Japanese one, per manga: credit pages and
// colour pages are not always in both.
const SHIFT_KEY = 'horu-en-shift';
export const enShift = (mangaKey: string): number => readJson<Record<string, number>>(SHIFT_KEY, {})[mangaKey] ?? 0;
export function setEnShift(mangaKey: string, shift: number): void {
  writeJson(SHIFT_KEY, { ...readJson<Record<string, number>>(SHIFT_KEY, {}), [mangaKey]: shift });
}

export const fileUrl = (chapterKey: string, file: string) => `${laptopBase() ?? ''}/api/manga/files/${chapterKey}/${file}`;
export const thumbUrl = (mangaKey: string) => `${laptopBase() ?? ''}/api/manga/thumb/${mangaKey}`;
export const remoteThumbUrl = (id: number) => `${laptopBase() ?? ''}/api/manga/remote/${id}/thumb`;

// ---- offline chapters ----

export function offlineIndex(): Record<string, OfflineEntry> {
  return readJson<Record<string, OfflineEntry>>(INDEX_KEY, {});
}

export function offlineChaptersOf(mangaKey: string): OfflineEntry[] {
  return Object.values(offlineIndex())
    .filter((c) => c.mangaKey === mangaKey)
    .sort((a, b) => a.order - b.order);
}

/** Cache Storage exists (it needs https, which the hosted app and the Tailscale address have). */
export const canCache = () => typeof caches !== 'undefined';

/** Chapter data from the offline cache, falling back to the laptop. */
export async function loadChapter(key: string): Promise<ChapterData> {
  if (canCache()) {
    const hit = await (await caches.open(CACHE)).match(`/offline/chapter/${key}.json`);
    if (hit) return hit.json();
  }
  const { chapter, data } = await mangaApi.chapter(key);
  if (!data)
    throw new Error(
      chapter.status === 'error' ? chapter.error ?? 'Failed' : chapter.status === 'cancelled' ? 'This chapter was deleted. Download it again from the chapter list.' : 'Chapter is still being prepared',
    );
  return data;
}

async function saveBlockOffline(key: string, page: number, block: number, fixed: PageBlock): Promise<void> {
  if (!canCache()) return;
  const cache = await caches.open(CACHE);
  const url = `/offline/chapter/${key}.json`;
  const data = (await (await cache.match(url))?.json()) as ChapterData | undefined;
  // A new bubble comes right after the last one.
  if (!data?.pages[page] || block > data.pages[page].blocks.length) return;
  data.pages[page].blocks[block] = fixed;
  await cache.put(url, new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
}

export type SyncProgress = { done: number; total: number; current?: string };

/**
 * Downloads every prepared chapter of the manga being read into Cache Storage
 * and drops chapters the laptop no longer offers (read long ago / paused). `signal` stops it between
 * pages; chapters saved so far stay and the next sync carries on with the rest.
 */
export async function syncOffline(onProgress?: (p: SyncProgress) => void, keepReadDays = 3, signal?: AbortSignal): Promise<{ added: number; removed: number }> {
  if (!canCache()) throw new Error('Offline storage needs the https (Tailscale) address.');
  await flushPending();
  const manifest = await get<(Omit<OfflineEntry, 'cachedAt'> & { files: string[] })[]>('/api/manga/offline');
  await mangaApi.library().catch(() => undefined);
  const cache = await caches.open(CACHE);
  // Far behind your place goes first, so the new chapters have room.
  let removed = 0;
  for (const m of new Set(Object.values(offlineIndex()).map((c) => c.mangaKey))) removed += await trimBehind(m, cache);
  const index = offlineIndex();
  const wanted = new Set(manifest.map((c) => c.key));
  for (const entry of Object.values(index)) {
    const finishedLongAgo = entry.finishedAt && Date.now() - Date.parse(entry.finishedAt) > keepReadDays * 86400_000;
    // Chapters saved by hand stay until they are removed by hand.
    if (!entry.pinned && (!wanted.has(entry.key) || finishedLongAgo)) {
      await removeOffline(cache, entry);
      delete index[entry.key];
      removed++;
    }
  }
  const todo = manifest.filter((c) => !index[c.key] || index[c.key].preparedAt !== c.preparedAt);
  const total = todo.reduce((n, c) => n + c.files.length + 1, 0);
  let done = 0;
  for (const c of todo) {
    onProgress?.({ done, total, current: c.name });
    signal?.throwIfAborted();
    const saved = await cacheChapter(cache, c, () => {
      done++;
      onProgress?.({ done, total, current: c.name });
    }, signal);
    if (!saved) continue;
    index[c.key] = { ...c, cachedAt: new Date().toISOString(), finishedAt: index[c.key]?.finishedAt, pinned: index[c.key]?.pinned };
    writeJson(INDEX_KEY, index);
  }
  for (const m of mangaApi.cachedLibrary()) {
    const url = thumbUrl(m.key);
    if (m.hasThumb && !(await cache.match(url))) {
      const res = await fetch(url, { credentials: 'same-origin', signal: AbortSignal.timeout(LAPTOP_WAIT) }).catch(() => undefined);
      if (res?.ok) await cache.put(url, res);
    }
  }
  writeJson(INDEX_KEY, index);
  onProgress?.({ done: total, total });
  return { added: todo.length, removed };
}

/** Pages and text of one chapter into Cache Storage; false when the laptop has no prepared data for it. */
async function cacheChapter(cache: Cache, c: { key: string; files: string[] }, tick: () => void, signal?: AbortSignal): Promise<boolean> {
  const data = await get<{ data?: ChapterData }>(`/api/manga/chapters/${c.key}`);
  if (!data.data) return false;
  for (const file of c.files) {
    signal?.throwIfAborted();
    const url = fileUrl(c.key, file);
    if (!(await cache.match(url))) {
      try {
        const blob = await fetchPage(url, signal);
        await cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type } }));
      } catch (e) {
        if (!(e instanceof PageStatusError)) throw e; // a page the laptop does not have is left out, as before
      }
    }
    tick();
  }
  await cache.put(`/offline/chapter/${c.key}.json`, new Response(JSON.stringify(data.data), { headers: { 'Content-Type': 'application/json' } }));
  tick();
  return true;
}

/**
 * Saves one chapter on this phone, so its pages open without waiting for the laptop (and without it).
 * It stays until it is removed by hand. `onProgress` gets the share done, 0 to 1.
 */
export async function saveChapterOffline(key: string, onProgress?: (share: number) => void): Promise<void> {
  if (!canCache()) throw new Error('Saving on the phone needs the https address (the hosted app or Tailscale).');
  const { chapter, data } = await mangaApi.chapter(key);
  if (!data) throw new Error('This chapter is not prepared yet');
  const files = data.pages.map((p) => p.file);
  const total = files.length + 1;
  let done = 0;
  const cache = await caches.open(CACHE);
  if (!(await cacheChapter(cache, { key, files }, () => onProgress?.(++done / total)))) throw new Error('This chapter is not prepared yet');
  const index = offlineIndex();
  index[key] = {
    key,
    mangaKey: chapter.mangaKey,
    name: chapter.name,
    order: chapter.order,
    preparedAt: chapter.preparedAt,
    files,
    cachedAt: new Date().toISOString(),
    finishedAt: index[key]?.finishedAt,
    pinned: true,
  };
  writeJson(INDEX_KEY, index);
}

// ---- saving that carries on by itself ----
//
// Sync and Save on phone live here, not in a screen: leaving the screen (to read a chapter, say) does not stop them,
// the screen stays awake while they run, and when the phone suspends the app (another app, a locked screen) and the
// app comes back, they go on where they stopped (pages already saved stay). A suspended app cannot download: iOS gives
// a web app no time in the background.

export type SaveState = { sync?: SyncProgress; chapters: Record<string, number>; message?: string; error?: string };

let saves: SaveState = { chapters: {} };
const saveListeners = new Set<() => void>();
const patchSaves = (p: Partial<SaveState>): void => {
  saves = { ...saves, ...p };
  saveListeners.forEach((l) => l());
  void keepAwake();
};
export const subscribeSaves = (l: () => void): (() => void) => {
  saveListeners.add(l);
  return () => void saveListeners.delete(l);
};
export const saveState = (): SaveState => saves;

let awake: WakeLockSentinel | undefined;
let waking = false;
/** The screen does not lock while something is being saved (iOS 16.4 and later; elsewhere it is simply skipped). */
async function keepAwake(): Promise<void> {
  if (waking) return;
  const busy = Boolean(saves.sync) || Object.keys(saves.chapters).length > 0;
  waking = true;
  try {
    if (busy && !awake && document.visibilityState === 'visible' && navigator.wakeLock) {
      awake = await navigator.wakeLock.request('screen');
      awake.addEventListener('release', () => (awake = undefined));
    } else if (!busy && awake) {
      const lock = awake;
      awake = undefined;
      await lock.release();
    }
  } catch {
    // no wake lock here (or the battery saver said no): saving works anyway
  } finally {
    waking = false;
  }
}

/** A failure of the connection, which a second try can fix (not a full phone or a chapter the laptop lacks). */
const retryable = (e: unknown): boolean => e instanceof TypeError || (e as Error).name === 'TimeoutError' || /stalling/.test((e as Error).message);

const resumers = new Map<string, () => void>();
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    void keepAwake();
    for (const [id, run] of [...resumers]) {
      resumers.delete(id);
      run();
    }
  });
}

/** Runs a save; a lost connection is tried again three times, and after that when the app is back in front. */
async function persevere(id: string, task: () => Promise<void>, giveUp: (e: unknown) => void, resume: () => void, attempt = 0): Promise<void> {
  try {
    await task();
  } catch (e) {
    if (!retryable(e)) return giveUp(e);
    if (document.visibilityState === 'visible' && attempt < 3) {
      await new Promise((r) => setTimeout(r, 3000));
      return persevere(id, task, giveUp, resume, attempt + 1);
    }
    resumers.set(id, resume);
    giveUp(e);
  }
}

let syncCtl: AbortController | undefined;

/** Saves what the laptop has prepared for the manga being read; keeps going while you read or the app is away. */
export async function startSync(keepReadDays?: number): Promise<void> {
  if (saves.sync) return;
  const ctl = (syncCtl = new AbortController());
  resumers.delete('sync');
  patchSaves({ sync: { done: 0, total: 0 }, message: undefined, error: undefined });
  await persevere(
    'sync',
    async () => {
      const { added, removed } = await syncOffline((p) => patchSaves({ sync: p }), keepReadDays, ctl.signal);
      patchSaves({ message: added || removed ? `Offline: ${added} chapter(s) saved, ${removed} removed.` : 'Everything is already on this phone.' });
    },
    (e) => (ctl.signal.aborted ? patchSaves({ message: 'Stopped. The chapters saved so far stay; Sync carries on with the rest.' }) : patchSaves({ error: `${describeError(e)} It carries on when you are back.` })),
    () => void startSync(keepReadDays),
  );
  patchSaves({ sync: undefined });
}

export function stopSync(): void {
  resumers.delete('sync');
  syncCtl?.abort();
}

/** Save on phone for one chapter, with the same staying power. */
export async function startSave(key: string): Promise<void> {
  if (key in saves.chapters) return;
  resumers.delete(key);
  patchSaves({ chapters: { ...saves.chapters, [key]: 0 }, error: undefined });
  await persevere(
    key,
    () => saveChapterOffline(key, (share) => patchSaves({ chapters: { ...saves.chapters, [key]: share } })),
    (e) => patchSaves({ error: retryable(e) ? `${describeError(e)} Saving carries on when you are back.` : describeError(e) }),
    () => void startSave(key),
  );
  const { [key]: _done, ...rest } = saves.chapters;
  patchSaves({ chapters: rest });
}

/** Removes a chapter's offline copy from this phone. */
export async function removeOfflineChapter(key: string): Promise<void> {
  const index = offlineIndex();
  if (!index[key] || !canCache()) return;
  await removeOffline(await caches.open(CACHE), index[key]);
  delete index[key];
  writeJson(INDEX_KEY, index);
}

async function removeOffline(cache: Cache, entry: OfflineEntry): Promise<void> {
  await cache.delete(`/offline/chapter/${entry.key}.json`);
  for (const f of entry.files) await cache.delete(fileUrl(entry.key, f));
}

export function markFinishedOffline(key: string): void {
  const index = offlineIndex();
  if (index[key] && !index[key].finishedAt) {
    index[key].finishedAt = new Date().toISOString();
    writeJson(INDEX_KEY, index);
  }
  if (index[key]) void trimBehind(index[key].mangaKey).catch(() => undefined);
}

/** Chapters behind the last one read that stay on the phone as a buffer: finish 70 and 69 and 70 stay, 1-68 go. */
const KEEP_BEHIND = 2;

/**
 * Removes the chapters far behind your place from this phone (also the ones saved by hand): the last chapter read
 * and the one before it stay. The place counts as read up to the chapter before the one you are in.
 */
export async function trimBehind(mangaKey: string, cache?: Cache): Promise<number> {
  if (!canCache()) return 0;
  const index = offlineIndex();
  const mine = Object.values(index).filter((c) => c.mangaKey === mangaKey);
  const place = mangaApi.cachedLibrary().find((m) => m.key === mangaKey)?.chapterKey;
  const done = Math.max(
    ...mine.filter((c) => c.finishedAt).map((c) => c.order),
    place && index[place] ? index[place].order - 1 : -Infinity,
  );
  const old = mine.filter((c) => c.order <= done - KEEP_BEHIND);
  if (!old.length) return 0;
  const store = cache ?? (await caches.open(CACHE));
  for (const entry of old) {
    await removeOffline(store, entry);
    delete index[entry.key];
  }
  writeJson(INDEX_KEY, index);
  return old.length;
}

// ---- progress & mining, queued while offline ----

type Pending = { kind: 'progress' | 'mine'; body: Record<string, unknown> };

export function pendingCount(): number {
  return readJson<Pending[]>(PENDING_KEY, []).length;
}

function queue(item: Pending): void {
  const list = readJson<Pending[]>(PENDING_KEY, []);
  // Only the newest progress per manga matters.
  const filtered = item.kind === 'progress' ? list.filter((p) => !(p.kind === 'progress' && p.body.mangaKey === item.body.mangaKey)) : list;
  writeJson(PENDING_KEY, [...filtered, item]);
}

export async function flushPending(): Promise<number> {
  const list = readJson<Pending[]>(PENDING_KEY, []);
  const rest: Pending[] = [];
  let sent = 0;
  for (const item of list) {
    try {
      await send('POST', item.kind === 'progress' ? '/api/manga/progress' : '/api/manga/mine', item.body);
      sent++;
    } catch (err) {
      // Laptop offline: keep for later. Server rejected: drop it.
      if (err instanceof TypeError) rest.push(item);
    }
  }
  writeJson(PENDING_KEY, rest);
  return sent;
}

// The page each chapter was left on, kept on this phone the moment a page is turned: the laptop may be away, and
// the app may be closed at any time. Only the newest 300 chapters are kept.
const PAGES_KEY = 'horu-chapter-pages';

export function savedPage(chapterKey: string): number | undefined {
  const page = readJson<Record<string, number>>(PAGES_KEY, {})[chapterKey];
  return Number.isInteger(page) && page >= 0 ? page : undefined;
}

function rememberPage(chapterKey: string, page: number): void {
  const pages = readJson<Record<string, number>>(PAGES_KEY, {});
  delete pages[chapterKey]; // so the newest are last
  pages[chapterKey] = page;
  const keys = Object.keys(pages);
  for (const old of keys.slice(0, Math.max(0, keys.length - 300))) delete pages[old];
  writeJson(PAGES_KEY, pages);
}

export async function reportProgress(body: { mangaKey: string; chapterKey: string; page: number; finished?: boolean }): Promise<void> {
  const full = { ...body, at: new Date().toISOString() };
  rememberPage(body.chapterKey, body.page);
  // The library list on this phone shows (and Continue opens) the new place at once.
  const library = readJson<LibraryManga[]>(LIBRARY_KEY, []);
  const entry = library.find((m) => m.key === body.mangaKey);
  if (entry) {
    entry.chapterKey = body.chapterKey;
    entry.page = body.page;
    entry.lastReadAt = full.at;
    writeJson(LIBRARY_KEY, library);
  }
  if (body.finished) markFinishedOffline(body.chapterKey);
  queue({ kind: 'progress', body: full });
  await flushPending().catch(() => 0);
}

/** Returns true when it reached the inbox right away, false when it is queued. */
export async function mineLine(body: { readings?: Printed[]; mangaKey: string; chapterKey: string; page: number; block?: number; text: string; targetHint?: string }): Promise<boolean> {
  try {
    await send('POST', '/api/manga/mine', { ...body, at: new Date().toISOString() });
    return true;
  } catch (err) {
    if (!(err instanceof TypeError)) throw err;
    queue({ kind: 'mine', body: { ...body, at: new Date().toISOString() } });
    return false;
  }
}
