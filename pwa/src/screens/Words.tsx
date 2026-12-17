import { useEffect, useRef, useState } from 'react';
import { loadLearnData } from '../lib/learnData.ts';
import { loadCollection, today } from '../lib/kanjiSkill.ts';
import { animeWords, gradeWord, loadWordSkill, markKnownByEar, markedSentences, wordMarks, type WordMarks } from '../lib/wordSkill.ts';
import { setWordStatus } from '../lib/words.ts';
import { addLearned, leftToday, setKanjiPath, setWordPath, wordPath, wordsPerDay } from '../lib/learnPrefs.ts';
import { kanjiOf } from '../../../shared/kanji.ts';
import { alignReading } from '../../../shared/furigana.ts';
import { lookupForm } from '../lib/japanese.ts';
import { navigate } from '../lib/hooks.ts';
import { Nav } from '../components/Nav.tsx';
import { SpeakButton } from '../components/SpeakButton.tsx';
import { ExplainButton } from '../components/SentenceSheet.tsx';
import { dueKanji, levelOf, type SkillMap } from '../../../shared/kanjiSkill.ts';
import { JLPT_LEVELS } from '../../../shared/kanjiPath.ts';
import { meaningChoices, toCheck, wordOrder, type Grade, type WordPath } from '../../../shared/wordSkill.ts';
import type { JlptWord } from '../../../shared/learnData.ts';

// The Words tab of Learn mode, built like the Kanji tab: where new words come from (a JLPT level, words written with
// kanji you have stamped, or the unknown words of your own marks), a lesson of new words up to the daily goal, and
// the reviews that are due. New words are cards you grade yourself; reviews switch between that, picking the meaning
// and picking the word you hear. The example sentence comes from your own marks when one has the word.

/** A word to learn: JLPT words come with reading and meaning, words of your marks get them from the dictionary. */
type Item = { word: string; reading?: string; meaning?: string; level?: number; sentence?: string };

const fromJlpt = (w: JlptWord, sentence?: string): Item => ({ word: w[0], reading: w[1], meaning: w[2], level: w[3], sentence });

/** words (the tab), words/learn[/more], words/review, words/check/<5|4>. */
export function Words({ sub, extra }: { sub?: string; extra?: string }) {
  if (sub === 'learn' || sub === 'review') return <Session review={sub === 'review'} more={extra === 'more'} />;
  if (sub === 'check') return <Check level={extra === '4' ? 4 : 5} />;
  return <Home />;
}

type HomeData = { words: JlptWord[]; skill: SkillMap; kanji: SkillMap; marks: WordMarks };

async function loadHome(): Promise<HomeData> {
  const [data, skill, collection] = await Promise.all([loadLearnData(), loadWordSkill(), loadCollection()]);
  const marks = await wordMarks(
    data.words.map((w) => w[0]),
    skill,
  );
  return { words: data.words, skill, kanji: collection.skill, marks };
}

const PATHS: { kind: WordPath['kind']; label: string }[] = [
  { kind: 'jlpt', label: 'JLPT' },
  { kind: 'kanji', label: 'With my kanji' },
  { kind: 'anime', label: 'My anime' },
];

function Home() {
  const [data, setData] = useState<HomeData>();
  const [error, setError] = useState<string>();
  const [path, setPath] = useState<WordPath>(wordPath);
  const [anime, setAnime] = useState<Item[]>();

  useEffect(() => {
    loadHome().then(setData, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    if (path.kind === 'anime' && !anime && data)
      void markedSentences()
        .then(animeWords)
        .then((cards) => setAnime(cards.filter((c) => !data.skill[c.word]).map((c) => ({ word: c.word, sentence: c.sentence }))));
  }, [path, anime, data]);

  function choose(p: WordPath) {
    setWordPath(p);
    setPath(p);
  }

  const due = data ? dueKanji(data.skill, today()).length : 0;
  const next: Item[] = !data ? [] : path.kind === 'anime' ? (anime ?? []) : wordOrder(path, data.words, (w) => data.marks.skip.has(w), data.kanji, (w) => data.marks.missed.has(w)).map((w) => fromJlpt(w));
  const left = leftToday('words');
  const checks = data
    ? [5, 4].map((level) => ({ level, left: toCheck(level, data.words, (w) => data.marks.checked.has(w)).length, total: toCheck(level, data.words, () => false).length }))
    : [];
  const missedCount = data?.marks.missed.size ?? 0;
  const progress = data
    ? JLPT_LEVELS.map((level) => {
        const words = toCheck(level, data.words, () => false);
        return { level, done: words.filter((w) => levelOf(data.skill[w[0]]) > 0).length, total: words.length };
      })
    : [];

  return (
    <div>
      <Nav />
      <h1>Words</h1>
      {error && <div className="banner error">{error}</div>}
      {!data && !error && (
        <p className="muted row small" style={{ marginTop: 24 }}>
          <span className="spinner" /> Loading the word lists…
        </p>
      )}
      {data && (
        <>
          {due > 0 && (
            <button className="list-item action-row" style={{ marginTop: 12 }} onClick={() => navigate('words/review')}>
              Review {due} due {due === 1 ? 'word' : 'words'}
            </button>
          )}
          {checks.some((c) => c.left) && (
            <>
              <h2>Check what you know</h2>
              <div className="group">
                {checks.map((c) => (
                  <button key={c.level} className="list-item jlpt-row" disabled={!c.left} onClick={() => navigate(`words/check/${c.level}`)}>
                    <b>N{c.level}</b>
                    <div className="grow">
                      <div className="jlpt-bar">
                        <i style={{ width: `${((c.total - c.left) / c.total) * 100}%` }} />
                      </div>
                    </div>
                    <span className="muted small num">{c.left ? `${c.total - c.left} / ${c.total} checked` : 'checked'}</span>
                  </button>
                ))}
              </div>
              <p className="hint">
                Horu counts N5 and N4 as known until you check them. Tap through: what you know becomes Known, what you do not is learned first, and a word you know only by ear brings its kanji to Kanji → My words
                {missedCount ? ` (${missedCount} so far)` : ''}.
              </p>
            </>
          )}
          <h2>New words from</h2>
          <div className="segmented" role="radiogroup" aria-label="Where new words come from">
            {PATHS.map((p) => (
              <button
                key={p.kind}
                role="radio"
                aria-checked={path.kind === p.kind}
                className={path.kind === p.kind ? 'on' : ''}
                onClick={() => choose(p.kind === 'jlpt' ? { kind: 'jlpt', level: progress.find((x) => x.done < x.total)?.level ?? 5 } : ({ kind: p.kind } as WordPath))}
              >
                {p.label}
              </button>
            ))}
          </div>
          {path.kind === 'jlpt' && (
            <div className="chip-row">
              {JLPT_LEVELS.map((l) => (
                <button key={l} className={`small${path.level === l ? ' on' : ''}`} onClick={() => choose({ kind: 'jlpt', level: l })}>
                  N{l}
                </button>
              ))}
            </div>
          )}
          <p className="hint" style={{ marginTop: 10 }}>
            {path.kind === 'kanji'
              ? 'Words written only with kanji you have stamped: the easiest JLPT level first.'
              : path.kind === 'anime'
                ? 'Words from the sentences you marked that you do not know yet, the most often met first.'
                : 'The JLPT list in its own order. Words you set to Known or Ignore are left out.'}
          </p>
          {path.kind === 'anime' && !anime ? (
            <p className="muted row small">
              <span className="spinner" /> Reading your marks…
            </p>
          ) : next.length ? (
            <>
              <div className="group">
                {next.slice(0, 5).map((w) => (
                  <div key={w.word} className="list-item">
                    <span className="jp lesson-word">{w.word}</span>
                    <span className="grow hint">{w.meaning ?? w.sentence}</span>
                  </div>
                ))}
              </div>
              <button className="primary block" style={{ marginTop: 12 }} onClick={() => navigate(left ? 'words/learn' : 'words/learn/more')}>
                {left ? `Learn ${left} new words` : `Today's ${wordsPerDay()} are done · learn ${wordsPerDay()} more`}
              </button>
            </>
          ) : (
            <p className="hint">{path.kind === 'kanji' ? 'No JLPT word left that uses only kanji you have stamped. Learn more kanji, or pick a JLPT level.' : 'Nothing left here. Pick another source.'}</p>
          )}
          <h2>By JLPT level</h2>
          <div className="group">
            {progress.map((x) => (
              <button key={x.level} className="list-item jlpt-row" onClick={() => choose({ kind: 'jlpt', level: x.level })}>
                <b>N{x.level}</b>
                <div className="grow">
                  <div className="jlpt-bar">
                    <i style={{ width: `${x.total ? (x.done / x.total) * 100 : 0}%` }} />
                  </div>
                </div>
                <span className="muted small num">
                  {x.done} / {x.total}
                </span>
              </button>
            ))}
          </div>
          <p className="footnote">A word you learn here gets the same status as when you tap it in a text (1, 2, 3, then Known after about two weeks), so the anime side knows it too.</p>
        </>
      )}
    </div>
  );
}

type Card = Item & { kind: 'recall' | 'meaning' | 'listen'; options?: string[] };
type SessionData = { skill: SkillMap; queue: Card[]; total: number };

async function loadSession(review: boolean, more: boolean): Promise<SessionData> {
  const [data, skill, collection, sentences] = await Promise.all([loadLearnData(), loadWordSkill(), loadCollection(), markedSentences()]);
  const byWord = new Map(data.words.map((w) => [w[0], w]));
  const sentenceWith = (word: string) => sentences.find((s) => s.includes(word));
  let items: Item[];
  if (review) {
    items = dueKanji(skill, today())
      .slice(0, 30)
      .map((w) => (byWord.get(w) ? fromJlpt(byWord.get(w)!, sentenceWith(w)) : { word: w, sentence: sentenceWith(w) }));
  } else {
    const path = wordPath();
    const count = more ? wordsPerDay() : leftToday('words');
    if (path.kind === 'anime') {
      const cards = (await animeWords(sentences)).filter((c) => !skill[c.word]);
      items = cards.slice(0, count).map((c) => ({ word: c.word, sentence: c.sentence }));
    } else {
      const marks = await wordMarks(
        data.words.map((w) => w[0]),
        skill,
      );
      items = wordOrder(path, data.words, (w) => marks.skip.has(w), collection.skill, (w) => marks.missed.has(w))
        .slice(0, count)
        .map((w) => fromJlpt(w, sentenceWith(w[0])));
    }
  }
  // Fill in what the dictionary knows for words that came without reading or meaning.
  for (const it of items) {
    if (it.reading && it.meaning) continue;
    const entry = (await lookupForm(it.word).catch(() => []))[0];
    it.reading ??= entry?.kana[0];
    it.meaning ??= entry?.senses.slice(0, 3).join('; ');
  }
  const pool = data.words.filter((w) => w[3] >= 3);
  const queue: Card[] = items.map((it) => {
    const right = skill[it.word]?.right ?? 0;
    // New words are cards; reviews take turns between the card, the meaning and the sound.
    const kind: Card['kind'] = !review || !it.meaning ? 'recall' : (['recall', 'meaning', 'listen'] as const)[right % 3];
    const jlpt: JlptWord = [it.word, it.reading ?? it.word, it.meaning ?? '', it.level ?? 5];
    if (kind === 'meaning') return { ...it, kind, options: meaningChoices(jlpt, pool) };
    if (kind === 'listen') {
      const others = pool.filter((w) => w[0] !== it.word && w[0].length === it.word.length).sort(() => Math.random() - 0.5).slice(0, 3).map((w) => w[0]);
      return others.length === 3 ? { ...it, kind, options: [it.word, ...others].sort(() => Math.random() - 0.5) } : { ...it, kind: 'recall' };
    }
    return { ...it, kind };
  });
  return { skill, queue, total: queue.length };
}

function Session({ review, more }: { review: boolean; more: boolean }) {
  const [data, setData] = useState<SessionData>();
  const [error, setError] = useState<string>();
  const [shown, setShown] = useState(false);
  const [chosen, setChosen] = useState<string>();
  const [done, setDone] = useState(0);

  useEffect(() => {
    setData(undefined);
    setDone(0);
    loadSession(review, more).then(setData, (e: Error) => setError(e.message));
  }, [review, more]);

  const back = <Nav back="Words" to="words" title={data?.queue.length ? `${done + 1} of ${data.total}` : undefined} />;
  if (error)
    return (
      <div>
        {back}
        <div className="banner error">{error}</div>
      </div>
    );
  if (!data)
    return (
      <div>
        {back}
        <p className="muted row small" style={{ marginTop: 24 }}>
          <span className="spinner" /> {review ? 'Finding the words that are due…' : 'Choosing your next words…'}
        </p>
      </div>
    );

  const card = data.queue[0];
  if (!card)
    return (
      <div>
        <Nav back="Words" to="words" />
        <div className="quiz-done">
          <p className="serif" style={{ fontSize: 28, margin: '24px 0 4px' }}>
            {data.total ? (review ? `${data.total} words reviewed` : `${data.total} new words`) : review ? 'Nothing due' : 'Nothing new here'}
          </p>
          <p className="muted small">
            {data.total
              ? 'They come back under Today → Reviews when their wait is over.'
              : review
                ? 'Words come back here when their wait is over.'
                : !more && leftToday('words') === 0
                  ? `You learned your ${wordsPerDay()} new words for today.`
                  : 'Pick another source in the Words tab.'}
          </p>
          <div className="row" style={{ gap: 8, marginTop: 20 }}>
            {!review && !more && leftToday('words') === 0 && (
              <button className="grow" onClick={() => navigate('words/learn/more')}>
                Learn {wordsPerDay()} more
              </button>
            )}
            <button className="primary grow" onClick={() => navigate('today')}>
              Today
            </button>
          </div>
        </div>
      </div>
    );

  async function grade(g: Grade) {
    const skill = await gradeWord(data!.skill, card.word, g);
    if (!review && g !== 'again') addLearned('words', card.word);
    // Again: the card comes back at the end of this session, as a card.
    const rest = data!.queue.slice(1);
    const queue = g === 'again' ? [...rest, { ...card, kind: 'recall' as const, options: undefined }] : rest;
    setData({ ...data!, skill, queue });
    if (g !== 'again') setDone((n) => n + 1);
    setShown(false);
    setChosen(undefined);
  }

  function choose(option: string, answer: string) {
    if (chosen !== undefined) return;
    setChosen(option);
    setShown(true);
    setTimeout(() => void grade(option === answer ? 'good' : 'again'), option === answer ? 700 : 1800);
  }

  const short = (m?: string) => (m ?? '').split(/[;,]/)[0].trim();
  const marked = card.sentence?.split(card.word);
  return (
    <div>
      {back}
      <div className="word-card">
        {card.kind === 'listen' && !shown ? (
          <div className="center" style={{ margin: '24px 0' }}>
            <SpeakButton key={card.word} text={card.reading ?? card.word} label="Play the word" className="primary" />
            <p className="hint">Which word do you hear?</p>
          </div>
        ) : (
          <div className="jp word-big">{card.word}</div>
        )}
        {shown && (
          <>
            <div className="jp word-reading">
              {card.reading} <SpeakButton text={card.reading ?? card.word} className="icon-btn ghost" />
            </div>
            <p className="word-meaning">{card.meaning ?? 'Not in the dictionary.'}</p>
          </>
        )}
        {card.sentence && (shown || card.kind === 'recall') && (
          <p className="jp word-sentence">
            {marked && marked.length > 1 ? (
              <>
                {marked[0]}
                <u>{card.word}</u>
                {marked.slice(1).join(card.word)}
              </>
            ) : (
              card.sentence
            )}
          </p>
        )}
        {/* Not before the answer is out, and not on a choice card: it moves on by itself. */}
        {card.kind === 'recall' && shown && card.sentence && (
          <div className="center">
            <ExplainButton key={card.word} input={{ text: card.sentence, context: [], source: 'A word review' }} />
          </div>
        )}
      </div>

      {card.kind === 'recall' &&
        (shown ? (
          <div className="grade-row">
            {(['again', 'hard', 'good', 'easy'] as const).map((g) => (
              <button key={g} className={g === 'good' ? 'primary' : ''} onClick={() => void grade(g)}>
                {g[0].toUpperCase() + g.slice(1)}
              </button>
            ))}
          </div>
        ) : (
          <button className="block" onClick={() => setShown(true)}>
            Show reading and meaning
          </button>
        ))}

      {card.kind !== 'recall' && (
        <div className="quiz-options" style={{ marginTop: 12 }}>
          {card.options!.map((o) => {
            const answer = card.kind === 'meaning' ? short(card.meaning) : card.word;
            const state = chosen === undefined ? '' : o === answer ? ' right' : o === chosen ? ' wrong' : ' dim';
            return (
              <button key={o} className={`quiz-option${card.kind === 'listen' ? ' jp' : ''}${state}`} disabled={chosen !== undefined} onClick={() => choose(o, answer)}>
                {o}
              </button>
            );
          })}
        </div>
      )}
      {card.kind === 'recall' && !shown && <p className="hint center">Think of the reading and the meaning, then check. Grade yourself honestly: Again brings it back in this lesson.</p>}
    </div>
  );
}

const CHUNK = 50;

type Answer = 'known' | 'ear' | 'unknown';

/** Saves one answer of the check: Known, known by ear (box 2, see markKnownByEar) or New, all as if set by hand. */
const save = (word: string, a: Answer) => (a === 'ear' ? markKnownByEar(word) : setWordStatus(word, a === 'known' ? 4 : 0));

/**
 * The N5/N4 check: a word at a time, *Know it*, *Don't know* or, for a word with kanji, *Know it, not the kanji*, as
 * fast as you can tap. The answers override the JLPT baseline of the known-words estimate. The word before stays on
 * screen with its reading and meaning; it is saved only when the next answer comes (or the round ends), so *Undo*
 * leaves nothing behind.
 */
function Check({ level }: { level: 5 | 4 }) {
  const [queue, setQueue] = useState<JlptWord[]>();
  const [error, setError] = useState<string>();
  const [answered, setAnswered] = useState<{ word: JlptWord; answer: Answer }[]>([]);
  const [left, setLeft] = useState(0);
  const [round, setRound] = useState(0);
  const [ruby, setRuby] = useState(false);
  const pending = useRef<{ word: JlptWord; answer: Answer }>();

  // The last answer is saved when the screen goes, whichever way.
  useEffect(
    () => () => {
      if (pending.current) void save(pending.current.word[0], pending.current.answer);
      pending.current = undefined;
    },
    [],
  );

  useEffect(() => {
    setQueue(undefined);
    setAnswered([]);
    (async () => {
      const [data, skill] = await Promise.all([loadLearnData(), loadWordSkill()]);
      const marks = await wordMarks(
        data.words.map((w) => w[0]),
        skill,
      );
      const all = toCheck(level, data.words, (w) => marks.checked.has(w));
      setLeft(all.length);
      setQueue(all.slice(0, CHUNK));
    })().catch((e: Error) => setError(e.message));
  }, [level, round]);

  const nav = <Nav back="Words" to="words" title={queue?.length ? `N${level} · ${answered.length + 1} of ${answered.length + queue.length}` : undefined} />;
  if (error)
    return (
      <div>
        {nav}
        <div className="banner error">{error}</div>
      </div>
    );
  if (!queue)
    return (
      <div>
        {nav}
        <p className="muted row small" style={{ marginTop: 24 }}>
          <span className="spinner" /> Loading the N{level} list…
        </p>
      </div>
    );

  function answer(a: Answer) {
    const word = queue![0];
    if (pending.current) void save(pending.current.word[0], pending.current.answer);
    pending.current = { word, answer: a };
    // The round is over: nothing left to undo, save the last one too.
    if (queue!.length === 1) {
      void save(word[0], a);
      pending.current = undefined;
    }
    setAnswered((list) => [...list, { word, answer: a }]);
    setQueue(queue!.slice(1));
    setRuby(false);
  }

  function undo() {
    const last = answered[answered.length - 1];
    pending.current = undefined;
    setAnswered((a) => a.slice(0, -1));
    setQueue([last.word, ...queue!]);
    setRuby(false);
  }

  const last = answered[answered.length - 1];
  const word = queue[0];
  if (!word) {
    const count = (a: Answer) => answered.filter((x) => x.answer === a).length;
    const missed = count('unknown');
    const ear = count('ear');
    const rest = left - answered.length;
    const list = (a: Answer) =>
      answered
        .filter((x) => x.answer === a)
        .map((x) => x.word[0])
        .join('、');
    return (
      <div>
        <Nav back="Words" to="words" />
        <div className="quiz-done">
          <p className="serif" style={{ fontSize: 26, margin: '24px 0 4px' }}>
            {count('known')} known{ear ? ` · ${ear} by ear` : ''} · {missed} to learn
          </p>
          <p className="muted small">{rest > 0 ? `${rest} N${level} words left to check, whenever you like.` : `All of N${level} is checked.`}</p>
          {missed > 0 && (
            <p className="jp hint" style={{ marginTop: 12 }}>
              <span className="muted small">To learn: </span>
              {list('unknown')}
            </p>
          )}
          {ear > 0 && (
            <p className="jp hint" style={{ marginTop: 8 }}>
              <span className="muted small">By ear, in the reviews from tomorrow: </span>
              {list('ear')}
            </p>
          )}
          <div className="row" style={{ gap: 8, marginTop: 20, flexWrap: 'wrap' }}>
            {rest > 0 && (
              <button className="grow" onClick={() => setRound((r) => r + 1)}>
                Next {Math.min(CHUNK, rest)}
              </button>
            )}
            {ear > 0 && (
              <button
                className="grow"
                onClick={() => {
                  setKanjiPath({ kind: 'words' });
                  navigate('kanji');
                }}
              >
                Their kanji
              </button>
            )}
            {missed > 0 ? (
              <button
                className="primary grow"
                onClick={() => {
                  setWordPath({ kind: 'jlpt', level });
                  navigate(leftToday('words') ? 'words/learn' : 'words/learn/more');
                }}
              >
                Learn them
              </button>
            ) : (
              <button className="primary grow" onClick={() => navigate('words')}>
                Words
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const label = (a: Answer) => (a === 'known' ? 'Known' : a === 'ear' ? 'by ear' : 'to learn');
  return (
    <div>
      {nav}
      <div className="word-card">
        {kanjiOf(word[0]).length > 0 ? (
          // Tap the word for its furigana (the furigana take their room from the start, so nothing jumps).
          <button className={`jp word-big check-word${ruby ? ' shown' : ''}`} aria-label={ruby ? word[1] : 'Show the reading'} onClick={() => setRuby((r) => !r)}>
            {alignReading(word[0], word[1]).map((part, i) =>
              part.ruby ? (
                <ruby key={i}>
                  {part.text}
                  <rt>{part.ruby}</rt>
                </ruby>
              ) : (
                <span key={i}>{part.text}</span>
              ),
            )}
          </button>
        ) : (
          <div className="jp word-big">{word[0]}</div>
        )}
        <p className="hint">
          {!kanjiOf(word[0]).length
            ? 'Do you know what it means?'
            : ruby
              ? 'Needed the reading? Then it is “Know it, not the kanji”.'
              : 'Do you know what it means and how it is read? Tap the word for its reading.'}
        </p>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="grow check-btn" onClick={() => answer('unknown')}>
          Don't know
        </button>
        <button className="primary grow check-btn" onClick={() => answer('known')}>
          Know it
        </button>
      </div>
      {kanjiOf(word[0]).length > 0 && (
        <button className="block check-ear" onClick={() => answer('ear')}>
          Know it, not the kanji
        </button>
      )}
      {last && (
        <div className="check-last">
          <span className="jp">
            {last.word[0]}
            {last.word[1] !== last.word[0] ? ` ${last.word[1]}` : ''}
          </span>
          <span className="grow muted small">
            {last.word[2].split(/[;,]/).slice(0, 2).join(', ')} · {label(last.answer)}
          </span>
          <button className="small" onClick={undo}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
