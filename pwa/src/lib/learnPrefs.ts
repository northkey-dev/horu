import type { KanjiPath } from '../../../shared/kanjiPath.ts';
import type { WordPath } from '../../../shared/wordSkill.ts';
import { today } from './kanjiSkill.ts';

// Learn mode's choices on this phone: where new kanji come from, how many new kanji and words a day, and what was
// learned today (so Today knows how many are left).

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage blocked: kept until the app closes
  }
}

export const kanjiPath = (): KanjiPath => read<KanjiPath>('horu-kanji-path', { kind: 'easy' });
export const setKanjiPath = (p: KanjiPath) => write('horu-kanji-path', p);

export const wordPath = (): WordPath => read<WordPath>('horu-word-path', { kind: 'jlpt', level: 5 });
export const setWordPath = (p: WordPath) => write('horu-word-path', p);

export const kanjiPerDay = (): number => read('horu-kanji-per-day', 5);
export const setKanjiPerDay = (n: number) => write('horu-kanji-per-day', Math.max(1, Math.min(30, Math.round(n) || 5)));
export const wordsPerDay = (): number => read('horu-words-per-day', 10);
export const setWordsPerDay = (n: number) => write('horu-words-per-day', Math.max(1, Math.min(50, Math.round(n) || 10)));

type Log = { day: string; items: string[] };
const LOG = (kind: 'kanji' | 'words') => `horu-learned-${kind}`;

/** What was learned today (new kanji or words), in order. */
export function learnedToday(kind: 'kanji' | 'words'): string[] {
  const log = read<Log>(LOG(kind), { day: '', items: [] });
  return log.day === today() ? log.items : [];
}

export function addLearned(kind: 'kanji' | 'words', item: string): void {
  const items = learnedToday(kind);
  if (!items.includes(item)) write(LOG(kind), { day: today(), items: [...items, item] });
}

/** New ones still to learn today (0 once the goal is met). */
export const leftToday = (kind: 'kanji' | 'words'): number => Math.max(0, (kind === 'kanji' ? kanjiPerDay() : wordsPerDay()) - learnedToday(kind).length);
