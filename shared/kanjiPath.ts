import { kanjiOf, type KanjiInfo } from './kanji.ts';
import type { JlptWord, KanjiLevel } from './learnData.ts';
import { levelOf, type SkillMap } from './kanjiSkill.ts';

// Where new kanji come from in Learn mode. Every path only hands out kanji without a stamp yet, in learning order:
//  - easy: all of them, the current JLPT lists from N5 to N1 (kanji on no list last), the most frequent first
//  - jlpt: one JLPT level, the most frequent first
//  - grade: one school grade (8 = secondary school), the most frequent first
//  - anime: the kanji of your marks and reading, the most often met first (the caller gives that order)
//  - words: the kanji of words you know by ear or are learning in the Words tab (the caller gives kanjiOfWords)

export type KanjiPath = { kind: 'easy' } | { kind: 'jlpt'; level: number } | { kind: 'grade'; grade: number } | { kind: 'anime' } | { kind: 'words' };

export const JLPT_LEVELS = [5, 4, 3, 2, 1] as const;

/** 1 for N5 up to 5 for N1, 6 for kanji on no JLPT list. */
const jlptRank = (l?: KanjiLevel) => (l && l[0] ? 6 - l[0] : 6);
/** Frequency rank, unranked kanji after all ranked ones. */
const freqRank = (l?: KanjiLevel) => (l && l[1] ? l[1] : 9999);

/** The kanji of a path in learning order, stamped ones included (see nextNew). */
export function pathOrder(path: KanjiPath, all: string[], levels: Record<string, KanjiLevel>, dic: Record<string, KanjiInfo>, given: string[] = []): string[] {
  const byFreq = (a: string, b: string) => freqRank(levels[a]) - freqRank(levels[b]) || (levels[a]?.[2] ?? 99) - (levels[b]?.[2] ?? 99) || a.codePointAt(0)! - b.codePointAt(0)!;
  switch (path.kind) {
    case 'easy':
      return [...all].sort((a, b) => jlptRank(levels[a]) - jlptRank(levels[b]) || byFreq(a, b));
    case 'jlpt':
      return all.filter((k) => levels[k]?.[0] === path.level).sort(byFreq);
    case 'grade':
      return all.filter((k) => dic[k]?.grade === path.grade).sort(byFreq);
    case 'anime':
    case 'words': {
      const inCatalog = new Set(all);
      return given.filter((k) => inCatalog.has(k));
    }
  }
}

/** The kanji of a list of words, the one in the most words first (ties: the order they first appear in). */
export function kanjiOfWords(words: string[]): string[] {
  const count = new Map<string, number>();
  for (const w of words) for (const k of new Set(kanjiOf(w))) count.set(k, (count.get(k) ?? 0) + 1);
  return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)!);
}

/** The next `count` kanji of an order that have no stamp yet. */
export function nextNew(order: string[], skill: SkillMap, count: number): string[] {
  return order.filter((k) => levelOf(skill[k]) === 0).slice(0, count);
}

/** Stamped and total per JLPT level (5 = N5 … 1 = N1). */
export function jlptProgress(all: string[], levels: Record<string, KanjiLevel>, skill: SkillMap): { level: number; done: number; total: number }[] {
  return JLPT_LEVELS.map((level) => {
    const kanji = all.filter((k) => levels[k]?.[0] === level);
    return { level, done: kanji.filter((k) => levelOf(skill[k]) > 0).length, total: kanji.length };
  });
}

/** Up to `count` JLPT words written with the kanji: the easiest level first, then the shortest. */
export function wordsWith(kanji: string, words: JlptWord[], count = 3): JlptWord[] {
  return words
    .filter((w) => w[0].includes(kanji))
    .sort((a, b) => b[3] - a[3] || a[0].length - b[0].length)
    .slice(0, count);
}

export const pathLabel = (p: KanjiPath): string =>
  p.kind === 'easy' ? 'Easy → hard' : p.kind === 'jlpt' ? `JLPT N${p.level}` : p.kind === 'grade' ? (p.grade === 8 ? 'Secondary school' : `Grade ${p.grade}`) : p.kind === 'words' ? 'From my words' : 'From my anime & manga';
