import type { Skill, SkillMap } from './kanjiSkill.ts';

// Anki and Horu's Learn mode follow one schedule: the one in Anki. A kanji or word that has a card there takes its box
// from the card's interval, its last round from the review log and its next round from the card's due day
// (`Skill.due`), so a review is asked once, in Anki or in Horu, never in both. Pure functions; server/src/ankiLearn.ts
// does the talking to Anki.

/** The interval in days a card gets for each box (index = box), when a kanji or word enters Anki from Horu. */
export const INTERVAL_FOR_BOX = [0, 1, 3, 21, 28, 45, 90, 180, 365];

export const intervalForBox = (box: number): number => INTERVAL_FOR_BOX[Math.max(0, Math.min(box, INTERVAL_FOR_BOX.length - 1))];

/**
 * The box for a card that has been answered: red stamp from the first answer, gold from three weeks of interval
 * (Anki's "mature" card is 21 days). Inverse of `intervalForBox` for every box from 1.
 */
export function boxFromInterval(interval: number): number {
  for (let box = INTERVAL_FOR_BOX.length - 1; box >= 3; box--) if (interval >= INTERVAL_FOR_BOX[box]) return box;
  return interval >= INTERVAL_FOR_BOX[2] ? 2 : 1;
}

/** The part of AnkiConnect's `cardsInfo` that matters here. `due` is epoch seconds in the learning queue. */
export type AnkiCard = { type: number; queue: number; interval: number; due: number };
/** One row of AnkiConnect's `getReviewsOfCards`: `id` is the time in ms, `ease` 1–4, `type` 0 learn 1 review 2 relearn 3 filtered. */
export type AnkiReview = { id: number; ease: number; type: number };

/** `day` plus `n` days, as YYYY-MM-DD. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.round(n));
  return d.toISOString().slice(0, 10);
}

/** Whole days from one YYYY-MM-DD to another. */
export function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * What Anki knows about a card, as a Horu skill. Undefined while the card is new (nothing was answered).
 * `base` is what Horu counted before the card existed in Anki (those rounds are not in its review log);
 * `seed` is the last round and due day Horu gave the card when it moved it into Anki, which has no review log yet.
 * `dayOf` turns a time in ms into a day (the day rolls over at 4 am, like Anki's).
 */
export function skillFromAnki(
  card: AnkiCard,
  reviews: AnkiReview[],
  base: { right: number; wrong: number },
  seed: { at: string; due: string } | undefined,
  dayOf: (ms: number) => string,
): Skill | undefined {
  if (card.type === 0) return undefined;
  const log = reviews.filter((r) => r.ease > 0 && r.type <= 3).sort((a, b) => a.id - b.id);
  const last = log[log.length - 1];
  if (!last && !seed) return undefined;
  const at = last ? dayOf(last.id) : seed!.at;
  const learning = card.type === 1 || card.type === 3;
  const suspended = card.queue < 0;
  const box = learning ? 1 : boxFromInterval(card.interval);
  let due: string | undefined;
  if (!suspended) {
    if (card.queue === 1) due = dayOf(card.due * 1000);
    else if (card.queue === 3) due = addDays(at, 1);
    else due = last ? addDays(at, card.interval) : seed!.due;
  }
  const skill: Skill = {
    box,
    at,
    right: base.right + log.filter((r) => r.ease > 1).length,
    wrong: base.wrong + log.filter((r) => r.ease === 1).length,
  };
  if (due) skill.due = due;
  return skill;
}

/**
 * The answer Anki gets for what Horu's skill did between `before` and `after`, or undefined when nothing was
 * answered (a wrong round is Again; a right one Good, Hard when a word was only repeated, Easy when it jumped two boxes).
 */
export function answerFor(before: Skill | undefined, after: Skill): 1 | 2 | 3 | 4 | undefined {
  const wrong = after.wrong - (before?.wrong ?? 0);
  const right = after.right - (before?.right ?? 0);
  if (wrong > 0) return 1;
  if (right <= 0) return undefined;
  if (before && after.box - before.box >= 2) return 4;
  if (before && after.box === before.box && after.at !== before.at) return 2;
  return 3;
}

/**
 * Horu's skill with what Anki knows laid over it. For a card Anki holds, Anki wins unless Horu has a later round
 * that Anki has not seen yet (it is on its way there): so a second review on the same day, or a card set back, shows.
 */
export function applyAnki(skill: SkillMap, fromAnki: SkillMap): SkillMap {
  const out: SkillMap = { ...skill };
  for (const [key, s] of Object.entries(fromAnki)) if (!out[key] || s.at >= out[key].at) out[key] = s;
  return out;
}
