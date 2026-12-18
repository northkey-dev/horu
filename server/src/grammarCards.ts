import { ensureAnki, ensureDeck, invoke, scheduleSync } from './anki.ts';
import { grammarOnLaptop } from './cards.ts';
import { log } from './log.ts';
import { escapeHtml } from '../../shared/furigana.ts';
import { DECK_GRAMMAR_ANIME, NEW_PER_DAY } from '../../shared/ankiDecks.ts';
import { exampleHtml, grammarKey, type GrammarInput, type GrammarPoint, type GrammarResult } from '../../shared/grammar.ts';

// Grammar cards: one note per pattern in the note type "Horu Grammar". A pattern from an anime sentence goes to
// Horu::Grammatik::Anime; when the pattern already has a card (also one from a textbook deck), the sentence
// becomes one more example on that card instead of a second card.

export const GRAMMAR_MODEL = 'Horu Grammar';
const FIELDS = ['Pattern', 'Form', 'Meaning', 'Explanation', 'Examples', 'Level', 'Key'];

const FRONT = `<div class="pattern">{{Pattern}}</div>`;
const BACK = `{{FrontSide}}<hr id="answer">
<div class="form">{{Form}}</div>
<div class="meaning">{{Meaning}}</div>
<div class="explanation">{{Explanation}}</div>
<div class="examples">{{Examples}}</div>
<div class="level">{{Level}}</div>`;
const CSS = `.card { font-family: "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif; text-align: center; background: #fafafa; color: #1d1d1f; }
.nightMode.card, .night_mode .card { background: #1e1e1e; color: #eee; }
.pattern { font-size: 40px; margin: 28px 0; }
.form { font-size: 18px; color: #868e96; margin: 6px 0; }
.meaning { font-size: 24px; margin: 12px 0; }
.explanation { font-size: 16px; margin: 12px 8px; text-align: left; }
.examples { margin-top: 18px; text-align: left; }
.ex { margin: 10px 0; padding: 8px 10px; border-left: 3px solid #adb5bd; }
.ex .jp { font-size: 20px; }
.ex .jp b { color: #e8590c; }
.ex .tr { font-size: 15px; margin-top: 3px; }
.ex .src { font-size: 12px; color: #868e96; margin-top: 2px; }
.level { font-size: 12px; color: #868e96; margin-top: 16px; }`;

export async function ensureGrammarModel(): Promise<void> {
  const models = await invoke<string[]>('modelNames');
  if (models.includes(GRAMMAR_MODEL)) return;
  await invoke('createModel', {
    modelName: GRAMMAR_MODEL,
    inOrderFields: FIELDS,
    css: CSS,
    isCloze: false,
    cardTemplates: [{ Name: 'Pattern', Front: FRONT, Back: BACK }],
  });
  log.info('Created Anki note type', GRAMMAR_MODEL);
}

const esc = (s: string) => s.replace(/["*_\\:]/g, '\\$&');

type NoteRow = { noteId: number; fields: Record<string, { value: string }> };

/** The note of a pattern, wherever its deck is. */
async function findNote(key: string): Promise<NoteRow | undefined> {
  const ids = await invoke<number[]>('findNotes', { query: `"note:${GRAMMAR_MODEL}" "Key:${esc(key)}"` });
  if (!ids.length) return undefined;
  return (await invoke<NoteRow[]>('notesInfo', { notes: [ids[0]] }))[0];
}

export type GrammarSuggestion = GrammarPoint & { key: string; /** The pattern has a card already: a sentence would only be added as an example */ known: boolean };
export type GrammarSuggestions = { translation: string; patterns: GrammarSuggestion[] };

/** The patterns of a sentence, each marked with whether Anki has a card for it. */
export async function suggestGrammar(input: GrammarInput, fresh = false): Promise<GrammarSuggestions> {
  const result: GrammarResult = await grammarOnLaptop(input, fresh);
  let known = new Set<string>();
  try {
    await ensureAnki();
    await ensureGrammarModel();
    const keys = result.patterns.map((p) => grammarKey(p.pattern));
    const rows = await Promise.all(keys.map((k) => findNote(k).catch(() => undefined)));
    known = new Set(keys.filter((_, i) => rows[i]));
  } catch (err) {
    log.warn('Grammar: Anki could not be asked about existing cards', (err as Error).message);
  }
  return {
    translation: result.translation,
    patterns: result.patterns.map((p) => ({ ...p, key: grammarKey(p.pattern), known: known.has(grammarKey(p.pattern)) })),
  };
}

export type GrammarCardRequest = { sentence: string; translation: string; source: string; tags: string[]; point: GrammarPoint };

/** Makes the card of a pattern, or adds the sentence to the card it has. */
export async function addGrammarCard(req: GrammarCardRequest): Promise<{ created: boolean; deck: string; noteId: number }> {
  const key = grammarKey(req.point.pattern);
  if (!key) throw new Error('The pattern is empty');
  await ensureAnki();
  await ensureGrammarModel();
  const example = exampleHtml(req.sentence, req.point.matched, req.translation, req.source);
  const existing = await findNote(key);
  if (existing) {
    const examples = existing.fields.Examples?.value ?? '';
    // The same sentence twice would only repeat itself.
    if (!examples.includes(escapeHtml(req.sentence))) {
      await invoke('updateNoteFields', { note: { id: existing.noteId, fields: { Examples: examples + example } } });
      scheduleSync();
    }
    const deck = (await invoke<{ deckName: string }[]>('cardsInfo', { cards: await invoke<number[]>('findCards', { query: `nid:${existing.noteId}` }) }))[0]?.deckName ?? '';
    return { created: false, deck, noteId: existing.noteId };
  }
  await ensureDeck(DECK_GRAMMAR_ANIME, NEW_PER_DAY.grammarAnime);
  const noteId = await invoke<number>('addNote', {
    note: {
      deckName: DECK_GRAMMAR_ANIME,
      modelName: GRAMMAR_MODEL,
      fields: {
        Pattern: escapeHtml(req.point.pattern),
        Form: escapeHtml(req.point.form),
        Meaning: escapeHtml(req.point.meaning),
        Explanation: escapeHtml(req.point.explanation),
        Examples: example,
        Level: escapeHtml(req.point.level),
        Key: key,
      },
      options: { allowDuplicate: false },
      tags: ['horu', 'grammar-anime', ...req.tags],
    },
  });
  scheduleSync();
  log.info(`Grammar card "${req.point.pattern}" (note ${noteId})`);
  return { created: true, deck: DECK_GRAMMAR_ANIME, noteId };
}
