import React, { useEffect, useRef, useState, type RefObject } from 'react';
import { HiArrowsRightLeft, HiPencil, HiQueueList } from 'react-icons/hi2';
import type { Station } from '../hooks/useStation';
import { useTrackSearch } from '../hooks/useTrackSearch';
import { useTrackTags } from '../hooks/useTrackTags';
import type { PlaylistAddon } from '../lib/pagePlugin';
import type { Playlist } from '../lib/playlists';
import { artworkUrl, type StreamStatus } from '../lib/runner';
import { searchNote } from '../lib/search';
import PlaylistChoice from './PlaylistChoice';
import SearchField from './SearchField';
import Thumb from './Thumb';
import { button, CARD_TITLE, TILE } from './ui';

/** The second line of a row whose file names no artist. */
const fileType = (path: string) => /\.([^./]+)$/.exec(path)?.[1].toUpperCase();
const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');

/** Headings and rows in the type of the listener page's Playlist screen. */
const COVER = `${TILE} w-12 h-12`;

const Words: React.FC<{ title: string; artist?: string }> = ({ title, artist }) => (
  <span className="min-w-0 flex-1 text-left">
    <span dir="auto" className="block truncate text-left font-medium text-white">
      {title}
    </span>
    {artist && (
      <span dir="auto" className="block truncate text-left text-sm text-slate-400">
        {artist}
      </span>
    )}
  </span>
);

/** One track of the playlist on air. Its tags are asked for when it is near, its cover once it is on screen. */
const PickRow: React.FC<{ item: string; on: boolean; list: RefObject<Element | null>; onPick: () => void }> = ({
  item,
  on,
  list,
  onPick,
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const tags = useTrackTags(item, ref, list);
  useEffect(() => {
    // Marks the row while the list's edge cuts it (see `flow-list`). Without an observer every row simply shows.
    const row = ref.current;
    if (!row || typeof IntersectionObserver === 'undefined') return;
    row.dataset.out = '';
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry.intersectionRatio >= 0.95) delete row.dataset.out;
        else row.dataset.out = '';
      },
      { root: list.current, threshold: [0, 0.95] },
    );
    seen.observe(row);
    return () => seen.disconnect();
  }, [list]);
  return (
    <button
      ref={ref}
      type="button"
      title={item}
      aria-current={on || undefined}
      onClick={onPick}
      className="flex h-16 w-full items-center gap-3.5 rounded-xl px-2 cursor-pointer hover:bg-white/5 active:scale-[0.98] active:bg-white/10 aria-[current]:bg-white/10"
    >
      <span className={COVER}>
        <Thumb src={artworkUrl(item)} iconSize="w-5 h-5" />
        {on && (
          <span aria-hidden="true" className="eq absolute inset-0">
            <i />
            <i />
            <i />
          </span>
        )}
      </span>
      {/* Always two lines, so the title does not move when the artist arrives. */}
      <Words title={tags?.title || fileName(item)} artist={tags ? tags.artist || fileType(item) : '\u00a0'} />
      {on && <span className="shrink-0 text-sm text-slate-400">On now</span>}
    </button>
  );
};

/** The tracks of the playlist on air: pressing one plays it now. Only the host has this; listeners do not choose the music. */
const TrackPicker: React.FC<{ playlist: Playlist; on: string; send: Station['send'] }> = ({ playlist, on, send }) => {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // Bring the one on into view, without moving the page.
    // The row's place in the list is its `li`'s: the row itself may be on the move (see `flow-list`).
    const row = list.current?.querySelector<HTMLElement>('[aria-current]')?.closest('li');
    if (list.current && row) list.current.scrollTop = row.offsetTop - list.current.clientHeight / 2 + row.offsetHeight / 2;
  }, []);
  const [query, setQuery] = useState('');
  const search = useTrackSearch(query, playlist.items);
  const shown = playlist.items.filter((item) => search.matches(item, fileName(item)));
  return (
    <div className="panel-swap">
      {playlist.items.length > 1 && (
        <div className="mb-2">
          <SearchField
            label="Search tracks"
            value={query}
            onChange={(value) => {
              setQuery(value);
              if (list.current) list.current.scrollTop = 0;
            }}
            note={search.active ? searchNote(shown.length, playlist.items.length, 'track', search.reading) : ''}
          />
        </div>
      )}
      <ol
        ref={list}
        aria-label="Tracks to play now"
        className="panel-scroll flow-list relative -mx-2 max-h-80 lg:max-h-96 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]"
      >
        {shown.map((item) => (
          <li key={item}>
            <PickRow item={item} on={item === on} list={list} onPick={() => void send({ action: 'jump', item })} />
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-slate-400">Press a track to play it now. Approved requests still play next.</p>
    </div>
  );
};

const UpNext: React.FC<{ next: StreamStatus['next'] }> = ({ next }) =>
  next.length === 0 ? (
    <p className="text-sm text-slate-400">Nothing yet. The next tracks show here once they are known.</p>
  ) : (
    <ol aria-label="Up next" className="-my-1">
      {next.map((song, i) => (
        <li
          key={song.item}
          title={[song.title, song.artist].filter(Boolean).join(' · ')}
          className="arrive group flex items-center gap-3.5"
        >
          <span className={COVER}>
            <Thumb src={song.item && artworkUrl(song.item)} iconSize="w-5 h-5" />
          </span>
          {/* The line between two songs starts at the text, so the covers form one column. */}
          <span className={`flex h-16 min-w-0 flex-1 items-center ${i > 0 ? 'border-t border-white/10' : ''}`}>
            <Words title={song.title} artist={song.artist} />
          </span>
        </li>
      ))}
    </ol>
  );

/** Another playlist for the show. Picking one does nothing yet: the switch cuts the track on air. */
const Switch: React.FC<{ playlists: Playlist[]; on: string; addon?: PlaylistAddon; onSwitch: (id: string) => void }> = ({
  playlists,
  on,
  addon,
  onSwitch,
}) => {
  const [chosen, setChosen] = useState(on);
  const picked = playlists.find((p) => p.id === chosen);
  const other = picked && picked.id !== on ? picked : undefined;
  return (
    <div className="panel-swap">
      <PlaylistChoice narrow label="Playlist to change to" playlists={playlists} value={chosen} onChange={setChosen} addon={addon} />
      <p className="mt-4 text-sm text-slate-400">Changing ends the track on air and starts the new playlist from its first track.</p>
      <button
        type="button"
        disabled={!other}
        onClick={() => other && onSwitch(other.id)}
        className={`mt-3 max-w-full ${button('primary', 'md')}`}
      >
        {/* The name on its own, so that a long one loses its end, whatever way it is written. */}
        {other ? (
          <>
            <span className="shrink-0">Change to</span>{' '}
            <span dir="auto" className="min-w-0 truncate">
              {other.name}
            </span>
          </>
        ) : (
          'Pick another playlist'
        )}
      </button>
    </div>
  );
};

interface Props {
  status: StreamStatus;
  playlists: Playlist[];
  send: Station['send'];
  addon?: PlaylistAddon;
  /** Opens the playlist on air in the Library. */
  onEdit: (playlistId: string) => void;
}

/** What the show plays after this: the next tracks, or in their place the whole playlist, or the other playlists. */
const ShowQueue: React.FC<Props> = ({ status, playlists, send, addon, onEdit }) => {
  const [mode, setMode] = useState<'next' | 'track' | 'playlist'>('next');
  const playable = playlists.filter((p) => p.items.length > 0);
  const playlist = playable.find((p) => p.id === status.playlistId);
  const others = playable.some((p) => p.id !== status.playlistId);
  const shown = (mode === 'track' && !playlist) || (mode === 'playlist' && !others) ? 'next' : mode;
  const toggle = (next: typeof mode) => setMode(shown === next ? 'next' : next);
  const pressed = 'aria-expanded:bg-white aria-expanded:text-slate-900';

  return (
    <section aria-label="Music" className="px-5 sm:px-8 py-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className={CARD_TITLE}>{{ next: 'Up next', track: 'Choose a track', playlist: 'Change playlist' }[shown]}</h3>
        {playlist && (
          <button
            type="button"
            aria-label="Edit the playlist on air"
            title={addon?.filled(playlist.id)?.onAir ?? 'Opens it in the Library. The show follows changes you make there.'}
            onClick={() => onEdit(playlist.id)}
            className={`${button('quiet')} -mr-3 shrink-0`}
          >
            <HiPencil aria-hidden="true" className="w-4 h-4" /> Edit
          </button>
        )}
      </div>
      {(playlist || others) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {playlist && (
            <button type="button" aria-expanded={shown === 'track'} onClick={() => toggle('track')} className={`${button()} ${pressed}`}>
              <HiQueueList aria-hidden="true" className="w-4 h-4" /> Choose track
            </button>
          )}
          {others && (
            <button
              type="button"
              aria-expanded={shown === 'playlist'}
              onClick={() => toggle('playlist')}
              className={`${button()} ${pressed}`}
            >
              <HiArrowsRightLeft aria-hidden="true" className="w-4 h-4" /> Change playlist
            </button>
          )}
        </div>
      )}
      <div className="mt-4">
        {shown === 'next' && <UpNext next={status.next} />}
        {shown === 'track' && playlist && <TrackPicker playlist={playlist} on={status.item} send={send} />}
        {shown === 'playlist' && (
          <Switch
            playlists={playable}
            on={status.playlistId}
            addon={addon}
            onSwitch={(playlistId) => {
              setMode('next');
              void send({ action: 'start', playlistId });
            }}
          />
        )}
      </div>
    </section>
  );
};

export default ShowQueue;
