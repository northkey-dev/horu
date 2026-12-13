import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { checkStroke, whichStroke, type Pt } from '../../../shared/strokeCheck.ts';

// Writing a kanji with the finger, stroke by stroke, checked against KanjiVG (shared/strokeCheck.ts).
// trace: the kanji is shown faintly and the next stroke's start is marked; write: an empty box, from memory.
// A stroke that is right snaps to the clean model stroke. Two misses on a stroke show it in the accent colour
// to copy (counted as help); "Show me" does that at once.

type Mode = 'trace' | 'write';
export type WriteResult = { mistakes: number; helped: number };

const TOLERANCE: Record<Mode, number> = { trace: 12, write: 17 };
const SAMPLES = 32;

export function WritePad({ strokes, mode, onDone, size = 280 }: { strokes: string[]; mode: Mode; onDone: (r: WriteResult) => void; size?: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const models = useRef<(SVGPathElement | null)[]>([]);
  const points = useRef<Pt[]>([]);
  // A ref, not state: pointer events can come faster than React renders, and every one of them must count.
  const active = useRef(false);
  const [drawing, setDrawing] = useState<Pt[]>();
  const [next, setNext] = useState(0);
  const [misses, setMisses] = useState<number[]>(() => strokes.map(() => 0));
  const [helped, setHelped] = useState<Set<number>>(new Set());
  const [note, setNote] = useState<{ text: string; bad: boolean }>();
  const mistakes = misses.reduce((a, b) => a + b, 0);

  // Evenly spaced points of each model stroke, from the (hidden) paths on the page.
  const [sampled, setSampled] = useState<Pt[][]>([]);
  useEffect(() => {
    setSampled(models.current.map((p) => {
      if (!p) return [];
      const len = p.getTotalLength();
      return Array.from({ length: SAMPLES }, (_, i) => {
        const at = p.getPointAtLength((len * i) / (SAMPLES - 1));
        return [at.x, at.y] as Pt;
      });
    }));
  }, [strokes]);

  function at(e: PointerEvent): Pt {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 109, ((e.clientY - r.top) / r.height) * 109];
  }

  function down(e: PointerEvent<SVGSVGElement>) {
    if (next >= strokes.length || !sampled.length) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // not capturable (synthetic events); the stroke still counts
    }
    active.current = true;
    points.current = [at(e)];
    setDrawing(points.current);
  }

  function move(e: PointerEvent<SVGSVGElement>) {
    if (!active.current) return;
    points.current = [...points.current, at(e)];
    setDrawing(points.current);
  }

  function up() {
    if (!active.current) return;
    active.current = false;
    const drawn = points.current;
    setDrawing(undefined);
    const tol = TOLERANCE[mode];
    const verdict = checkStroke(drawn, sampled[next], tol);
    if (verdict === 'ok') {
      const n = next + 1;
      setNext(n);
      setNote(n === strokes.length ? { text: mistakes ? `Done, with ${mistakes} ${mistakes === 1 ? 'miss' : 'misses'}.` : 'Done, every stroke right.', bad: false } : undefined);
      if (n === strokes.length) setTimeout(() => onDone({ mistakes, helped: helped.size }), 700);
      return;
    }
    const other = verdict === 'off' ? whichStroke(drawn, sampled, next + 1, tol) : -1;
    setMisses((m) => m.map((x, i) => (i === next ? x + 1 : x)));
    if (misses[next] + 1 >= 2) setHelped((h) => new Set(h).add(next));
    setNote({
      bad: true,
      text:
        verdict === 'reversed'
          ? `Stroke ${next + 1} goes the other way.`
          : verdict === 'short'
            ? `Draw stroke ${next + 1} all the way.`
            : other > next
              ? `That is stroke ${other + 1}. Stroke ${next + 1} comes first.`
              : `Not stroke ${next + 1} yet. Try again${misses[next] + 1 >= 2 ? ' over the red line' : ''}.`,
    });
  }

  function showMe() {
    setHelped((h) => new Set(h).add(next));
  }

  function restart() {
    setNext(0);
    setMisses(strokes.map(() => 0));
    setHelped(new Set());
    setNote(undefined);
  }

  const startOf = (i: number) => sampled[i]?.[0];
  const hint = next < strokes.length && helped.has(next);
  const dot = mode === 'trace' && next < strokes.length ? startOf(next) : undefined;

  return (
    <div className="strokes-wrap">
      <div className="strokes write-pad" style={{ width: size, height: size }}>
        <svg ref={svg} viewBox="0 0 109 109" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => ((active.current = false), setDrawing(undefined))} role="img" aria-label={`Write stroke ${Math.min(next + 1, strokes.length)} of ${strokes.length}`}>
          <path className="strokes-grid" d="M54.5 3v103M3 54.5h103" />
          {strokes.map((d, i) => (
            <path
              key={`m${i}`}
              ref={(el) => {
                models.current[i] = el;
              }}
              className={mode === 'trace' ? 'strokes-ghost' : 'strokes-model'}
              d={d}
            />
          ))}
          {strokes.slice(0, next).map((d, i) => (
            <path key={`d${i}`} className="strokes-ink" d={d} />
          ))}
          {hint && <path className="strokes-hint" d={strokes[next]} />}
          {dot && <circle className="strokes-start" cx={dot[0]} cy={dot[1]} r={3.2} />}
          {drawing && drawing.length > 1 && <polyline className="strokes-finger" points={drawing.map((p) => p.join(',')).join(' ')} />}
        </svg>
      </div>
      <p className={`small center write-note${note?.bad ? ' label-bad' : ''}`} aria-live="polite">
        {note?.text ?? (next < strokes.length ? `Stroke ${next + 1} of ${strokes.length}` : '')}
      </p>
      {next < strokes.length && (
        <div className="strokes-controls">
          <button className="small ghost" onClick={showMe} disabled={hint}>
            Show me
          </button>
          <button className="small ghost" onClick={restart} disabled={!next && !mistakes}>
            Start over
          </button>
        </div>
      )}
    </div>
  );
}
