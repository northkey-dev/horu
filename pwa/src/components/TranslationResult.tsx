import { useState } from 'react';
import { api } from '../lib/api.ts';
import type { Translation } from '../../../shared/ai.ts';

// The answer of translateLine: the translation, a note, the words one by one, Good/Poor for the laptop's AI log
// and Ask again. Shared by the line sheet (manga bubble, photo line) and the word sheet (sentence of a text).

export type TranslationState = Translation | 'busy' | 'copied' | { error: string };

export function TranslationResult({ translation, onAgain }: { translation: Exclude<TranslationState, 'busy'>; onAgain: () => void }) {
  const [rated, setRated] = useState<{ ref: string; rating: 1 | -1 }>();

  // A mark on the answer goes into the laptop's AI log; "Poor" answers stay out of the training examples.
  function rate(ref: string, rating: 1 | -1) {
    setRated({ ref, rating });
    api.rateAnswer(ref, rating).catch(() => setRated(undefined));
  }

  if (translation === 'copied')
    return (
      <div className="translation">
        <p className="hint">Prompt copied. Paste it into any chat app (ChatGPT, Gemini, Claude) for the translation, or add an AI key in Settings → Cards on the phone.</p>
      </div>
    );
  if ('error' in translation)
    return (
      <div className="translation">
        <p className="hint label-bad">{translation.error}</p>
      </div>
    );
  const mark = rated?.ref === translation.ref ? rated?.rating : undefined;
  return (
    <div className="translation">
      <p>{translation.translation}</p>
      {translation.notes && <p className="hint">{translation.notes}</p>}
      {!!translation.words?.length && (
        <dl className="word-list">
          {translation.words.map((w, i) => (
            <div key={i}>
              <dt className="jp">
                {w.word} <span className="muted">{w.reading}</span>
              </dt>
              <dd>{w.meaning}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        {translation.ref && (
          <>
            <button className={`ghost small${mark === 1 ? ' on' : ''}`} onClick={() => rate(translation.ref!, 1)}>
              Good
            </button>
            <button className={`ghost small${mark === -1 ? ' on' : ''}`} onClick={() => rate(translation.ref!, -1)}>
              Poor
            </button>
          </>
        )}
        <button className="ghost small" onClick={onAgain}>
          Ask again
        </button>
      </div>
    </div>
  );
}
