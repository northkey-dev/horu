// Data for Learn mode, built by the laptop from three open sources and shipped to the phone like the dictionaries:
//  - Stroke order: KanjiVG (CC BY-SA 3.0, Ulrich Apel and contributors, https://kanjivg.tagaini.net): every stroke of a
//    kanji as an SVG path on a 109×109 grid, in writing order.
//  - Kanji levels: kanji-data (MIT, David Gouveia): JLPT level N5–N1 by the current lists, newspaper frequency, strokes.
//  - JLPT words N5–N1: open-anki-jlpt-decks (MIT, Jamie Sinclair).

/** Stroke paths of each kanji, in writing order. */
export type Strokes = Record<string, string[]>;

/** Per kanji: JLPT level 5 (N5) to 1 (N1), 0 when on no list; frequency rank (0 = not ranked); stroke count. */
export type KanjiLevel = [jlpt: number, freq: number, strokes: number];

/** A JLPT word: written form, reading, meaning, level 5 (N5) to 1 (N1). */
export type JlptWord = [word: string, reading: string, meaning: string, level: number];

export type LearnData = { kanji: Record<string, KanjiLevel>; words: JlptWord[] };

const unescape = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');

/**
 * The strokes of the kanji in `keep` from KanjiVG's single XML file. Variant drawings (ids like kanji_06728-Kaisho)
 * are skipped; strokes are put in order by their number (…-s1, -s2), whatever groups they sit in.
 */
export function parseKanjiVG(xml: string, keep: (kanji: string) => boolean): Strokes {
  const out: Strokes = {};
  const block = /<kanji id="kvg:kanji_([0-9a-f]+)">([\s\S]*?)<\/kanji>/g;
  for (const [, hex, body] of xml.matchAll(block)) {
    const kanji = String.fromCodePoint(parseInt(hex, 16));
    if (!keep(kanji)) continue;
    const strokes: [number, string][] = [];
    for (const p of body.matchAll(/<path\b[^>]*?\bid="kvg:[0-9a-f]+-s(\d+)"[^>]*?\bd="([^"]+)"/g)) strokes.push([Number(p[1]), unescape(p[2]).replace(/\s+/g, ' ').trim()]);
    if (strokes.length) out[kanji] = strokes.sort((a, b) => a[0] - b[0]).map((s) => s[1]);
  }
  return out;
}

/** Levels of the kanji in kanji-data's JSON (kanji-jouyou.json). */
export function parseKanjiData(json: string): Record<string, KanjiLevel> {
  const raw = JSON.parse(json) as Record<string, { jlpt_new?: number | null; freq?: number | null; strokes?: number | null }>;
  const out: Record<string, KanjiLevel> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = [v.jlpt_new ?? 0, v.freq ?? 0, v.strokes ?? 0];
  return out;
}

/** One CSV line into fields; quoted fields may hold commas and doubled quotes. */
export function csvFields(line: string): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') out.push(field), (field = '');
    else field += c;
  }
  out.push(field);
  return out;
}

/** The words of one open-anki-jlpt-decks list (expression,reading,meaning,tags,guid). */
export function parseJlptList(csv: string, level: number): JlptWord[] {
  const out: JlptWord[] = [];
  for (const line of csv.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const [word, reading, meaning] = csvFields(line).map((f) => f.trim());
    if (word) out.push([word, reading || word, meaning ?? '', level]);
  }
  return out;
}

/** All lists together, a word once, at its easiest level. `lists` maps level (5…1) to CSV text. */
export function mergeJlptLists(lists: Record<number, string>): JlptWord[] {
  const seen = new Set<string>();
  const out: JlptWord[] = [];
  for (const level of [5, 4, 3, 2, 1]) {
    if (!lists[level]) continue;
    for (const w of parseJlptList(lists[level], level)) {
      const key = `${w[0]}|${w[1]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(w);
    }
  }
  return out;
}
