// Checks a stroke drawn with the finger against the stroke it should be (KanjiVG, 109×109 grid). No handwriting
// recognition: the drawn line and the model are both cut into the same number of evenly spaced points and compared
// point by point, which catches the wrong stroke, the wrong direction and a stroke in the wrong place.

export type Pt = [number, number];

export type StrokeVerdict = 'ok' | 'reversed' | 'short' | 'off';

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function lengthOf(points: Pt[]): number {
  let l = 0;
  for (let i = 1; i < points.length; i++) l += dist(points[i - 1], points[i]);
  return l;
}

/** `n` points spaced evenly along the line. */
export function resample(points: Pt[], n = 24): Pt[] {
  if (!points.length) return [];
  const total = lengthOf(points);
  if (total === 0) return Array.from({ length: n }, () => points[0]);
  const step = total / (n - 1);
  const out: Pt[] = [points[0]];
  let need = step;
  let walked = 0;
  for (let i = 1; i < points.length && out.length < n; i++) {
    const seg = dist(points[i - 1], points[i]);
    while (seg > 0 && walked + seg >= need && out.length < n) {
      const t = (need - walked) / seg;
      out.push([points[i - 1][0] + t * (points[i][0] - points[i - 1][0]), points[i - 1][1] + t * (points[i][1] - points[i - 1][1])]);
      need += step;
    }
    walked += seg;
  }
  while (out.length < n) out.push(points[points.length - 1]);
  return out;
}

const meanDistance = (a: Pt[], b: Pt[]) => a.reduce((sum, p, i) => sum + dist(p, b[i]), 0) / a.length;

/**
 * Whether `drawn` is the stroke `model`. `tolerance` is the mean distance allowed in grid units: about 12 when
 * tracing over the model, more when writing from memory.
 */
export function checkStroke(drawn: Pt[], model: Pt[], tolerance = 12): StrokeVerdict {
  const modelLength = lengthOf(model);
  const drawnLength = lengthOf(drawn);
  // A dot-like stroke (、 in 犬) only has to be there; a long one has to be drawn to a fair part of its length.
  if (drawnLength < Math.min(6, modelLength * 0.5) || (modelLength > 20 && drawnLength < modelLength * 0.4)) return 'short';
  const d = resample(drawn);
  const m = resample(model);
  const forward = meanDistance(d, m);
  const backward = meanDistance(d, [...m].reverse());
  const ends = Math.max(dist(d[0], m[0]), dist(d[d.length - 1], m[m.length - 1]));
  if (forward <= tolerance && ends <= tolerance * 1.8) return 'ok';
  if (backward <= tolerance && backward < forward) return 'reversed';
  return 'off';
}

/** The index of the first stroke from `from` on that `drawn` matches, for "that was stroke 5"; -1 if none. */
export function whichStroke(drawn: Pt[], models: Pt[][], from: number, tolerance = 12): number {
  for (let i = from; i < models.length; i++) if (checkStroke(drawn, models[i], tolerance) === 'ok') return i;
  return -1;
}
