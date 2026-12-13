import { kanjiOf } from './kanji.ts';
import { isDue, levelOf, MAX_BOX, mergeSkill, type Skill, type SkillMap } from './kanjiSkill.ts';
import type { JlptWord } from './learnData.ts';
import type { WordStatus } from './words.ts';

// Learning words in Learn mode: the same boxes and waits as the kanji (shared/kanjiSkill.ts), graded by yourself
// (Again, Hard, Good, Easy) or by a choice question. A word's box also sets its status (New, 1, 2, 3, Known), the one
// you set by tapping a word, so the anime side knows at once what you learned.

export type Grade = 'again' | 'hard' | 'good' | 'easy';

export { mergeSkill as mergeWordSkill };
export type { SkillMap as WordSkillMap };

/** The skill after a grade. Good/Easy climb when due (Easy one box more), Hard restarts the wait, Again drops a box. */
export function afterGrade(skill: Skill | undefined, grade: Grade, day: string): Skill {
  const s = skill ?? { box: 0, at: '', right: 0, wrong: 0 };
  if (grade === 'again') return { box: Math.max(0, s.box - 1), at: day, right: s.right, wrong: s.wrong + 1 };
  if (grade === 'hard') return { box: Math.max(1, s.box), at: day, right: s.right + 1, wrong: s.wrong };
  if (s.box > 0 && !isDue(s, day)) return { ...s, right: s.right + 1 };
  const step = grade === 'easy' ? 2 : 1;
  return { box: Math.min(MAX_BOX, s.box + step), at: day, right: s.right + 1, wrong: s.wrong };
}

/** Status for the box a word is in: 1–3 while learning, Known from box 4 (two weeks and more). */
export function statusForBox(box: number): WordStatus {
  return box >= 4 ? 4 : box <= 0 ? 0 : (box as WordStatus);
}

export type WordPath = { kind: 'jlpt'; level: number } | { kind: 'kanji' } | { kind: 'anime' };

export const wordPathLabel = (p: WordPath): string => (p.kind === 'jlpt' ? `JLPT N${p.level}` : p.kind === 'kanji' ? 'With my kanji' : 'From my anime & manga');

/**
 * JLPT words to learn next. `skip`: words you already have (a word skill, or a status you set to Known or Ignore).
 * `missed`: words you said you did not know in the N5/N4 check; they come first, and on a JLPT path the missed words
 * of easier levels come along. jlpt: one level in list order. kanji: words whose kanji all have a stamp, the easiest
 * level first, then shortest.
 */
export function wordOrder(path: WordPath, words: JlptWord[], skip: (w: string) => boolean, kanjiSkill: SkillMap, missed: (w: string) => boolean = () => false): JlptWord[] {
  // Progress is kept per written word, so a word listed with two readings (～人: にん, じん) comes once, the first.
  const seen = new Set<string>();
  const open = words.filter((w) => !skip(w[0]) && !seen.has(w[0]) && !!seen.add(w[0]));
  const front = (list: JlptWord[]) => [...list.filter((w) => missed(w[0])), ...list.filter((w) => !missed(w[0]))];
  if (path.kind === 'jlpt') return front(open.filter((w) => w[3] === path.level || (w[3] > path.level && missed(w[0]))));
  if (path.kind === 'kanji')
    return front(
      open
        .filter((w) => {
          const k = kanjiOf(w[0]);
          return k.length > 0 && k.every((c) => levelOf(kanjiSkill[c]) > 0);
        })
        .sort((a, b) => b[3] - a[3] || a[0].length - b[0].length),
    );
  return [];
}

/** N5/N4 check: the words of a level not checked yet (no status set by hand, no word progress), once each. */
export function toCheck(level: number, words: JlptWord[], checked: (w: string) => boolean): JlptWord[] {
  const seen = new Set<string>();
  return words.filter((w) => w[3] === level && !checked(w[0]) && !seen.has(w[0]) && !!seen.add(w[0]));
}

/** Four meanings to choose from: the right one and three of other words, as different as the list allows. */
export function meaningChoices(word: JlptWord, pool: JlptWord[], rnd: () => number = Math.random): string[] {
  const short = (m: string) => m.split(/[;,]/)[0].trim();
  const answer = short(word[2]);
  const others = new Set<string>();
  const shuffled = [...pool].sort(() => rnd() - 0.5);
  for (const w of shuffled) {
    const m = short(w[2]);
    if (m && m !== answer && w[0] !== word[0]) others.add(m);
    if (others.size === 3) break;
  }
  return [answer, ...others].sort(() => rnd() - 0.5);
}
