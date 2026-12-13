import { loadDictJson } from './japanese.ts';
import type { LearnData, Strokes } from '../../../shared/learnData.ts';

// Learn mode's data (shared/learnData.ts): stroke order of the 2136 jouyou kanji, kanji levels and JLPT words.
// Built by the laptop, kept on the phone after the first load, so it works offline.

export const loadStrokes = (): Promise<Strokes> => loadDictJson<Strokes>('strokes.json', 'Stroke order not available offline yet. Open Horu once while the laptop is reachable.');

export const loadLearnData = (): Promise<LearnData> => loadDictJson<LearnData>('learn.json', 'Kanji levels and JLPT words not available offline yet. Open Horu once while the laptop is reachable.');

/** The strokes of one kanji, or undefined when it has none (not a jouyou kanji). */
export async function strokesOf(kanji: string): Promise<string[] | undefined> {
  return (await loadStrokes())[kanji];
}
