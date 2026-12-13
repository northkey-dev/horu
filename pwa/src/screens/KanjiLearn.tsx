import { useEffect, useState } from 'react';
import { loadKanjidic } from '../lib/japanese.ts';
import { loadLearnData } from '../lib/learnData.ts';
import { animeKanji, loadCollection, saveRound, type Collection } from '../lib/kanjiSkill.ts';
import { addLearned, kanjiPath, kanjiPerDay, leftToday } from '../lib/learnPrefs.ts';
import { navigate } from '../lib/hooks.ts';
import { strokesOf } from '../lib/learnData.ts';
import { Nav } from '../components/Nav.tsx';
import { Stamp } from '../components/Stamp.tsx';
import { StrokeOrder } from '../components/StrokeOrder.tsx';
import { WritePad, type WriteResult } from '../components/WritePad.tsx';
import { SpeakButton } from '../components/SpeakButton.tsx';
import { gradeGroups, kunShown, levelOf, questionsFor, type Level, type Question } from '../../../shared/kanjiSkill.ts';
import { kanjiOfWords, nextNew, pathLabel, pathOrder, wordsWith } from '../../../shared/kanjiPath.ts';
import { myWords } from '../lib/wordSkill.ts';
import type { KanjiInfo } from '../../../shared/kanji.ts';
import type { JlptWord, LearnData } from '../../../shared/learnData.ts';

// A lesson of new kanji from the chosen path (Kanji tab). Each kanji in four steps: watch it being written, trace
// it, write it from memory, then meaning and reading. Both answers right gives the red stamp, as in the quiz; the
// writing never costs the stamp, it only shows how it went.

type Step = 'watch' | 'trace' | 'write' | 'quiz';
const STEPS: { id: Step; label: string }[] = [
  { id: 'watch', label: 'Watch' },
  { id: 'trace', label: 'Trace' },
  { id: 'write', label: 'Write' },
  { id: 'quiz', label: 'Quiz' },
];

type Item = { kanji: string; info: KanjiInfo; strokes: string[]; questions: Question[]; words: JlptWord[]; mine: JlptWord[] };
type Loaded = { collection: Collection; items: Item[]; path: string };

async function load(more: boolean): Promise<Loaded> {
  const [dic, collection, data, words] = await Promise.all([loadKanjidic(), loadCollection(), loadLearnData(), myWords()]);
  const path = kanjiPath();
  const all = gradeGroups(dic).flatMap((g) => g.kanji);
  const order = pathOrder(path, all, data.kanji, dic, path.kind === 'anime' ? await animeKanji() : path.kind === 'words' ? kanjiOfWords(words) : []);
  // Your own words with the kanji (known by ear or learning), with reading and meaning from the JLPT list.
  const yours = new Set(words);
  const listed = (data as LearnData).words.filter((w) => yours.has(w[0]));
  const count = more ? kanjiPerDay() : leftToday('kanji');
  // Wrong options look like real answers: from the same path when it is big enough, else from the school kanji.
  const choices = order.length >= 12 ? order : [...order, ...all.filter((k) => (dic[k].grade ?? 99) <= 4)];
  const items: Item[] = [];
  for (const kanji of nextNew(order, collection.skill, count + 5)) {
    if (items.length >= count) break;
    const strokes = await strokesOf(kanji);
    const questions = questionsFor(kanji, dic, choices);
    if (!strokes || !questions) continue;
    const mine = wordsWith(kanji, listed, 2);
    const others = wordsWith(kanji, (data as LearnData).words, 5).filter((w) => !mine.some((m) => m[0] === w[0]));
    items.push({ kanji, info: dic[kanji], strokes, questions, words: others.slice(0, 3 - Math.min(mine.length, 1)), mine });
  }
  return { collection, items, path: pathLabel(path) };
}

export function KanjiLearn({ more = false }: { more?: boolean }) {
  const [data, setData] = useState<Loaded>();
  const [error, setError] = useState<string>();
  const [at, setAt] = useState(0);
  const [step, setStep] = useState<Step>('watch');
  const [writing, setWriting] = useState<WriteResult>();
  const [earned, setEarned] = useState<{ kanji: string; level: Level }[]>([]);

  useEffect(() => {
    setData(undefined);
    setAt(0);
    setStep('watch');
    setEarned([]);
    load(more).then(setData, (e: Error) => setError(e.message));
  }, [more]);

  if (error)
    return (
      <div>
        <Nav back="Kanji" to="kanji" />
        <div className="banner error" style={{ marginTop: 16 }}>
          {error}
        </div>
      </div>
    );
  if (!data)
    return (
      <div>
        <Nav back="Kanji" to="kanji" />
        <p className="muted row small" style={{ marginTop: 24 }}>
          <span className="spinner" /> Choosing your next kanji…
        </p>
      </div>
    );

  if (!data.items.length)
    return (
      <div>
        <Nav back="Kanji" to="kanji" />
        <h1>New kanji</h1>
        {!more && leftToday('kanji') === 0 ? (
          <>
            <p>You learned your {kanjiPerDay()} new kanji for today. Reviews keep them; more new ones can wait until tomorrow.</p>
            <button className="list-item action-row" onClick={() => navigate('kanji/learn/more')}>
              Learn {kanjiPerDay()} more anyway
            </button>
          </>
        ) : (
          <p>Every kanji of “{data.path}” has a stamp. Pick another path in the Kanji tab.</p>
        )}
      </div>
    );

  const item = data.items[at];
  if (!item) return <Finished earned={earned} total={data.items.length} />;

  function nextKanji() {
    setAt(at + 1);
    setStep('watch');
    setWriting(undefined);
  }

  async function quizDone(both: boolean) {
    const before = levelOf(data!.collection.skill[item.kanji]);
    const collection = await saveRound(data!.collection, item.kanji, both);
    const after = levelOf(collection.skill[item.kanji]);
    addLearned('kanji', item.kanji);
    setData({ ...data!, collection });
    if (after > before) setEarned((e) => [...e, { kanji: item.kanji, level: after }]);
    return after > before ? after : undefined;
  }

  const index = STEPS.findIndex((s) => s.id === step);
  return (
    <div>
      <Nav back="Kanji" to="kanji" title={`${at + 1} of ${data.items.length}`} />
      <div className="lesson-steps" role="list" aria-label="Steps">
        {STEPS.map((s, i) => (
          <span key={s.id} role="listitem" className={i === index ? 'on' : i < index ? 'done' : ''} aria-current={i === index ? 'step' : undefined}>
            {s.label}
          </span>
        ))}
      </div>

      {step === 'watch' && (
        <>
          <StrokeOrder key={item.kanji} kanji={item.kanji} size={230} />
          <About item={item} />
          <button className="primary block" style={{ marginTop: 18 }} onClick={() => setStep('trace')}>
            Trace it
          </button>
        </>
      )}

      {step === 'trace' && (
        <>
          <p className="hint center">Write over the faint kanji, stroke by stroke. The dot marks where the next stroke starts.</p>
          <WritePad key={`t${item.kanji}`} strokes={item.strokes} mode="trace" onDone={() => setStep('write')} />
        </>
      )}

      {step === 'write' && (
        <>
          <p className="hint center">
            Now from memory: <b>{item.info.meanings.slice(0, 2).join(', ')}</b>, {item.strokes.length} strokes.
          </p>
          <WritePad
            key={`w${item.kanji}`}
            strokes={item.strokes}
            mode="write"
            onDone={(r) => {
              setWriting(r);
              setStep('quiz');
            }}
          />
          <button className="ghost small block" onClick={() => setStep('watch')}>
            Watch it again
          </button>
        </>
      )}

      {step === 'quiz' && <LessonQuiz key={`q${item.kanji}`} item={item} writing={writing} onDone={quizDone} onNext={nextKanji} />}
    </div>
  );
}

/** Meaning, readings, and the JLPT words written with it. */
function About({ item }: { item: Item }) {
  const { info } = item;
  return (
    <div className="lesson-about">
      <b className="lesson-meaning">{info.meanings.slice(0, 4).join(', ')}</b>
      <div className="kanji-readings">
        <span className="muted small">On</span>
        <span className="jp">{info.on.length ? info.on.slice(0, 4).join('、') : '–'}</span>
        <span className="muted small">Kun</span>
        <span className="jp">{info.kun.length ? info.kun.slice(0, 4).map(kunShown).join('、') : '–'}</span>
      </div>
      {item.mine.length > 0 && (
        <div className="lesson-yours">
          <span className="muted small">You know</span>
          {item.mine.map((w) => (
            <span key={w[0] + w[1]} className="jp">
              {w[0]} <span className="muted">{w[1]}</span>
            </span>
          ))}
        </div>
      )}
      {item.words.length > 0 && (
        <div className="group" style={{ marginTop: 12 }}>
          {item.words.map((w) => (
            <div key={w[0] + w[1]} className="list-item">
              <span className="jp lesson-word">{w[0]}</span>
              <div className="grow">
                <div className="jp small">{w[1]}</div>
                <div className="hint">{w[2]}</div>
              </div>
              <span className="tag">N{w[3]}</span>
              <SpeakButton text={w[1]} className="icon-btn ghost" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The two questions of the quiz for one kanji, then its stamp. */
function LessonQuiz({ item, writing, onDone, onNext }: { item: Item; writing?: WriteResult; onDone: (both: boolean) => Promise<Level | undefined>; onNext: () => void }) {
  const [q, setQ] = useState(0);
  const [chosen, setChosen] = useState<string>();
  const [right, setRight] = useState(true);
  const [result, setResult] = useState<{ both: boolean; stamp?: Level }>();
  const question = item.questions[q];

  function answer(option: string) {
    if (chosen !== undefined) return;
    setChosen(option);
    const ok = right && option === question.answer;
    setTimeout(
      () => {
        if (q === 0) {
          setRight(ok);
          setQ(1);
          setChosen(undefined);
          return;
        }
        void onDone(ok).then((stamp) => setResult({ both: ok, stamp }));
      },
      option === question.answer ? 650 : 1500,
    );
  }

  if (result)
    return (
      <div className="quiz-done">
        {result.stamp ? (
          <div className="stamp-row">
            <Stamp kanji={item.kanji} level={result.stamp} size={96} />
          </div>
        ) : (
          <div className="quiz-kanji jp">{item.kanji}</div>
        )}
        <p className="serif" style={{ fontSize: 24, margin: '8px 0 4px' }}>
          {result.stamp ? 'Stamped' : result.both ? 'Right again' : 'Not yet'}
        </p>
        <p className="muted small">
          {result.both ? 'It comes back tomorrow for its next box.' : 'It comes back in your next lesson.'}
          {writing && ` Writing: ${writing.mistakes ? `${writing.mistakes} ${writing.mistakes === 1 ? 'miss' : 'misses'}` : 'every stroke right'}${writing.helped ? `, ${writing.helped} shown` : ''}.`}
        </p>
        <button className="primary block" style={{ marginTop: 18 }} onClick={onNext}>
          Next
        </button>
      </div>
    );

  return (
    <div className="quiz">
      <p className="muted small">{question.kind === 'meaning' ? 'What does it mean?' : 'How is it read?'}</p>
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
    </div>
  );
}

function Finished({ earned, total }: { earned: { kanji: string; level: Level }[]; total: number }) {
  return (
    <div>
      <Nav back="Kanji" to="kanji" />
      <div className="quiz-done">
        <p className="serif" style={{ fontSize: 28, margin: '24px 0 4px' }}>
          Lesson done: {earned.length} of {total} stamped
        </p>
        {earned.length > 0 && (
          <div className="stamp-row">
            {earned.map((s, i) => (
              <Stamp key={s.kanji} kanji={s.kanji} level={s.level} delay={i * 220} size={56} />
            ))}
          </div>
        )}
        <p className="muted small">They come back tomorrow under Today → Reviews.</p>
        <div className="row" style={{ gap: 8, marginTop: 20 }}>
          <button className="grow" onClick={() => navigate('kanji')}>
            Kanji
          </button>
          <button className="primary grow" onClick={() => navigate('today')}>
            Today
          </button>
        </div>
      </div>
    </div>
  );
}
