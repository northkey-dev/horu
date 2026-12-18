// Where Horu's cards live in Anki once Learn mode follows Anki (Settings → Anki follows Learn mode).

export const DECK_ROOT = 'Horu';
export const DECK_SENTENCES = `${DECK_ROOT}::Sätze`;
export const DECK_KANJI = `${DECK_ROOT}::Kanji`;
export const DECK_GRAMMAR = `${DECK_ROOT}::Grammatik`;
export const DECK_GRAMMAR_ANIME = `${DECK_GRAMMAR}::Anime`;
export const DECK_GRAMMAR_MNN = (volume: 'I' | 'II'): string => `${DECK_GRAMMAR}::MNN ${volume}`;
export const wordDeck = (level: number): string => `${DECK_ROOT}::Wörter::N${level}`;

/** New cards a day for each deck when Horu creates it (changeable in Anki's deck options). */
export const NEW_PER_DAY = { kanji: 5, word: 10, grammarAnime: 2 };
