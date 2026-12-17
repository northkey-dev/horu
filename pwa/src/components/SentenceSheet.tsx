import { useState } from 'react';
import { createPortal } from 'react-dom';
import { TextSheet } from './TextSheet.tsx';
import type { TranslateInput } from '../../../shared/ai.ts';

// A sentence from anywhere in the app (running text, the inbox, a word review, subtitles) opened in the sheet of a
// manga speech bubble, explained right away. Drawn on the page itself: the place it is opened from may be a swipe
// card or another sheet.

export function SentenceSheet({ input, onMine, onClose }: { input: TranslateInput; onMine?: (word?: string) => void; onClose: () => void }) {
  return createPortal(
    <>
      <div
        className="sheet-backdrop"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      />
      <TextSheet key={input.text} {...input} auto onMine={onMine} onClose={onClose} />
    </>,
    document.body,
  );
}

/** For a sentence that is shown without tappable words. */
export function ExplainButton({ input, label = 'Explain the sentence', className = 'ghost small' }: { input: TranslateInput; label?: string; className?: string }) {
  // The sentence as it was when pressed: subtitles move on while the sheet is open.
  const [open, setOpen] = useState<TranslateInput>();
  return (
    <>
      <button className={className} onClick={() => setOpen(input)}>
        {label}
      </button>
      {open && <SentenceSheet input={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}
