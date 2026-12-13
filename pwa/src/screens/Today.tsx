import { useEffect, useState } from 'react';
import { loadKanjidic } from '../lib/japanese.ts';
import { levelsOf, loadCollection, today } from '../lib/kanjiSkill.ts';
import { loadWordSkill } from '../lib/wordSkill.ts';
import { kanjiPath, kanjiPerDay, learnedToday, leftToday, wordPath, wordsPerDay } from '../lib/learnPrefs.ts';
import { navigate } from '../lib/hooks.ts';
import { wordsReadToday } from '../lib/texts.ts';
import { Nav } from '../components/Nav.tsx';
import { Icon } from '../components/Icon.tsx';
import { dueKanji, gradeGroups } from '../../../shared/kanjiSkill.ts';
import { pathLabel } from '../../../shared/kanjiPath.ts';
import { wordPathLabel } from '../../../shared/wordSkill.ts';

// Learn mode's first tab: what is there to do today. Reviews first (they keep what you learned), then new kanji
// and words up to the daily goal, then reading.

type Counts = { stamped: number; gold: number; total: number; kanjiDue: number; wordsDue: number; words: number };

async function counts(): Promise<Counts> {
  const [dic, collection, words] = await Promise.all([loadKanjidic(), loadCollection(), loadWordSkill()]);
  const all = gradeGroups(dic).flatMap((g) => g.kanji);
  const levels = levelsOf(collection, all);
  return {
    stamped: all.filter((k) => levels[k] > 0).length,
    gold: all.filter((k) => levels[k] === 2).length,
    total: all.length,
    kanjiDue: dueKanji(collection.skill, today()).filter((k) => dic[k]).length,
    wordsDue: dueKanji(words, today()).length,
    words: Object.values(words).filter((s) => s.box > 0).length,
  };
}

function Row({ title, hint, count, to }: { title: string; hint: string; count?: number; to: string }) {
  return (
    <button className="list-item" onClick={() => navigate(to)}>
      <div className="grow">
        <div>{title}</div>
        <div className="hint">{hint}</div>
      </div>
      {!!count && <span className="serif num today-count">{count}</span>}
      <Icon name="chevron" size={16} />
    </button>
  );
}

export function Today() {
  const [data, setData] = useState<Counts>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    counts().then(setData, (e: Error) => setError(e.message));
  }, []);

  const kanjiLeft = leftToday('kanji');
  const wordsLeft = leftToday('words');
  const learned = learnedToday('kanji');
  const read = wordsReadToday();
  const due = (data?.kanjiDue ?? 0) + (data?.wordsDue ?? 0);
  return (
    <div>
      <Nav />
      <h1>Today</h1>
      {error && <div className="banner error">{error}</div>}
      <h2>Reviews first</h2>
      <div className="group">
        {!data && (
          <p className="muted row small">
            <span className="spinner" /> Counting…
          </p>
        )}
        {data && !due && (
          <div className="list-item">
            <div className="grow hint">Nothing due. What you learned comes back here when its wait is over.</div>
          </div>
        )}
        {!!data?.kanjiDue && <Row title="Kanji reviews" hint="Meaning and reading; well-known ones you write from memory" count={data.kanjiDue} to="kanji/review" />}
        {!!data?.wordsDue && <Row title="Word reviews" hint="The card, the meaning or the sound" count={data.wordsDue} to="words/review" />}
      </div>
      <h2>New</h2>
      <div className="group">
        <Row
          title="New kanji"
          hint={kanjiLeft ? `${pathLabel(kanjiPath())} · watch, trace, write, quiz` : `Today's ${kanjiPerDay()} are done${learned.length ? `: ${learned.join(' ')}` : ''}. Tap for more.`}
          count={kanjiLeft}
          to={kanjiLeft ? 'kanji/learn' : 'kanji/learn/more'}
        />
        <Row title="New words" hint={wordsLeft ? wordPathLabel(wordPath()) : `Today's ${wordsPerDay()} are done. Tap for more.`} count={wordsLeft} to={wordsLeft ? 'words/learn' : 'words/learn/more'} />
        <Row title="Read" hint={read ? `${read.toLocaleString()} words read today` : 'A pasted text, an article, a book'} to="texts" />
      </div>
      {data && (
        <p className="footnote">
          {data.stamped} of {data.total} kanji stamped{data.gold ? `, ${data.gold} gold` : ''} · {data.words} words learning. A day: {kanjiPerDay()} new kanji, {wordsPerDay()} new words (Settings → Phone → Learn).
        </p>
      )}
    </div>
  );
}
