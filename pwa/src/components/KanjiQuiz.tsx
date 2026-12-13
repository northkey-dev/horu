import { useEffect, useState } from 'react';
import { loadKanjidic } from '../lib/japanese.ts';
import { animeKanji, loadCollection, saveRound, today, type Collection } from '../lib/kanjiSkill.ts';
import { navigate } from '../lib/hooks.ts';
import { Stamp } from './Stamp.tsx';
import { WritePad } from './WritePad.tsx';
import { strokesOf } from '../lib/learnData.ts';
import type { KanjiInfo } from '../../../shared/kanji.ts';
import { dueKanji, levelOf, pickKanji, questionsFor, type Level, type Question } from '../../../shared/kanjiSkill.ts';

// The kanji quiz: for each kanji its meaning and its reading, four choices each. Both right is one round, and a
// round is what raises a kanji's box (shared/kanjiSkill.ts). The first round gives the red stamp, on the spot.

const ROUND = 8;
/** Reviews go faster (the kanji are known), so a round takes more of them. */
const REVIEW_ROUND = 20;
type QuizSet = 'review' | 'marks' | 'n5' | 'n4' | `g${1 | 2 | 3 | 4 | 5 | 6}`;
const GRADES = [1, 2, 3, 4, 5, 6] as const;
const SETS: { id: QuizSet; label: string }[] = [
  { id: 'marks', label: 'Kanji from my marks' },
  { id: 'n5', label: 'JLPT N5 kanji' },
  { id: 'n4', label: 'JLPT N4 kanji' },
];

type Dic = Record<string, KanjiInfo>;
/** `write`: the strokes, when this review asks to write the kanji from memory instead of the two questions. */
type Item = { kanji: string; questions: Question[]; write?: string[] };

/** The kanji of a set, most useful first. */
async function poolOf(set: QuizSet, dic: Dic, collection: Collection): Promise<string[]> {
  if (set === 'review') return dueKanji(collection.skill, today()).filter((k) => dic[k]);
  if (set === 'n5') return Object.keys(dic).filter((k) => dic[k].jlpt === 4);
  if (set === 'n4') return Object.keys(dic).filter((k) => dic[k].jlpt === 3);
  if (set !== 'marks') {
    const grade = Number(set.slice(1));
    return Object.keys(dic).filter((k) => dic[k].grade === grade).sort((a, b) => (dic[b].jlpt ?? 0) - (dic[a].jlpt ?? 0));
  }
  return (await animeKanji()).filter((k) => dic[k]);
}

export function KanjiQuiz({ review = false }: { review?: boolean }) {
  const [dic, setDic] = useState<Dic>();
  const [collection, setCollection] = useState<Collection>();
  const [error, setError] = useState<string>();
  const [items, setItems] = useState<Item[]>();
  const [at, setAt] = useState({ item: 0, question: 0 });
  const [chosen, setChosen] = useState<string>();
  const [rightSoFar, setRightSoFar] = useState(true);
  const [earned, setEarned] = useState<{ kanji: string; level: Level }[]>([]);
  const [pressing, setPressing] = useState<{ kanji: string; level: Level }>();
  const [passed, setPassed] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([loadKanjidic(), loadCollection()]).then(
      ([d, c]) => (setDic(d), setCollection(c)),
      (e: Error) => setError(e.message),
    );
  }, []);

  async function start(set: QuizSet) {
    if (!dic || !collection) return;
    setBusy(true);
    setError(undefined);
    try {
      const pool = await poolOf(set, dic, collection);
      const picked = set === 'review' ? pool.slice(0, REVIEW_ROUND) : pickKanji(pool, collection.skill, today(), ROUND);
      if (!picked.length)
        throw new Error(
          set === 'review'
            ? 'Nothing to review right now. Stamped kanji come back here when their wait is over.'
            : set === 'marks'
              ? 'Nothing to quiz yet: mark some sentences first, or pick a JLPT set.'
              : 'Everything in this set has been done today. Come back tomorrow, or pick another set.',
        );
      // Wrong options come from the same set when it is big enough, else from the school kanji.
      const school = Object.keys(dic).filter((k) => (dic[k].grade ?? 99) <= 4);
      const choices = pool.length >= 12 ? pool : [...pool, ...school];
      const made: Item[] = [];
      for (const kanji of picked) {
        const questions = questionsFor(kanji, dic, choices);
        if (!questions) continue;
        // A review of a kanji known for a while (box 4 and up) asks every other time to write it from memory.
        const skill = collection.skill[kanji];
        const write = set === 'review' && skill && skill.box >= 4 && skill.right % 2 === 0 ? await strokesOf(kanji).catch(() => undefined) : undefined;
        made.push({ kanji, questions, write });
      }
      if (!made.length) throw new Error('These kanji have no meaning or reading to ask for.');
      setItems(made);
      setAt({ item: 0, question: 0 });
      setChosen(undefined);
      setRightSoFar(true);
      setEarned([]);
      setPassed(0);
      setDone(false);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  // Reviews start by themselves.
  useEffect(() => {
    if (review && dic && collection && !items && !busy && !error) void start('review');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review, dic, collection]);

  const item = items?.[at.item];
  const question = item?.questions[at.question];

  async function next(correct: boolean, whole = false) {
    if (!items || !item || !collection) return;
    const both = rightSoFar && correct;
    if (at.question === 0 && !whole) {
      setAt({ ...at, question: 1 });
      setChosen(undefined);
      setRightSoFar(both);
      return;
    }
    // The kanji is finished: the round counts.
    const before = levelOf(collection.skill[item.kanji]);
    const updated = await saveRound(collection, item.kanji, both);
    setCollection(updated);
    const after = levelOf(updated.skill[item.kanji]);
    if (both) setPassed((n) => n + 1);
    const last = at.item === items.length - 1;
    const advance = () => {
      setPressing(undefined);
      if (last) return setDone(true);
      setAt({ item: at.item + 1, question: 0 });
      setChosen(undefined);
      setRightSoFar(true);
    };
    if (after > before) {
      setEarned((e) => [...e, { kanji: item.kanji, level: after }]);
      setPressing({ kanji: item.kanji, level: after });
      setTimeout(advance, 1100);
    } else advance();
  }

  function answer(option: string) {
    if (chosen !== undefined || !question) return;
    setChosen(option);
    const correct = option === question.answer;
    setTimeout(() => void next(correct), correct ? 650 : 1500);
  }

  if (error && !items)
    return (
      <div style={{ marginTop: 20 }}>
        <div className={review ? 'banner info' : 'banner error'}>{error}</div>
        {dic && collection && !review && <Choose onPick={start} busy={busy} />}
      </div>
    );
  if (!dic || !collection)
    return (
      <p className="muted row small" style={{ marginTop: 24 }}>
        <span className="spinner" /> Loading the kanji…
      </p>
    );
  if (!items)
    return review ? (
      <p className="muted row small" style={{ marginTop: 24 }}>
        <span className="spinner" /> Finding the kanji that are due…
      </p>
    ) : (
      <Choose onPick={start} busy={busy} />
    );

  if (done)
    return (
      <div className="quiz-done">
        <p className="serif" style={{ fontSize: 28, margin: '24px 0 4px' }}>
          {passed} of {items.length} kanji right
        </p>
        {earned.length > 0 ? (
          <>
            <p className="muted small">New stamps</p>
            <div className="stamp-row">
              {earned.map((s, i) => (
                <Stamp key={s.kanji} kanji={s.kanji} level={s.level} delay={i * 220} size={56} />
              ))}
            </div>
          </>
        ) : (
          <p className="muted">
            {review
              ? passed === items.length
                ? 'All kept. Each one comes back when its next wait is over, a little later every time.'
                : 'The ones you missed went back one box and come back sooner.'
              : 'No new stamp this round. A stamp needs both answers right; the next box comes on another day.'}
          </p>
        )}
        <div className="row" style={{ gap: 8, marginTop: 20 }}>
          <button className="grow" onClick={() => (review ? void start('review') : setItems(undefined))}>
            {review ? 'Review more' : 'Another round'}
          </button>
          <button className="primary grow" onClick={() => navigate(review ? 'today' : 'kanji')}>
            {review ? 'Today' : 'Open the collection'}
          </button>
        </div>
      </div>
    );

  if (!item || !question) return null;
  if (item.write && dic)
    return (
      <div className="quiz">
        <p className="muted small num">
          Kanji {at.item + 1} of {items.length} · Write it from memory
        </p>
        <p className="lesson-meaning">{dic[item.kanji]?.meanings.slice(0, 3).join(', ')}</p>
        <p className="hint">{item.write.length} strokes</p>
        <WritePad
          key={item.kanji}
          strokes={item.write}
          mode="write"
          // Right: at most one miss and no stroke shown. The kanji appears once it is written.
          onDone={(r) => void next(r.mistakes <= 1 && !r.helped, true)}
        />
        {pressing && (
          <div className="quiz-press" aria-live="polite">
            <Stamp kanji={pressing.kanji} level={pressing.level} size={120} />
          </div>
        )}
      </div>
    );
  return (
    <div className="quiz">
      <p className="muted small num">
        Kanji {at.item + 1} of {items.length} · {question.kind === 'meaning' ? 'What does it mean?' : 'How is it read?'}
      </p>
      <div className="quiz-kanji jp">{item.kanji}</div>
      <div className="quiz-options">
        {question.options.map((o) => {
          const state = chosen === undefined ? '' : o === question.answer ? ' right' : o === chosen ? ' wrong' : ' dim';
          return (
            <button key={o} className={`quiz-option${question.kind === 'reading' ? ' jp' : ''}${state}`} disabled={chosen !== undefined} onClick={() => answer(o)}>
              {o}
            </button>
          );
        })}
      </div>
      {pressing && (
        <div className="quiz-press" aria-live="polite">
          <Stamp kanji={pressing.kanji} level={pressing.level} size={120} />
        </div>
      )}
    </div>
  );
}

function Choose({ onPick, busy }: { onPick: (set: QuizSet) => void; busy: boolean }) {
  return (
    <div style={{ marginTop: 20 }}>
      <p className="hint">
        {ROUND} kanji a round: meaning and reading for each. Both right is a round won. The first one gives the red stamp, being right on three different days the gold one.
      </p>
      <div className="group">
        {SETS.map((s) => (
          <button key={s.id} className="list-item action-row" disabled={busy} onClick={() => onPick(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <p className="hint" style={{ marginTop: 16 }}>By school grade (grade 1 is the easiest):</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {GRADES.map((g) => (
          <button key={g} className="small grow" disabled={busy} onClick={() => onPick(`g${g}`)}>
            Grade {g}
          </button>
        ))}
      </div>
    </div>
  );
}

