// Looking up lyrics for many tracks at once: which answer is sure enough to offer, and what it would write. No DOM.
import { parseLrc, toPlainText } from './lyrics.ts';
import type { LyricsCandidate } from './lyricsLookup.ts';
import { canKeep, MAX_LYRICS_LENGTH, type Tags } from './tags.ts';

/** The words of an answer: the plain text, else the words of its timed lines. */
export const wordsOf = (c: LyricsCandidate): string => c.plain ?? toPlainText(parseLrc(c.synced ?? ''));

/** A track that already has a lyrics tag, or a timed `.lrc` beside it, counts as having lyrics. */
export const hasLyrics = (tags: Tags, hasLrc: boolean): boolean => hasLrc || Boolean(tags.lyrics?.trim());

/**
 * The answer to offer: the title and the artist both agree with the track, and it has words. A timed answer is preferred,
 * since it also gives an `.lrc` file. Tracks carry no length here, so the length is not checked (the ranking already puts
 * a matching length first).
 */
export const sureLyrics = (candidates: readonly LyricsCandidate[]): LyricsCandidate | undefined => {
  const sure = candidates.filter((c) => c.titleMatches && c.artistMatches && wordsOf(c) !== '');
  return sure.find((c) => c.synced) ?? sure[0];
};

export interface LyricsOffer {
  /** Write the timed answer as the `.lrc` file beside the track. Never over an existing one. */
  lrc: boolean;
  /** Write the words into the lyrics tag. */
  tag: boolean;
}

/**
 * What a match would write. The `.lrc` is added only when there is none. The lyrics tag is filled when it is empty, and
 * with `replace` also when it says something else. Words too long for the tag are left out of it.
 */
export const lyricsOffer = (path: string, tags: Tags, hasLrc: boolean, match: LyricsCandidate, replace: boolean): LyricsOffer => {
  const words = wordsOf(match);
  const now = tags.lyrics?.trim() ?? '';
  return {
    lrc: Boolean(match.synced) && !hasLrc,
    tag: canKeep(path, 'lyrics') && words.length <= MAX_LYRICS_LENGTH && words !== now && (now === '' || replace),
  };
};
