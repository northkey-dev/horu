import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, DICT_DIR, getSettings, updateSettings, writeJsonAtomic } from './config.ts';
import { dayKey, refreshAnki } from './analytics.ts';
import { ensureAnki, ensureDeck, invoke, type CardInfo } from './anki.ts';
import { ensureKanjiModel, KANJI_MODEL, loadKanjidic } from './kanji.ts';
import { applyAnkiSkill, getSkill } from './kanjiSkill.ts';
import { listDicts, lookup as lookupDictionaries } from './dicts.ts';
import { lookupIndex } from './dict.ts';
import { applyAnkiWordSkill, getWordSkill } from './wordSkill.ts';
import { readJsonKeepingDamaged } from './jsonFile.ts';
import { log } from './log.ts';
import { escapeHtml, wordFurigana } from '../../shared/furigana.ts';
import { DECK_KANJI, DECK_SENTENCES, NEW_PER_DAY, wordDeck } from '../../shared/ankiDecks.ts';
import { addDays, answerFor, daysFrom, intervalForBox, skillFromAnki, type AnkiReview } from '../../shared/ankiSkill.ts';
import type { SkillMap } from '../../shared/kanjiSkill.ts';
import type { JlptWord, KanjiLevel, LearnData } from '../../shared/learnData.ts';
import { sortWords, wordScore } from '../../shared/wordOrder.ts';
import { MODEL_NAME as SENTENCE_MODEL } from '../../shared/notetype.ts';

// Learn mode follows Anki (Settings → "Anki follows Learn mode"). Anki on the server holds the schedule of every
// kanji and JLPT word that has a card there:
//  - kanji you learned in Horu, and the JLPT N5/N4 words, get cards in the decks Horu::Kanji and Horu::Wörter::N5/N4;
//  - a kanji or word you already have in Horu enters Anki as a review card with the interval of its box;
//  - a round in Horu answers the card in Anki (when the card is due there), a review in Anki moves the box,
//    the stamp and the due day in Horu (shared/ankiSkill.ts);
//  - the server syncs with AnkiWeb, so the phone's Anki sees the same cards.

type Kind = 'kanji' | 'word';
type Entry = { card: number; baseRight: number; baseWrong: number; seed?: { at: string; due: string }; mod?: number };
type Pending = { kind: Kind; key: string; ease: 1 | 2 | 3 | 4 };
type State = {
  kanji: Record<string, Entry>;
  word: Record<string, Entry>;
  outbox: Pending[];
  sentencesMoved?: boolean;
  n4Open?: boolean;
  /** The new word cards were put in order of usefulness (wordOrder.ts): by a frequency list, or by the stand-in */
  wordsOrdered?: 'frequency' | 'stand-in';
  lastRun?: string;
  lastError?: string;
};

const FILE = path.join(DATA_DIR, 'anki-learn.json');
const state: State = readJsonKeepingDamaged<State>(FILE, () => ({ kanji: {}, word: {}, outbox: [] }));
state.kanji ??= {};
state.word ??= {};
state.outbox ??= [];
const save = () => writeJsonAtomic(FILE, state);

export const WORD_MODEL = 'Horu Word';
const TRACKS = {
  kanji: { model: KANJI_MODEL, field: 'Kanji', skill: getSkill, apply: applyAnkiSkill },
  word: { model: WORD_MODEL, field: 'Word', skill: getWordSkill, apply: applyAnkiWordSkill },
} as const;

// ---- the word note type ----

// One template for both sides: the word with its furigana (field WordFurigana, the plain word when it is empty).
const RUBY = `{{#WordFurigana}}{{WordFurigana}}{{/WordFurigana}}{{^WordFurigana}}{{Word}}{{/WordFurigana}}`;
// The front hides the furigana so the reading can be recalled; a tap on the word shows them. The back shows them.
const WORD_FRONT = `<div class="word peek" onclick="this.classList.toggle('show')">${RUBY}</div>
<div class="tap">tap the word for furigana</div>`;
const WORD_BACK = `<div class="word">${RUBY}</div><hr id="answer">
<div class="reading">{{Reading}}</div>
<div class="meaning">{{Meaning}}</div>
<div class="level">{{Level}}</div>
{{tts ja_JP:Reading}}`;
const WORD_CSS = `.card { font-family: "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif; text-align: center; background: #fafafa; color: #1d1d1f; }
.nightMode.card, .night_mode .card { background: #1e1e1e; color: #eee; }
.word { font-size: 52px; margin: 28px 0; }
.word rt { font-size: 18px; color: #868e96; }
.peek rt { visibility: hidden; }
.peek.show rt { visibility: visible; }
.tap { font-size: 12px; color: #adb5bd; }
.reading { font-size: 28px; margin: 8px 0; }
.meaning { font-size: 22px; margin: 10px 0; }
.level { font-size: 12px; color: #868e96; margin-top: 16px; }`;

async function ensureWordModel(): Promise<void> {
  const models = await invoke<string[]>('modelNames');
  if (!models.includes(WORD_MODEL)) {
    await invoke('createModel', {
      modelName: WORD_MODEL,
      inOrderFields: ['Word', 'Reading', 'Meaning', 'Level', 'WordFurigana'],
      css: WORD_CSS,
      isCloze: false,
      cardTemplates: [{ Name: 'Word', Front: WORD_FRONT, Back: WORD_BACK }],
    });
    log.info('Created Anki note type', WORD_MODEL);
    return;
  }
  // A note type from before the furigana: add the field.
  const fields = await invoke<string[]>('modelFieldNames', { modelName: WORD_MODEL });
  if (!fields.includes('WordFurigana')) {
    await invoke('modelFieldAdd', { modelName: WORD_MODEL, fieldName: 'WordFurigana' });
    log.info('Anki note type', WORD_MODEL, 'got the field WordFurigana');
  }
  // The templates and the style follow this file (a change here reaches Anki with the next sync).
  const templates = await invoke<Record<string, { Front: string; Back: string }>>('modelTemplates', { modelName: WORD_MODEL });
  if (templates.Word?.Front !== WORD_FRONT || templates.Word?.Back !== WORD_BACK) {
    await invoke('updateModelTemplates', { model: { name: WORD_MODEL, templates: { Word: { Front: WORD_FRONT, Back: WORD_BACK } } } });
    log.info('Anki note type', WORD_MODEL, 'has new templates');
  }
  const { css } = await invoke<{ css: string }>('modelStyling', { modelName: WORD_MODEL });
  if (css !== WORD_CSS) await invoke('updateModelStyling', { model: { name: WORD_MODEL, css: WORD_CSS } });
}

/** Fills WordFurigana of the word notes that have none yet (the cards made before it existed). */
async function fillFurigana(index: Map<string, CardInfo>): Promise<number> {
  const todo = [...index.values()].filter((r) => !r.fields.WordFurigana?.value.trim() && r.fields.Reading?.value.trim());
  for (let i = 0; i < todo.length; i += 200) {
    await invoke('multi', {
      actions: todo.slice(i, i + 200).map((r) => ({
        action: 'updateNoteFields',
        params: { note: { id: r.note, fields: { WordFurigana: wordFurigana(r.fields.Word.value.trim(), r.fields.Reading.value.trim()) } } },
      })),
    });
  }
  if (todo.length) log.info(`Anki: furigana added to ${todo.length} word cards`);
  return todo.length;
}

// ---- Learn data (JLPT words), built by learnData.ts ----

let learnCache: { mtime: number; data: LearnData } | undefined;
function learnData(): LearnData {
  const file = path.join(DICT_DIR, 'learn.json');
  try {
    const mtime = fs.statSync(file).mtimeMs;
    if (learnCache?.mtime !== mtime) learnCache = { mtime, data: JSON.parse(fs.readFileSync(file, 'utf8')) as LearnData };
    return learnCache.data;
  } catch {
    return { kanji: {}, words: [] };
  }
}
const jlptWords = (): JlptWord[] => learnData().words;

/** How early a word should come: a frequency list you imported if it has the word, else wordOrder.ts's stand-in. */
function wordScorer(): (word: string) => number {
  const kanji: Record<string, KanjiLevel> = learnData().kanji;
  const index = lookupIndex();
  return (word) => {
    const rank = lookupDictionaries([word])[word]?.freq?.rank;
    const entries = index?.get(word);
    return wordScore(word, kanji, { rank, common: entries ? entries.some((e) => e[2] === 1) : undefined });
  };
}

// ---- Anki ----

const FIELDS = ['cardId', 'fields', 'type', 'queue', 'interval', 'due', 'reps', 'lapses', 'mod', 'note', 'deckName', 'modelName'];

/** Every card of a note type, by its key (the kanji or word). */
async function indexCards(kind: Kind): Promise<Map<string, CardInfo>> {
  const { model, field } = TRACKS[kind];
  const ids = await invoke<number[]>('findCards', { query: `"note:${model}"` });
  const out = new Map<string, CardInfo>();
  for (let i = 0; i < ids.length; i += 500) {
    for (const row of await invoke<CardInfo[]>('cardsInfo', { cards: ids.slice(i, i + 500), fields: FIELDS })) {
      const key = row.fields[field]?.value.trim();
      if (key) out.set(key, row);
    }
  }
  return out;
}

async function addNotes(notes: Record<string, unknown>[], keyField: string): Promise<number> {
  // One note per key: the lists can hold a word twice (two readings), and a duplicate fails the whole batch.
  const seen = new Set<string>();
  const unique = notes.filter((n) => {
    const key = (n.fields as Record<string, string>)[keyField];
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  let added = 0;
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    try {
      added += (await invoke<(number | null)[]>('addNotes', { notes: batch })).filter(Boolean).length;
    } catch {
      // A note Anki sees as a duplicate (already there under another deck) must not stop the others.
      for (const note of batch) {
        try {
          await invoke('addNote', { note });
          added++;
        } catch (err) {
          log.debug('Anki note skipped', (note.fields as Record<string, string>)[keyField], (err as Error).message);
        }
      }
    }
  }
  return added;
}

/** An example word for a kanji: the easiest JLPT word that has it. */
function exampleFor(kanji: string, words: JlptWord[]): string {
  const hits = words.filter((w) => w[0].includes(kanji)).sort((a, b) => b[3] - a[3] || a[0].length - b[0].length);
  return hits[0] ? `${hits[0][0]}【${hits[0][1]}】<br><span style="font-size:15px;color:#868e96">${escapeHtml(hits[0][2])}</span>` : '';
}

async function ensureStructure(): Promise<void> {
  await ensureKanjiModel();
  await ensureWordModel();
  await ensureDeck(DECK_KANJI, NEW_PER_DAY.kanji);
  await ensureDeck(wordDeck(5), NEW_PER_DAY.word);
  // N4 opens once N5 is nearly done (see openN4); until then no new N4 cards a day.
  await ensureDeck(wordDeck(4), state.n4Open ? NEW_PER_DAY.word : 0);
}

/** One time: the sentence cards move into Horu::Sätze, and that becomes the deck new sentence cards go to. */
async function moveSentences(): Promise<void> {
  if (state.sentencesMoved) return;
  const old = getSettings().deckName;
  await ensureDeck(DECK_SENTENCES);
  if (old !== DECK_SENTENCES) {
    const ids = await invoke<number[]>('findCards', { query: `"note:${SENTENCE_MODEL}" -"deck:${DECK_SENTENCES}"` });
    if (ids.length) await invoke('changeDeck', { cards: ids, deck: DECK_SENTENCES });
    updateSettings({ deckName: DECK_SENTENCES });
    if (!(await invoke<number[]>('findCards', { query: `"deck:${old}"` })).length) await invoke('deleteDecks', { decks: [old], cardsToo: true });
    log.info(`Anki: sentence cards moved from "${old}" to "${DECK_SENTENCES}" (${ids.length})`);
  }
  state.sentencesMoved = true;
  save();
}

/**
 * One time (and once more when a frequency list gets imported): the word cards that are still new are made again in the order of wordOrder.ts (the most useful first)
 * instead of the order of the JLPT lists. Anki cannot move a card through AnkiConnect, so the cards that were never
 * answered are deleted here and the next step (buildCards) adds them again in order. A card with any review, one
 * that is not in the list any more, or one that is not in a Horu word deck stays as it is.
 */
async function orderNewWords(): Promise<void> {
  const byFrequency = listDicts().some((d) => d.counts.freq > 0);
  if (state.wordsOrdered === 'frequency' || (state.wordsOrdered && !byFrequency)) return;
  const known = new Set(jlptWords().map((w) => w[0]));
  const ids = await invoke<number[]>('findCards', { query: `"note:${WORD_MODEL}" is:new` });
  const rows: CardInfo[] = [];
  for (let i = 0; i < ids.length; i += 500) rows.push(...(await invoke<CardInfo[]>('cardsInfo', { cards: ids.slice(i, i + 500), fields: FIELDS })));
  const candidates = rows.filter((r) => /^Horu::Wörter::N[45]$/.test(r.deckName) && known.has(r.fields.Word?.value.trim() ?? ''));
  const untouched: CardInfo[] = [];
  for (let i = 0; i < candidates.length; i += 300) {
    const part = candidates.slice(i, i + 300);
    const logs = await invoke<Record<string, unknown[]>>('getReviewsOfCards', { cards: part.map((r) => String(r.cardId)) });
    untouched.push(...part.filter((r) => r.reps === 0 && !(logs[String(r.cardId)] ?? []).length));
  }
  if (untouched.length) await invoke('deleteNotes', { notes: [...new Set(untouched.map((r) => r.note))] });
  log.info(`Anki: ${untouched.length} unanswered word cards are made again in order of usefulness (${byFrequency ? 'by the frequency list' : 'by the stand-in, no frequency list imported'})`);
  state.wordsOrdered = byFrequency ? 'frequency' : 'stand-in';
  save();
}

/** N4 words start coming once only a few N5 words are still new. */
async function openN4(): Promise<void> {
  if (state.n4Open) return;
  const left = (await invoke<number[]>('findCards', { query: `"deck:${wordDeck(5)}" is:new` })).length;
  const total = (await invoke<number[]>('findCards', { query: `"deck:${wordDeck(5)}"` })).length;
  if (!total || left > 50) return;
  const config = await invoke<{ new: { perDay: number } }>('getDeckConfig', { deck: wordDeck(4) });
  config.new.perDay = NEW_PER_DAY.word;
  await invoke('saveDeckConfig', { config });
  state.n4Open = true;
  save();
  log.info('Anki: N4 words open (N5 is nearly done)');
}

// ---- cards ----

async function buildCards(kind: Kind, index: Map<string, CardInfo>): Promise<number> {
  const skill = TRACKS[kind].skill();
  const learned = Object.keys(skill).filter((k) => skill[k].box > 0 && !index.has(k));
  const words = jlptWords();
  const notes: Record<string, unknown>[] = [];
  if (kind === 'kanji') {
    const dic = await loadKanjidic();
    for (const k of learned) {
      const info = dic[k];
      if (!info) continue;
      notes.push({
        deckName: DECK_KANJI,
        modelName: KANJI_MODEL,
        fields: { Kanji: k, Meanings: info.meanings.join(', '), Onyomi: info.on.join('、'), Kunyomi: info.kun.join('、'), Example: exampleFor(k, words) },
        options: { allowDuplicate: false },
        tags: ['horu', 'kanji'],
      });
    }
  } else {
    const have = new Set(index.keys());
    const note = (w: JlptWord) => ({
      deckName: wordDeck(w[3]),
      modelName: WORD_MODEL,
      fields: { Word: w[0], Reading: w[1], Meaning: escapeHtml(w[2]), Level: `JLPT N${w[3]}`, WordFurigana: wordFurigana(w[0], w[1]) },
      options: { allowDuplicate: false },
      tags: ['horu', `jlpt-n${w[3]}`],
    });
    const wanted = new Set(learned);
    const score = wordScorer();
    for (const w of sortWords(words, (x) => score(x[0]))) {
      if ((w[3] === 5 || w[3] === 4 || wanted.has(w[0])) && !have.has(w[0])) {
        if (w[3] !== 5 && w[3] !== 4) await ensureDeck(wordDeck(w[3]), 0);
        notes.push(note(w));
      }
    }
  }
  return notes.length ? addNotes(notes, TRACKS[kind].field) : 0;
}

/** A card Horu has progress for but Anki has not seen yet becomes a review card with the interval of its box. */
async function seedCards(kind: Kind, index: Map<string, CardInfo>): Promise<number> {
  const skill = TRACKS[kind].skill();
  const today = dayKey(Date.now());
  let seeded = 0;
  for (const [key, row] of index) {
    const s = skill[key];
    if (row.type !== 0 || !s || s.box <= 0) continue;
    const interval = intervalForBox(s.box);
    const at = s.at || today;
    const days = Math.max(0, daysFrom(today, addDays(at, interval)));
    await invoke('setDueDate', { cards: [row.cardId], days: String(days) });
    // The interval and counters of a review card; a few lapses at most, so one slip does not make it a leech.
    await invoke('setSpecificValueOfCard', {
      card: row.cardId,
      keys: ['ivl', 'reps', 'lapses', 'factor'],
      newValues: [interval, s.right + s.wrong, Math.min(s.wrong, 2), 2500],
      warning_check: true,
    });
    state[kind][key] = { card: row.cardId, baseRight: s.right, baseWrong: s.wrong, seed: { at, due: addDays(today, days) } };
    seeded++;
  }
  if (seeded) save();
  return seeded;
}

/** Answers the rounds Horu did, for the cards that are due in Anki (a round in advance changes nothing there). */
async function flushOutbox(indexes: Record<Kind, Map<string, CardInfo>>): Promise<number> {
  const pending = new Map(state.outbox.map((p) => [`${p.kind}:${p.key}`, p]));
  state.outbox = [];
  save();
  if (!pending.size) return 0;
  const rows = [...pending.values()]
    .map((p) => ({ p, row: indexes[p.kind].get(p.key) }))
    .filter((x): x is { p: Pending; row: CardInfo } => !!x.row && x.row.type !== 0);
  if (!rows.length) return 0;
  const due = new Set(await invoke<number[]>('findCards', { query: `cid:${rows.map((x) => x.row.cardId).join(',')} is:due` }));
  const answers = rows.filter((x) => due.has(x.row.cardId)).map((x) => ({ cardId: x.row.cardId, ease: x.p.ease }));
  if (!answers.length) return 0;
  await invoke('answerCards', { answers });
  for (const x of rows) if (state[x.p.kind][x.p.key]) state[x.p.kind][x.p.key].mod = undefined; // read it again
  save();
  return answers.length;
}

/** Anki's state of every answered card, laid over Horu's skill (Anki wins unless Horu has a later round on its way). */
async function pullSkill(kind: Kind, index: Map<string, CardInfo>): Promise<number> {
  const todo: [string, CardInfo][] = [];
  for (const [key, row] of index) {
    if (row.type === 0) continue;
    const st = (state[kind][key] ??= { card: row.cardId, baseRight: 0, baseWrong: 0 });
    st.card = row.cardId;
    if (st.mod !== row.mod) todo.push([key, row]);
  }
  const entries: SkillMap = {};
  for (let i = 0; i < todo.length; i += 300) {
    const part = todo.slice(i, i + 300);
    const logs = await invoke<Record<string, AnkiReview[]>>('getReviewsOfCards', { cards: part.map(([, r]) => String(r.cardId)) });
    for (const [key, row] of part) {
      const st = state[kind][key];
      const skill = skillFromAnki(row, logs[String(row.cardId)] ?? [], { right: st.baseRight, wrong: st.baseWrong }, st.seed, dayKey);
      if (skill) entries[key] = skill;
      st.mod = row.mod;
    }
  }
  if (todo.length) {
    TRACKS[kind].apply(entries);
    save();
  }
  return Object.keys(entries).length;
}

// ---- the cycle ----

let running: Promise<void> | undefined;
let timer: NodeJS.Timeout | undefined;
const result: Record<string, number> = {};

async function runCycle(): Promise<void> {
  await ensureAnki();
  await invoke('sync').catch((e) => log.warn('AnkiWeb sync before Learn sync failed:', (e as Error).message));
  await moveSentences();
  await ensureStructure();
  await orderNewWords();
  const index: Record<Kind, Map<string, CardInfo>> = { kanji: await indexCards('kanji'), word: await indexCards('word') };
  const done = { answered: await flushOutbox(index), created: 0, seeded: 0, pulled: 0 };
  await fillFurigana(index.word);
  for (const kind of ['kanji', 'word'] as const) {
    const created = await buildCards(kind, index[kind]);
    if (created) index[kind] = await indexCards(kind);
    done.created += created;
    const seeded = await seedCards(kind, index[kind]);
    if (seeded) index[kind] = await indexCards(kind);
    done.seeded += seeded;
  }
  if (done.answered) for (const kind of ['kanji', 'word'] as const) index[kind] = await indexCards(kind);
  await openN4();
  for (const kind of ['kanji', 'word'] as const) done.pulled += await pullSkill(kind, index[kind]);
  Object.assign(result, done, { kanjiCards: index.kanji.size, wordCards: index.word.size });
  // Cards made or answered here reach the phone through AnkiWeb; the analytics see the new reviews.
  if (done.created || done.seeded || done.answered) await invoke('sync').catch((e) => log.warn('AnkiWeb sync after Learn sync failed:', (e as Error).message));
  void refreshAnki().catch(() => undefined);
  log.info(`Anki Learn sync: ${JSON.stringify(done)}`);
}

/** Runs the sync now (one at a time). Does nothing while "Anki follows Learn mode" is off. */
export function learnSync(): Promise<void> {
  if (!getSettings().ankiLearn) return Promise.resolve();
  running ??= runCycle()
    .then(() => {
      state.lastRun = new Date().toISOString();
      state.lastError = undefined;
      save();
    })
    .catch((err: Error) => {
      state.lastError = err.message;
      save();
      log.warn('Anki Learn sync failed:', err.message);
    })
    .finally(() => (running = undefined));
  return running;
}

/** Shortly from now, so a few rounds in a row make one sync. */
export function requestLearnSync(delayMs = 8000): void {
  if (!getSettings().ankiLearn) return;
  clearTimeout(timer);
  timer = setTimeout(() => void learnSync(), delayMs);
  timer.unref();
}

/** The rounds the phone just sent (the skill before and after merging them) wait to be answered in Anki. */
export function queueAnswers(kind: Kind, before: SkillMap, after: SkillMap): void {
  if (!getSettings().ankiLearn) return;
  let any = false;
  for (const [key, s] of Object.entries(after)) {
    if (s === before[key]) continue;
    const ease = answerFor(before[key], s);
    if (!ease) continue;
    state.outbox.push({ kind, key, ease });
    any = true;
  }
  if (any) {
    save();
    requestLearnSync();
  }
}

export function startLearnSync(): void {
  setTimeout(() => void learnSync(), 60_000).unref();
  setInterval(() => void learnSync(), 30 * 60_000).unref();
}

export function learnStatus() {
  return {
    enabled: getSettings().ankiLearn,
    running: running !== undefined,
    lastRun: state.lastRun,
    lastError: state.lastError,
    waiting: state.outbox.length,
    n4Open: !!state.n4Open,
    last: result,
  };
}
