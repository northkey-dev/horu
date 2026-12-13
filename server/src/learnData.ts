import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DICT_DIR } from './config.ts';
import { loadKanjidic } from './kanji.ts';
import { log } from './log.ts';
import { mergeJlptLists, parseKanjiData, parseKanjiVG, type LearnData, type Strokes } from '../../shared/learnData.ts';

// Builds the data of Learn mode (shared/learnData.ts) once, in the background after start, and keeps it in
// data/dict next to the dictionaries: strokes.json (stroke order) and learn.json (kanji levels, JLPT words).
// The phone fetches both from here, or uses the copies shipped with the app.

const STROKES_FILE = path.join(DICT_DIR, 'strokes.json');
const LEARN_FILE = path.join(DICT_DIR, 'learn.json');
export const STROKES_GZ = STROKES_FILE + '.gz';
export const LEARN_GZ = LEARN_FILE + '.gz';

const KANJIVG_RELEASE = 'https://api.github.com/repos/KanjiVG/kanjivg/releases/latest';
const KANJI_DATA = 'https://raw.githubusercontent.com/davidluzgouveia/kanji-data/master/kanji-jouyou.json';
const JLPT_LIST = (level: number) => `https://raw.githubusercontent.com/jamsinclair/open-anki-jlpt-decks/main/src/n${level}.csv`;

/** Compact JSON (these files go to the phone), written so a crash never leaves half a file. */
function writeCompact(file: string, value: unknown): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, file);
}

async function get(url: string, timeoutMs = 60_000): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (err) {
      if (attempt >= 3) throw new Error(`Download failed (${new URL(url).host}): ${(err as Error).message}`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

/** A JLPT list: the copy knownWords.ts keeps (jlpt-n5.csv …), else downloaded and kept the same way. */
async function jlptList(level: number): Promise<string> {
  const file = path.join(DICT_DIR, `jlpt-n${level}.csv`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, await (await get(JLPT_LIST(level))).text());
  return fs.readFileSync(file, 'utf8');
}

async function buildStrokes(): Promise<void> {
  const release = (await (await get(KANJIVG_RELEASE, 20_000)).json()) as { assets: { name: string; browser_download_url: string }[] };
  const asset = release.assets.find((a) => /^kanjivg-\d+\.xml\.gz$/.test(a.name));
  if (!asset) throw new Error('KanjiVG release has no XML file');
  const xml = zlib.gunzipSync(Buffer.from(await (await get(asset.browser_download_url, 180_000)).arrayBuffer())).toString('utf8');
  // The 2136 jouyou kanji of the collection (school grades 1–6 and 8); the rest of KanjiVG is kana, symbols,
  // old forms and rare characters, which would make the file three times as big.
  const dic = await loadKanjidic();
  const strokes: Strokes = parseKanjiVG(xml, (k) => !!dic[k]?.grade && dic[k].grade! <= 8);
  if (Object.keys(strokes).length < 2000) throw new Error(`KanjiVG gave only ${Object.keys(strokes).length} kanji`);
  writeCompact(STROKES_FILE, strokes);
  log.info(`Stroke order ready: ${Object.keys(strokes).length} kanji`);
}

async function buildLearn(): Promise<void> {
  const kanji = parseKanjiData(await (await get(KANJI_DATA)).text());
  const lists: Record<number, string> = {};
  for (const level of [5, 4, 3, 2, 1]) lists[level] = await jlptList(level);
  const data: LearnData = { kanji, words: mergeJlptLists(lists) };
  writeCompact(LEARN_FILE, data);
  log.info(`Learn data ready: ${Object.keys(kanji).length} kanji levels, ${data.words.length} JLPT words`);
}

function gzip(file: string, gz: string): void {
  if (fs.existsSync(file) && (!fs.existsSync(gz) || fs.statSync(gz).mtimeMs < fs.statSync(file).mtimeMs)) fs.writeFileSync(gz, zlib.gzipSync(fs.readFileSync(file), { level: 9 }));
}

let running: Promise<void> | undefined;

/** Builds whatever is missing, in the background; a failure is logged and tried again at the next start. */
export function ensureLearnData(): Promise<void> {
  running ??= (async () => {
    for (const [file, gz, build, name] of [
      [STROKES_FILE, STROKES_GZ, buildStrokes, 'Stroke order'],
      [LEARN_FILE, LEARN_GZ, buildLearn, 'Learn data'],
    ] as const) {
      try {
        if (!fs.existsSync(file)) await build();
        gzip(file, gz);
      } catch (err) {
        log.warn(`${name} not available`, err);
      }
    }
  })().finally(() => (running = undefined));
  return running;
}
