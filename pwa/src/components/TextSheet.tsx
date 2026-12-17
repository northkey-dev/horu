import { useEffect, useState } from 'react';
import { TokenText } from './TokenText.tsx';
import { Sheet } from './Sheet.tsx';
import { SpeakButton } from './SpeakButton.tsx';
import { canTranslate, translateAhead, translateLine } from '../lib/cards.ts';
import { TranslationResult, type TranslationState } from './TranslationResult.tsx';
import type { Printed } from '../../../shared/readings.ts';

// Bottom sheet for one piece of text (a manga speech bubble, a line on a photo, a sentence opened through
// SentenceSheet): words with the dictionary, translated and explained as a whole, mined, and for recognised text
// fixed by hand. The caller mounts it with a new `key` for every piece of text, so it starts without a
// translation or an open editor.

type Props = {
  /** The text as shown: corrected by hand, else as recognised */
  text: string;
  /** Whether `text` differs from what was recognised */
  edited?: boolean;
  /** Where the text is from, for the translation prompt */
  source: string;
  /** Text before this one, as context for the translation */
  context: string[];
  /** A corrected text, or undefined to go back to the recognised one; left out for text that was not recognised */
  onEdit?: (text: string | undefined) => void;
  /** Furigana the page prints for this text */
  readings?: Printed[];
  /** Mine the line, with the tapped word already chosen when there is one; left out where there is nothing to mine */
  onMine?: (targetHint?: string) => void;
  /** Explain it on opening: the press that opened the sheet asked for that */
  auto?: boolean;
  /** Change the frame around the text so it is read again; left out where there is none */
  onReframe?: () => void;
  /** Frame text the recognition missed (e.g. a line it joined to this bubble) as a bubble of its own */
  onAddFrame?: () => void;
  onClose: () => void;
};

export function TextSheet({ text, readings, edited, source, context, onEdit, onMine, auto, onReframe, onAddFrame, onClose }: Props) {
  const [translation, setTranslation] = useState<TranslationState>();
  const [draft, setDraft] = useState<string>();

  // A moment after opening, so flipping through bubbles costs nothing. Closing the sheet cancels it.
  useEffect(() => {
    if (auto && canTranslate()) return void translate();
    const ahead = setTimeout(() => translateAhead({ text, context, source, readings }), 600);
    return () => clearTimeout(ahead);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  async function translate(fresh = false) {
    setTranslation('busy');
    try {
      setTranslation(await translateLine({ text, context, source, readings }, fresh));
    } catch (e) {
      setTranslation({ error: (e as Error).message });
    }
  }

  function save(value: string | undefined) {
    onEdit?.(value?.trim() || undefined);
    setDraft(undefined);
    setTranslation(undefined);
  }

  return (
    <Sheet className="reader-sheet" onClose={onClose}>
      {draft === undefined ? (
        <TokenText text={text} printed={readings} className="sentence" highlight explain={false} pickLabel="Mine with this word" onPick={onMine && ((l) => onMine(l.form))} onDismissAll={onClose} />
      ) : (
        <div>
          <textarea className="jp bubble-edit" rows={3} value={draft} autoFocus onChange={(e) => setDraft(e.target.value)} />
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <button className="primary grow" onClick={() => save(draft)}>
              Use this text
            </button>
            <button className="grow" onClick={() => setDraft(undefined)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {draft === undefined && (
        <div className="row" style={{ gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
          <SpeakButton text={text} readings={readings} label="Listen" />
          {onEdit && (
            <button className="ghost small" onClick={() => setDraft(text)}>
              Fix the text
            </button>
          )}
          {onReframe && (
            <button className="ghost small" onClick={onReframe}>
              Adjust the frame
            </button>
          )}
          {onAddFrame && (
            <button className="ghost small" onClick={onAddFrame}>
              Add a frame
            </button>
          )}
          {edited && (
            <button className="ghost small" onClick={() => save(undefined)}>
              Back to the recognised text
            </button>
          )}
        </div>
      )}
      {draft === undefined && translation && translation !== 'busy' && <TranslationResult translation={translation} onAgain={() => translate(true)} />}
      {draft === undefined && (
        <>
          <div className="row" style={{ marginTop: 12, gap: 8 }}>
            <button className="grow" disabled={translation === 'busy'} onClick={() => translate()}>
              {translation === 'busy' ? <span className="spinner" /> : 'Translate'}
            </button>
            {onMine && (
              <button className="primary grow" onClick={() => onMine()}>
                Mine this line
              </button>
            )}
          </div>
          {onMine && (
            <p className="hint center" style={{ margin: '10px 0 0' }}>
              Tap a word for its meaning; there you can mine the line with that word already chosen. Otherwise you pick the word in the inbox.
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}
