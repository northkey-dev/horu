import { useState } from 'react';
import { createPortal } from 'react-dom';
import { currentMode, placeOf, setMode, type Mode } from '../lib/mode.ts';
import { navigate, useEventTick } from '../lib/hooks.ts';
import { queuedCount } from '../lib/cards.ts';
import { Icon } from './Icon.tsx';
import { Sheet } from './Sheet.tsx';

// The mode button at the top left of every main screen: the seal of the mode you are in. It opens a sheet to
// switch between Anime & Manga and Learn, and holds Settings (no longer a tab).

const MODES: { id: Mode; seal: string; label: string; tabs: string }[] = [
  { id: 'media', seal: '掘', label: 'Anime & Manga', tabs: 'Watch, Inbox, Read, List' },
  { id: 'learn', seal: '学', label: 'Learn', tabs: 'Today, Kanji, Words, Read, Progress' },
];

export function ModeButton() {
  const [open, setOpen] = useState(false);
  useEventTick('horu-mode');
  useEventTick('horu-cards');
  const mode = MODES.find((m) => m.id === currentMode())!;
  const queued = queuedCount();

  function choose(m: Mode) {
    setOpen(false);
    if (m === currentMode()) return;
    setMode(m);
    navigate(placeOf(m));
  }

  return (
    <>
      <button className="mode-button" onClick={() => setOpen(true)} aria-label={`${mode.label}. Switch mode, settings`} aria-haspopup="dialog">
        <span className="seal" aria-hidden="true">
          {mode.seal}
        </span>
        <span className="mode-name">{mode.label}</span>
        <Icon name="down" size={14} weight={2} />
        {queued > 0 && <span className="badge quiet">{queued}</span>}
      </button>
      {open &&
        createPortal(
          <>
          <div className="sheet-backdrop mode-backdrop" onClick={() => setOpen(false)} />
          <Sheet className="mode-sheet" onClose={() => setOpen(false)}>
            <div role="radiogroup" aria-label="Mode">
              {MODES.map((m) => (
                <button key={m.id} role="radio" aria-checked={m.id === mode.id} className={`mode-option${m.id === mode.id ? ' on' : ''}`} onClick={() => choose(m.id)}>
                  <span className="seal" aria-hidden="true">
                    {m.seal}
                  </span>
                  <span className="grow">
                    <b>{m.label}</b>
                    <span className="hint">{m.tabs}</span>
                  </span>
                  {m.id === mode.id && <Icon name="check" size={20} weight={2.2} />}
                </button>
              ))}
            </div>
            <div className="group" style={{ marginTop: 14 }}>
              <button
                className="list-item"
                onClick={() => {
                  setOpen(false);
                  navigate('settings');
                }}
              >
                <Icon name="settings" />
                <span className="grow">Settings</span>
                {queued > 0 && <span className="muted small">{queued} cards waiting</span>}
                <Icon name="chevron" size={16} />
              </button>
            </div>
          </Sheet>
          </>,
          document.body,
        )}
    </>
  );
}
