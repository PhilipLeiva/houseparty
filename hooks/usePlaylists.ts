import { useCallback, useEffect, useRef, useState } from 'react';
import type { Change, Playlists } from '../lib/playlists';
import type { PlaylistStorage } from '../lib/playlistStore';

/** The saved playlists. `apply` answers with a message when the change could not be made. */
export const usePlaylists = (storage: PlaylistStorage | null) => {
  const [data, setData] = useState<Playlists | null>(null);
  const [loading, setLoading] = useState(storage !== null);
  const latest = useRef<Playlists | null>(null);
  /** Saves run one after another, so quick clicks do not conflict with each other. */
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const keep = useCallback((next: Playlists | null) => {
    latest.current = next;
    setData(next);
  }, []);

  useEffect(() => {
    storage
      ?.load()
      .then(keep, () => keep(null))
      .finally(() => setLoading(false));
  }, [storage, keep]);

  const save = async (change: Change): Promise<string | null> => {
    try {
      // A second round if another device saved in between: make the same change to the newer list.
      for (let attempt = 0; attempt < 2; attempt++) {
        const current = latest.current;
        if (!current || !storage) return 'Playlists are not available';
        const next = change(current.playlists);
        if (typeof next === 'string') return next;
        const saved = await storage.save({ playlists: next, rev: current.rev });
        if (saved) {
          keep(saved);
          return null;
        }
        keep(await storage.load());
      }
      return 'The playlists were changed somewhere else. Try again.';
    } catch (e) {
      return e instanceof Error ? e.message : 'Could not save';
    }
  };

  const apply = (change: Change): Promise<string | null> => {
    const result = chain.current.then(() => save(change));
    chain.current = result;
    return result;
  };

  /** Show what the server itself changed. Waits for saves under way, and an error leaves the list as it is. */
  const reload = useCallback(() => {
    chain.current = chain.current.then(async () => {
      try {
        if (!storage) return;
        const next = await storage.load();
        // The same revision is the same list: nothing to draw again.
        if (next.rev !== latest.current?.rev) keep(next);
      } catch {
        /* keep what is shown */
      }
    });
  }, [storage, keep]);

  // Signed out: show nothing, though the last copy is still held.
  // `loading` is only the first read, so that a screen can keep the place of what is coming.
  return { loading, available: storage !== null && data !== null, playlists: data?.playlists ?? [], apply, reload };
};

export type PlaylistStore = ReturnType<typeof usePlaylists>;
