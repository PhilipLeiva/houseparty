// How often each file was on air (shows.ts) and liked (ratings.ts), for plugins. Totals only: nothing about who.
//
// While a show is on, the numbers stay as they were when it began: a playlist ordered by them would otherwise be
// reshuffled under the show, which could then play the same two songs over and over. They move on when it ends.
import type { Ratings } from './ratings.ts';
import type { Shows } from './shows.ts';

export interface Counts {
  likes: number;
  dislikes: number;
  /** Times it was on air. */
  plays: number;
  /** When last (ms since epoch); missing if never. */
  playedAt?: number;
}

export const createListening = (ratings: Ratings, shows: Shows, onAir: () => boolean) => {
  let counts: ReadonlyMap<string, Counts> = new Map();
  const listeners = new Set<() => void>();

  const gather = (): Map<string, Counts> => {
    const out = new Map<string, Counts>();
    const none = { likes: 0, dislikes: 0, plays: 0 };
    for (const [path, votes] of ratings.all()) out.set(path, { ...none, ...votes });
    for (const [path, plays] of shows.plays()) out.set(path, { ...(out.get(path) ?? none), ...plays });
    return out;
  };

  const refresh = () => {
    if (onAir()) return;
    counts = gather();
    for (const tell of listeners) tell();
  };
  ratings.onChanged(refresh);

  return {
    refresh,
    forPlugins: {
      /** By path in the library. A file that is not in it has no likes and was never on air. */
      counts: (): ReadonlyMap<string, Counts> => counts,
      /** Told when the numbers may have changed. */
      onChanged: (tell: () => void): (() => void) => {
        listeners.add(tell);
        return () => void listeners.delete(tell);
      },
    },
  };
};

export type Listening = ReturnType<typeof createListening>;
