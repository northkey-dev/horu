import { useEffect, useRef, useState } from 'react';
import { strokesOf } from '../lib/learnData.ts';

// A kanji written stroke by stroke (KanjiVG): Play writes it all, Next stroke writes one more, Slow halves the pace
// (remembered). The stroke being written is in the accent colour, numbers sit where each stroke starts.
// With reduced motion the strokes appear without being drawn.

const SLOW_KEY = 'horu-strokes-slow';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where a stroke starts, for its number: the first point of the path, nudged up and left, kept inside the box. */
function numberAt(d: string): [number, number] {
  const m = /M\s*([\d.]+)[ ,]([\d.]+)/.exec(d);
  const x = m ? Number(m[1]) : 0;
  const y = m ? Number(m[2]) : 0;
  return [Math.min(100, Math.max(3, x - 7)), Math.min(105, Math.max(9, y - 2))];
}

export function StrokeOrder({ kanji, size = 200, autoPlay = true }: { kanji: string; size?: number; autoPlay?: boolean }) {
  const [strokes, setStrokes] = useState<string[] | null>();
  const [error, setError] = useState<string>();
  const [slow, setSlow] = useState(() => localStorage.getItem(SLOW_KEY) === '1');
  const [done, setDone] = useState(0);
  const [current, setCurrent] = useState<number>();
  const ink = useRef<(SVGPathElement | null)[]>([]);
  const frame = useRef(0);
  const run = useRef(0);

  useEffect(() => {
    setStrokes(undefined);
    setDone(0);
    strokesOf(kanji).then((s) => setStrokes(s ?? null), (e: Error) => setError(e.message));
    return () => cancelAnimationFrame(frame.current);
  }, [kanji]);

  /** Shows the first `n` strokes at once. */
  function showUpTo(n: number) {
    ink.current.forEach((p, i) => {
      if (!p) return;
      const len = p.getTotalLength();
      p.style.strokeDasharray = `${len}`;
      p.style.strokeDashoffset = i < n ? '0' : `${len}`;
    });
    setDone(n);
  }

  /** Draws stroke `i`; resolves when it is on the paper (false when another run took over). */
  function draw(i: number, id: number): Promise<boolean> {
    const p = ink.current[i];
    setCurrent(i);
    if (!p || reduced()) {
      showUpTo(i + 1);
      return new Promise((r) => setTimeout(() => r(run.current === id), reduced() ? 350 : 0));
    }
    const len = p.getTotalLength();
    const ms = Math.max(300, len * (slow ? 16 : 7));
    return new Promise((resolve) => {
      let start: number | undefined;
      const step = (t: number) => {
        if (run.current !== id) return resolve(false);
        start ??= t;
        const k = Math.min(1, (t - start) / ms);
        p.style.strokeDashoffset = `${len * (1 - k)}`;
        if (k < 1) frame.current = requestAnimationFrame(step);
        else {
          setDone(i + 1);
          resolve(true);
        }
      };
      frame.current = requestAnimationFrame(step);
    });
  }

  async function play() {
    if (!strokes) return;
    const id = ++run.current;
    cancelAnimationFrame(frame.current);
    showUpTo(0);
    for (let i = 0; i < strokes.length; i++) {
      if (!(await draw(i, id))) return;
      await new Promise((r) => setTimeout(r, slow ? 350 : 160));
      if (run.current !== id) return;
    }
    setCurrent(undefined);
  }

  function next() {
    if (!strokes) return;
    const id = ++run.current;
    cancelAnimationFrame(frame.current);
    const from = done >= strokes.length ? 0 : done;
    showUpTo(from);
    void draw(from, id);
  }

  function toggleSlow() {
    localStorage.setItem(SLOW_KEY, slow ? '0' : '1');
    setSlow(!slow);
  }

  // Start once the paths are on the page (and on every new kanji).
  useEffect(() => {
    if (!strokes) return;
    showUpTo(0);
    if (autoPlay) {
      const t = setTimeout(() => void play(), 250);
      return () => clearTimeout(t);
    }
    showUpTo(strokes.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes]);

  if (error) return <p className="muted small">{error}</p>;
  if (strokes === null) return <p className="muted small">No stroke order for this character.</p>;
  if (!strokes)
    return (
      <div className="strokes" style={{ width: size, height: size }}>
        <span className="spinner" />
      </div>
    );

  return (
    <div className="strokes-wrap">
      <div className="strokes" style={{ width: size, height: size }}>
        <svg viewBox="0 0 109 109" role="img" aria-label={`${kanji}, ${strokes.length} strokes`}>
          <path className="strokes-grid" d="M54.5 3v103M3 54.5h103" />
          {strokes.map((d, i) => (
            <path key={`g${i}`} className="strokes-ghost" d={d} />
          ))}
          {strokes.map((d, i) => (
            <path
              key={`i${i}`}
              ref={(el) => {
                ink.current[i] = el;
              }}
              className={`strokes-ink${current === i ? ' now' : ''}`}
              d={d}
            />
          ))}
          {strokes.map((d, i) => {
            const [x, y] = numberAt(d);
            return (
              <text key={`n${i}`} x={x} y={y} className={`strokes-num${i < done || current === i ? ' on' : ''}`}>
                {i + 1}
              </text>
            );
          })}
        </svg>
      </div>
      <div className="strokes-controls">
        <button className="small" onClick={() => void play()}>
          {done ? 'Replay' : 'Play'}
        </button>
        <button className="small" onClick={next}>
          {done >= strokes.length ? 'From the start' : `Stroke ${done + 1} of ${strokes.length}`}
        </button>
        <button className={`small ghost${slow ? ' on' : ''}`} aria-pressed={slow} onClick={toggleSlow}>
          Slow
        </button>
      </div>
    </div>
  );
}
