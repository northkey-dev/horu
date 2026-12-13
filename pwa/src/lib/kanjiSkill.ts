import { api } from './api.ts';
import { loadKanjidic } from './japanese.ts';
import { recall, remember } from './mirror.ts';
import { afterRound, levelOf, mergeSkill, type Level, type SkillMap } from '../../../shared/kanjiSkill.ts';
import { kanjiOf } from '../../../shared/kanji.ts';

// The kanji collection on the phone: quiz progress (a copy lives on the laptop) and the small memories the chapter
// end needs. Works without the laptop.

export type Collection = { skill: SkillMap };

export const today = (): string => new Date().toLocaleDateString('sv');

/** The quiz progress, fresh from the laptop when it answers, else as last saved. */
export async function loadCollection(): Promise<Collection> {
  const mine = (await recall<SkillMap>('kanji-skill'))?.value ?? {};
  let skill = mine;
  try {
    const theirs = await api.kanjiSkill();
    skill = mergeSkill(mine, theirs);
    if (JSON.stringify(skill) !== JSON.stringify(theirs)) void api.putKanjiSkill(skill).catch(() => undefined);
  } catch {
    // the laptop is away: what the phone has
  }
  void remember('kanji-skill', skill);
  return { skill };
}

export const levelsOf = (c: Collection, kanji: string[]): Record<string, Level> => Object.fromEntries(kanji.map((k) => [k, levelOf(c.skill[k])]));

/** Stamps the whole collection has: kanji at level 1 or 2 among the given ones. */
export const stampedCount = (levels: Record<string, Level>): number => Object.values(levels).filter((l) => l > 0).length;

/** Writes one finished round (meaning and reading both right, or not) and sends the progress to the laptop. */
export async function saveRound(c: Collection, kanji: string, correct: boolean): Promise<Collection> {
  const skill = { ...c.skill, [kanji]: afterRound(c.skill[kanji], correct, today()) };
  await remember('kanji-skill', skill);
  void api.putKanjiSkill(skill).catch(() => undefined);
  return { ...c, skill };
}

/** The kanji of your marks, the most often met first (the "From my anime & manga" path). Empty without the laptop. */
export async function animeKanji(): Promise<string[]> {
  const counts = new Map<string, number>();
  for (const m of await api.moments(300).catch(() => [])) {
    if (m.status === 'discarded') continue;
    for (const c of kanjiOf(m.cardSentence ?? m.candidates[m.matchedIndex ?? 0]?.text ?? m.candidates[0]?.text ?? '')) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  // Kanji met while reading count once each, after the marked ones of the same count.
  for (const k of await seenKanji()) if (!counts.has(k)) counts.set(k, 0.5);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

// ---- kanji met while reading ----

/** Kanji that appeared in what you read (finished chapters), kept as one string. */
export async function seenKanji(): Promise<Set<string>> {
  return new Set([...((await recall<string>('kanji-seen'))?.value ?? '')]);
}

export async function addSeen(kanji: string[]): Promise<void> {
  const all = await seenKanji();
  const before = all.size;
  kanji.forEach((k) => all.add(k));
  if (all.size !== before) await remember('kanji-seen', [...all].join(''));
}

// ---- the chapter end ----

export type Stamp = { kanji: string; level: Level; /** the level it had at the last chapter end */ was: Level };

/**
 * Stamps earned since the last chapter end, and how many kanji of this chapter can be read. The first time there is
 * nothing to compare with: the collection as it is becomes the starting point, so an old Anki history does not arrive
 * as one giant ceremony.
 */
export async function chapterStamps(words: string[]): Promise<{ stamps: Stamp[]; readable: { have: number; total: number }; collection: { count: number; total: number } }> {
  const c = await loadCollection();
  const dic = await loadKanjidic().catch(() => ({}) as Record<string, { grade?: number | null }>);
  const chapter = kanjiOf(words.join(''));
  void addSeen(chapter);
  const everything = Object.keys(dic).filter((k) => (dic[k].grade ?? 0) >= 1 && dic[k].grade! <= 8);
  const levels = levelsOf(c, [...new Set([...everything, ...Object.keys(c.skill)])]);
  const last = (await recall<Record<string, Level>>('kanji-levels'))?.value;
  const inCollection = new Set(everything);
  const now = Object.fromEntries(Object.entries(levels).filter(([k, l]) => l > 0 && inCollection.has(k)));
  void remember('kanji-levels', now);
  const stamps: Stamp[] = last
    ? Object.entries(now)
        .filter(([k, l]) => l > (last[k] ?? 0))
        .map(([kanji, level]) => ({ kanji, level, was: (last[kanji] ?? 0) as Level }))
        // gold last, so it is the one that lands at the end
        .sort((a, b) => a.level - b.level)
    : [];
  return {
    stamps,
    readable: { have: chapter.filter((k) => (levels[k] ?? 0) > 0).length, total: chapter.length },
    collection: { count: everything.filter((k) => (levels[k] ?? 0) > 0).length, total: everything.length },
  };
}
