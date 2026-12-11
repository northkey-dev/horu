import { whenText, type Sequel } from './anilist.ts';

export { whenText };

// New-season alerts: compares the sequels AniList lists today with what was seen last time.

export type SeenSeason = { status: string; start?: string };
export type SeasonEvent = { id: number; kind: 'date' | 'started'; title: string; parent: string; start?: string };

/** Seasons, web series and films count; specials, OVAs and one-off web episodes do not. */
export const relevant = (s: Pick<Sequel, 'format' | 'episodes' | 'status'>): boolean =>
  (s.format === 'TV' || s.format === 'TV_SHORT' || s.format === 'MOVIE' || (s.format === 'ONA' && (s.episodes ?? 2) > 1)) &&
  (s.status === 'NOT_YET_RELEASED' || s.status === 'RELEASING' || s.status === 'FINISHED');

/** A day, a month and a year: "2027-01-04", not "2027-00-00" (only the year known) or "2027-01-00". */
export const fullDate = (start?: string): boolean => /^\d{4}-(?!00)\d{2}-(?!00)\d{2}$/.test(start ?? '');

/**
 * What is new since `seen`: a start date that became concrete or moved, a season that began airing. A sequel that is
 * only announced, without a day, is recorded but not reported.
 * `next` is the state to keep once the events were delivered; sequels not in `sequels` keep their old entry.
 */
export function seasonEvents(seen: Record<string, SeenSeason>, sequels: Sequel[]): { events: SeasonEvent[]; next: Record<string, SeenSeason> } {
  const events: SeasonEvent[] = [];
  const next = { ...seen };
  for (const s of sequels) {
    if (!relevant(s)) continue;
    const status = s.status!;
    const old = seen[s.id];
    next[s.id] = { status, start: s.start };
    const e = { id: s.id, title: s.title, parent: s.parentTitle, start: s.start };
    const dated = status === 'NOT_YET_RELEASED' && fullDate(s.start);
    if (!old) {
      if (status !== 'NOT_YET_RELEASED') events.push({ ...e, kind: 'started' });
      else if (dated) events.push({ ...e, kind: 'date' });
    } else if (old.status === 'NOT_YET_RELEASED' && status !== 'NOT_YET_RELEASED') events.push({ ...e, kind: 'started' });
    else if (dated && s.start !== old.start) events.push({ ...e, kind: 'date' });
  }
  return { events, next };
}

export function eventText(e: SeasonEvent): string {
  const when = whenText(e.start);
  if (e.kind === 'date') return `Release date set: ${e.title} starts ${when}.`;
  return `Now airing: ${e.title}.`;
}
