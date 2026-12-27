import { useState } from 'react';
import { trackName, type Change, type Playlist } from '../lib/playlists';
import type { Track } from '../lib/queue';
import { trackFromFile, type Player } from './usePlayer';
import type { PlaylistStore } from './usePlaylists';
import { useTrackSearch } from './useTrackSearch';

export interface PlaylistFiles {
  files: { path: string }[];
  /** There are more files than the server lists, so one that is not in `files` may still exist. */
  partial?: boolean;
  player: Player;
  store: PlaylistStore;
  /** Set when `files` are the ones opened on this computer: names are kept, and play once their file is open. */
  local?: (path: string) => Track | undefined;
}

/** The files of one playlist as they are shown: which are there, which a search leaves, and playing them. */
export const useOpenPlaylist = (playlist: Playlist, { files, partial = false, player, store, local }: PlaylistFiles, open = true) => {
  const [error, setError] = useState<string | null>(null);
  /** The order just dropped, shown while it is being saved, so the row does not jump back. */
  const [dropped, setDropped] = useState<string[] | null>(null);
  const [query, setQuery] = useState('');
  const known = new Set(files.map((f) => f.path));
  const missing = (path: string) => Boolean(local || !partial) && !known.has(path);
  const items = dropped ?? playlist.items;
  const playable = playlist.items.filter((i) => !missing(i));
  const search = useTrackSearch(open ? query : '', local ? [] : playable);
  /** A search narrows what is listed and played, and stops reordering: places in a part of a list mislead. */
  const filtered = search.active;
  const found = (path: string) => !filtered || search.matches(path, trackName(path));
  const playing = playable.filter(found);
  const track = (path: string) => local?.(path) ?? trackFromFile(path);

  return {
    items,
    listed: items.map((path, i) => ({ path, i })).filter(({ path }) => found(path)),
    playable,
    playing,
    missing,
    filtered,
    reading: search.reading,
    query,
    setQuery,
    setDropped,
    error,
    change: async (next: Change) => setError(await store.apply(next)),
    play: (path?: string) => player.play(playing.map(track), path ? playing.indexOf(path) : 0),
    shuffle: () => player.playShuffled(playing.map(track)),
  };
};

export type OpenPlaylist = ReturnType<typeof useOpenPlaylist>;
