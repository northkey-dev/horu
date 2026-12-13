import { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import { loadKanjidic } from '../lib/japanese.ts';
import { animeKanji, levelsOf, loadCollection, seenKanji, today, type Collection } from '../lib/kanjiSkill.ts';
import { loadLearnData } from '../lib/learnData.ts';
import { kanjiPath, kanjiPerDay, leftToday, setKanjiPath } from '../lib/learnPrefs.ts';
import { KanjiLearn } from './KanjiLearn.tsx';
import { Nav } from '../components/Nav.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { Stamp } from '../components/Stamp.tsx';
import { navigate } from '../lib/hooks.ts';
import { KanjiQuiz } from '../components/KanjiQuiz.tsx';
import { StrokeOrder } from '../components/StrokeOrder.tsx';
import { kanjiOf, type KanjiInfo } from '../../../shared/kanji.ts';
import { dueKanji, GRADE_LABEL, gradeGroups, kunShown, type Level } from '../../../shared/kanjiSkill.ts';
import { jlptProgress, kanjiOfWords, nextNew, pathOrder, type KanjiPath } from '../../../shared/kanjiPath.ts';
import { myWords } from '../lib/wordSkill.ts';
import type { KanjiLevel } from '../../../shared/learnData.ts';

// The Kanji tab of Learn mode. On top, learning: where new kanji come from (the path), the next ones, a lesson,
// the reviews that are due and the progress per JLPT level. Below, the collection: every jouyou kanji (2136) as a tile. Red once you can read it, gold once you can read it for good,
// outlined once it appeared in something you marked or read, faint before that. Nothing is filled in for you.

type Loaded = { dic: Record<string, KanjiInfo>; collection: Collection; seen: Set<string>; levels: Record<string, KanjiLevel>; levelsError?: string };

async function load(): Promise<Loaded> {
  const [dic, collection, seen] = await Promise.all([loadKanjidic(), loadCollection(), seenKanji()]);
  // Kanji of everything marked count as met, too.
  for (const m of await api.moments(300).catch(() => []))
    for (const k of kanjiOf(m.cardSentence ?? m.candidates[m.matchedIndex ?? 0]?.text ?? m.candidates[0]?.text ?? '')) seen.add(k);
  const learn = await loadLearnData().catch((e: Error) => e);
  return { dic, collection, seen, levels: learn instanceof Error ? {} : learn.kanji, levelsError: learn instanceof Error ? learn.message : undefined };
}

/** kanji (the tab), kanji/learn[/more] (a lesson), kanji/review (due ones), kanji/quiz (a set of your choice). */
export function Kanji({ sub, extra }: { sub?: string; extra?: string }) {
  if (sub === 'learn') return <KanjiLearn more={extra === 'more'} />;
  if (sub === 'quiz' || sub === 'review')
    return (
      <div>
        <Nav back="Kanji" to="kanji" />
        <h1>{sub === 'review' ? 'Reviews' : 'Kanji quiz'}</h1>
        <KanjiQuiz review={sub === 'review'} />
      </div>
    );
  return <Collection />;
}

function Collection() {
  const [data, setData] = useState<Loaded>();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState<string>();

  useEffect(() => {
    load().then(setData, (e: Error) => setError(e.message));
  }, []);

  if (error) return <div className="banner error">{error}</div>;
  if (!data)
    return (
      <div>
        <Nav />
        <h1>Kanji</h1>
        <p className="muted row small" style={{ marginTop: 24 }}>
          <span className="spinner" /> Loading the collection…
        </p>
      </div>
    );

  const groups = gradeGroups(data.dic);
  const all = groups.flatMap((g) => g.kanji);
  const levels = levelsOf(data.collection, all);
  const red = all.filter((k) => levels[k] === 1).length;
  const gold = all.filter((k) => levels[k] === 2).length;
  const info = open ? data.dic[open] : undefined;

  return (
    <div>
      <Nav />
      <h1>Kanji</h1>
      <div className="kanji-total">
        <span className="serif num">{red + gold}</span>
        <span className="muted"> / {all.length} stamped</span>
        {gold > 0 && <span className="muted small"> · {gold} gold</span>}
      </div>
      <Learn data={data} all={all} />
      {groups.map((g) => {
        const done = g.kanji.filter((k) => levels[k] > 0).length;
        return (
          <section key={g.grade}>
            <div className="section-head">
              <h2>{g.label}</h2>
              <span className="muted small num">
                {done} / {g.kanji.length}
              </span>
            </div>
            <div className="kgrid">
              {g.kanji.map((k) => (
                <button key={k} className={`kcell jp l${levels[k]}${levels[k] === 0 && data.seen.has(k) ? ' seen' : ''}`} onClick={() => setOpen(k)} aria-label={k}>
                  {k}
                </button>
              ))}
            </div>
          </section>
        );
      })}
      {open && info && (
        <Sheet onClose={() => setOpen(undefined)}>
          <div className="row" style={{ gap: 16, alignItems: 'center' }}>
            <Stamp kanji={open} level={levels[open] as Level} size={72} still />
            <div className="grow">
              <b>{info.meanings.slice(0, 4).join(', ')}</b>
              <div className="kanji-readings">
                <span className="muted small">On</span>
                <span className="jp">{info.on.length ? info.on.slice(0, 6).join('、') : '–'}</span>
                <span className="muted small">Kun</span>
                <span className="jp">{info.kun.length ? info.kun.slice(0, 6).map(kunShown).join('、') : '–'}</span>
              </div>
              <div className="muted small">{statusLine(levels[open], data.collection, open)}</div>
            </div>
          </div>
          <StrokeOrder key={open} kanji={open} size={220} />
        </Sheet>
      )}
    </div>
  );
}

const PATHS: { kind: KanjiPath['kind']; label: string }[] = [
  { kind: 'easy', label: 'Easy → hard' },
  { kind: 'jlpt', label: 'JLPT' },
  { kind: 'grade', label: 'Grade' },
  { kind: 'anime', label: 'My anime' },
  { kind: 'words', label: 'My words' },
];

/** The learning part of the tab: path, next kanji, lesson, reviews, JLPT progress. */
function Learn({ data, all }: { data: Loaded; all: string[] }) {
  const [path, setPath] = useState<KanjiPath>(kanjiPath);
  const [anime, setAnime] = useState<string[]>();
  const [mine, setMine] = useState<string[]>();

  useEffect(() => {
    if (path.kind === 'anime' && !anime) void animeKanji().then(setAnime);
    if (path.kind === 'words' && !mine) void myWords().then((w) => setMine(kanjiOfWords(w)));
  }, [path, anime, mine]);

  function choose(p: KanjiPath) {
    setKanjiPath(p);
    setPath(p);
  }

  const order = pathOrder(path, all, data.levels, data.dic, path.kind === 'words' ? mine : anime);
  const next = nextNew(order, data.collection.skill, 8);
  const due = dueKanji(data.collection.skill, today()).length;
  const left = leftToday('kanji');
  const progress = jlptProgress(all, data.levels, data.collection.skill);

  return (
    <>
      {due > 0 && (
        <button className="list-item action-row" style={{ marginTop: 12 }} onClick={() => navigate('kanji/review')}>
          Review {due} due {due === 1 ? 'kanji' : 'kanji'}
        </button>
      )}
      <h2>New kanji from</h2>
      <div className="segmented paths" role="radiogroup" aria-label="Where new kanji come from">
        {PATHS.map((p) => (
          <button
            key={p.kind}
            role="radio"
            aria-checked={path.kind === p.kind}
            className={path.kind === p.kind ? 'on' : ''}
            onClick={() => choose(p.kind === 'jlpt' ? { kind: 'jlpt', level: progress.find((x) => x.done < x.total)?.level ?? 5 } : p.kind === 'grade' ? { kind: 'grade', grade: 1 } : { kind: p.kind } as KanjiPath)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {path.kind === 'jlpt' && (
        <div className="chip-row">
          {progress.map((x) => (
            <button key={x.level} className={`small${path.level === x.level ? ' on' : ''}`} onClick={() => choose({ kind: 'jlpt', level: x.level })}>
              N{x.level}
            </button>
          ))}
        </div>
      )}
      {path.kind === 'grade' && (
        <div className="chip-row">
          {Object.keys(GRADE_LABEL).map(Number).map((g) => (
            <button key={g} className={`small${path.grade === g ? ' on' : ''}`} onClick={() => choose({ kind: 'grade', grade: g })}>
              {g === 8 ? 'Secondary' : g}
            </button>
          ))}
        </div>
      )}
      {path.kind === 'words' && (
        <p className="hint" style={{ marginTop: 10 }}>
          Kanji of the words you know by ear or are learning, the one in the most words first: the sign for a word you already have.
        </p>
      )}
      {data.levelsError && path.kind !== 'anime' && path.kind !== 'words' && <p className="hint label-bad">{data.levelsError}</p>}
      {(path.kind === 'anime' && !anime) || (path.kind === 'words' && !mine) ? (
        <p className="muted row small">
          <span className="spinner" /> {path.kind === 'words' ? 'Reading your words…' : 'Reading your marks…'}
        </p>
      ) : next.length ? (
        <>
          <p className="hint" style={{ marginTop: 12 }}>
            Next up, not stamped yet:
          </p>
          <div className="kgrid next-kanji">
            {next.map((k) => (
              <span key={k} className="kcell jp l0 seen">
                {k}
              </span>
            ))}
          </div>
          <button className="primary block" style={{ marginTop: 12 }} onClick={() => navigate(left ? 'kanji/learn' : 'kanji/learn/more')}>
            {left ? `Learn ${Math.min(left, kanjiPerDay())} new kanji` : `Today's ${kanjiPerDay()} are done · learn ${kanjiPerDay()} more`}
          </button>
        </>
      ) : (
        <p className="hint" style={{ marginTop: 12 }}>
          {path.kind === 'anime'
            ? 'No kanji from your marks without a stamp. Mark more while you watch, or pick another path.'
            : path.kind === 'words'
              ? 'No kanji without a stamp in your words. Words you know by ear (Words → Check what you know) and words you learn bring theirs here.'
              : 'Every kanji here has a stamp. Pick another path.'}
        </p>
      )}

      {progress.some((x) => x.total) && (
        <>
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
        </>
      )}
      <button className="list-item action-row" style={{ marginTop: 12 }} onClick={() => navigate('kanji/quiz')}>
        Quiz a set of your choice
      </button>
      <h2>Collection</h2>
    </>
  );
}

function statusLine(level: Level, c: Collection, k: string): string {
  const box = c.skill[k]?.box ?? 0;
  return [level === 2 ? 'Gold stamp' : level === 1 ? 'Stamped' : 'No stamp yet: the quiz gives it', box ? `quiz box ${box} of 3` : ''].filter(Boolean).join(' · ');
}
