import type { KanjiLevel } from './learnData.ts';

// In which order new JLPT words come in Anki: the most useful first. A real word frequency (an imported
// frequency list, rank 1 = most common) decides when there is one. Without it a rough measure stands in: how
// common the word's kanji are in newspapers, and whether JMdict calls the word common.

const KANA_ONLY = 250;
/** Counters and endings (～日, ～人) only work after a number or a word, so they wait */
const BOUND = 2000;
const UNRANKED_KANJI = 3000;
const NOT_COMMON = 3000;
const KANJI = /[\u3400-\u9fff]/;

/** Lower comes earlier. Words with a real frequency always come before words ranked by the stand-in. */
export function wordScore(word: string, kanji: Record<string, KanjiLevel>, opts: { rank?: number; common?: boolean } = {}): number {
  if (opts.rank !== undefined && opts.rank > 0) return opts.rank;
  const ranks = [...word].filter((c) => KANJI.test(c)).map((c) => (kanji[c]?.[1] ? kanji[c][1] : UNRANKED_KANJI));
  const base = ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : KANA_ONLY;
  return 1_000_000 + base + (opts.common === false ? NOT_COMMON : 0) + (/^[～〜]|[～〜]$/.test(word) ? BOUND : 0);
}

/** The words by score, the most useful first; words with the same score keep the order they had. */
export function sortWords<T>(items: T[], score: (item: T) => number): T[] {
  return items
    .map((item, i) => ({ item, i, s: score(item) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.item);
}
