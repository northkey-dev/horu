import { isVolumeBundle, type SourceChapter } from './sourceChapters.ts';

// New-chapter alerts: a push when a manga you are caught up on (you read its newest chapter) gets a new one. A
// manga you are still catching up on (chapter 50 of 180) stays quiet when chapter 181 comes out.

export type ChapterNews<T> = {
  /** Number of the newest chapter now (undefined: the source numbers none) */
  newest: number | undefined;
  /** You have read the newest chapter */
  caughtUp: boolean;
  /** Chapters that came out since the last look, when you had read the one that was newest then; in reading order */
  fresh: T[];
};

/**
 * `sorted`: the chapters in reading order (one per number); `all`: every entry the source gives (a chapter counts as
 * read when any entry with its number is); `known`: the newest chapter number at the last look (undefined: first
 * look, which only records); `readHere`: read in Horu.
 */
export function chapterNews<T extends SourceChapter & { isRead?: boolean }>(all: T[], sorted: T[], known: number | undefined, readHere: (c: T) => boolean): ChapterNews<T> {
  const numbered = sorted.filter((c) => c.chapterNumber >= 0);
  const newest = numbered.at(-1)?.chapterNumber;
  const read = (n: number) => all.some((t) => t.chapterNumber === n && !isVolumeBundle(t) && (t.isRead || readHere(t)));
  const caughtUp = newest !== undefined && read(newest);
  const fresh = known !== undefined && newest !== undefined && newest > known && read(known) ? numbered.filter((c) => c.chapterNumber > known) : [];
  return { newest, caughtUp, fresh };
}

/** Text of the push. */
export const chapterAlertText = (count: number, first: string): string => (count > 1 ? `${count} new chapters, starting with ${first}.` : `${first} is ready to read.`);
