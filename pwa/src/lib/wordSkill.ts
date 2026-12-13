import { api } from './api.ts';
import { recall, remember } from './mirror.ts';
import { tokenize } from './japanese.ts';
import { today } from './kanjiSkill.ts';
import { handStatusOf, setWordStatus, statusOf } from './words.ts';
import { mergeSkill, type SkillMap } from '../../../shared/kanjiSkill.ts';
import { afterGrade, statusForBox, type Grade } from '../../../shared/wordSkill.ts';
import { wordsToPractice, type PracticeSentence, type WordCard } from '../../../shared/practice.ts';
import { isUnderstood } from '../../../shared/words.ts';
import type { Moment } from '../../../shared/types.ts';

// Learn mode's word progress on the phone (a copy lives on the laptop), and the words of your own marks.

/** The word progress, fresh from the laptop when it answers, else as last saved. */
export async function loadWordSkill(): Promise<SkillMap> {
  const mine = (await recall<SkillMap>('word-skill'))?.value ?? {};
  let skill = mine;
  try {
    const theirs = await api.wordSkill();
    skill = mergeSkill(mine, theirs);
    if (JSON.stringify(skill) !== JSON.stringify(theirs)) void api.putWordSkill(skill).catch(() => undefined);
  } catch {
    // the laptop is away: what the phone has
  }
  void remember('word-skill', skill);
  return skill;
}

/**
 * Records a grade, sends the progress to the laptop and moves the word's status along with its box. Status only
 * goes down on a miss, so a word you had set to Known by hand is not lowered by a right answer in an early box.
 */
export async function gradeWord(skill: SkillMap, word: string, grade: Grade): Promise<SkillMap> {
  const next = { ...skill, [word]: afterGrade(skill[word], grade, today()) };
  await remember('word-skill', next);
  void api.putWordSkill(next).catch(() => undefined);
  const status = statusForBox(next[word].box);
  const had = (await handStatusOf([word]))[word];
  if (grade === 'again' ? had !== status : had === undefined || had < status) void setWordStatus(word, status);
  return next;
}

export type WordMarks = {
  /** Words you already have: a word skill, or a status you set to Known or Ignore yourself */
  skip: Set<string>;
  /** Words you said you did not know (status New set by hand) and have not started learning */
  missed: Set<string>;
  /** Words with a status set by hand or progress: the N5/N4 check does not ask them again */
  checked: Set<string>;
};

export async function wordMarks(words: string[], skill: SkillMap): Promise<WordMarks> {
  const hand = await handStatusOf(words);
  const marks: WordMarks = { skip: new Set(), missed: new Set(), checked: new Set() };
  for (const w of words) {
    if (skill[w] || isUnderstood(hand[w])) marks.skip.add(w);
    if (!skill[w] && hand[w] === 0) marks.missed.add(w);
    if (skill[w] || hand[w] !== undefined) marks.checked.add(w);
  }
  return marks;
}

const sentenceOf = (m: Moment): string => (m.cardSentence ?? m.candidates[m.matchedIndex ?? 0]?.text ?? m.candidates[0]?.text ?? '').trim();
const CONTENT_POS = new Set(['名詞', '動詞', '形容詞', '副詞', '形容動詞', '感動詞']);

/** Your marked sentences, newest first (the phone's copy when the laptop is away). */
export async function markedSentences(): Promise<string[]> {
  const moments = (await api.moments(300).catch(() => [] as Moment[])).filter((m) => m.status !== 'discarded');
  return [...new Set(moments.map(sentenceOf).filter(Boolean))];
}

/** The unknown words of your marks, the most often met first, each with a sentence it came from. */
export async function animeWords(sentences: string[]): Promise<WordCard[]> {
  const parsed: PracticeSentence[] = [];
  for (const text of sentences.slice(0, 200)) {
    const tokens = await tokenize(text);
    parsed.push({ text, words: tokens.map((t) => ({ surface: t.surface, base: t.base && t.base !== '*' ? t.base : t.surface, content: CONTENT_POS.has(t.pos) })) });
  }
  const all = [...new Set(parsed.flatMap((s) => s.words.flatMap((w) => [w.base, w.surface])))];
  const statuses = await statusOf(all);
  return wordsToPractice(parsed, (w) => isUnderstood(statuses[w]), undefined, 200);
}
