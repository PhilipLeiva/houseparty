import React, { useRef, useState } from 'react';
import { HiBars2, HiChevronDown, HiChevronUp, HiPhoto, HiPlus, HiXMark } from 'react-icons/hi2';
import { useDragReorder } from '../hooks/useDragReorder';
import type { OpenPlaylist, PlaylistFiles } from '../hooks/useOpenPlaylist';
import { useTrackTags } from '../hooks/useTrackTags';
import type { FilledPlaylist } from '../lib/pagePlugin';
import { addManyToPlaylist, movePlaylistItem, movePlaylistItemTo, removeFromPlaylist, trackName, type Playlist } from '../lib/playlists';
import { artworkUrl } from '../lib/runner';
import { searchNote } from '../lib/search';
import AddTracks from './AddTracks';
import SearchField from './SearchField';
import Thumb from './Thumb';
import { button, ICON_BUTTON, SMALL_ICON_BUTTON, TILE } from './ui';

interface FileProps {
  path: string;
  /** Show the cover, with the title and artist from the file's tags. */
  covers: boolean;
  /** This is the file in the player. */
  current: boolean;
  missing: boolean;
  /** The file is one opened on this computer, or would be. */
  local: boolean;
  onPlay: () => void;
}

/** What a row of an open playlist says about its file; pressing it plays from there. */
const FileButton: React.FC<FileProps> = ({ path, covers, current, missing, local, onPlay }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const stored = covers && !local && !missing;
  const tags = useTrackTags(stored ? path : undefined, ref);
  const note = missing ? (local ? ' (open the file to play it)' : ' (file not found)') : '';
  const name = (covers && tags?.title) || trackName(path);
  const colour = current ? 'font-semibold text-emerald-300' : 'group-hover:text-white';

  return (
    <button
      ref={ref}
      type="button"
      disabled={missing}
      onClick={onPlay}
      title={path}
      aria-current={current || undefined}
      className={`flex min-w-0 flex-1 items-center gap-3 text-left text-sm text-slate-300 cursor-pointer disabled:text-slate-600 disabled:cursor-default ${covers ? 'h-13' : 'py-1.5'}`}
    >
      {covers && (
        <span className={`${TILE} w-10 h-10`}>
          <Thumb src={stored ? artworkUrl(path) : undefined} />
          {current && (
            <span aria-hidden="true" className="eq eq-paused absolute inset-0">
              <i />
              <i />
              <i />
            </span>
          )}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span dir="auto" className={`block truncate ${missing ? '' : colour}`}>
          {name}
          {note}
        </span>
        {/* There from the start while the tags are read, so the title does not move when the artist arrives. */}
        {stored && (!tags || tags.artist) && (
          <span dir="auto" className="block truncate text-xs text-slate-500">
            {tags?.artist ?? '\u00a0'}
          </span>
        )}
      </span>
    </button>
  );
};

interface Props extends PlaylistFiles {
  playlist: Playlist;
  open: OpenPlaylist;
  /** What a plugin says about it, when the plugin decides its files. */
  filled?: FilledPlaylist;
  covers: boolean;
  /** Left out: covers cannot be switched. */
  onCovers?: (on: boolean) => void;
  /** Add tracks is open from the start, as for a playlist that was just made. */
  startAdding?: boolean;
}

/** The files of an open playlist: add, search, play, reorder and remove. */
const PlaylistTracks: React.FC<Props> = ({
  playlist,
  open,
  filled,
  covers,
  onCovers,
  startAdding = false,
  files,
  partial = false,
  player,
  store,
  local,
}) => {
  const { name } = playlist;
  const { items, listed, filtered, reading, query, setQuery, missing, change, play, setDropped } = open;
  const listRef = useRef<HTMLOListElement>(null);
  const [adding, setAdding] = useState(startAdding);
  const addRef = useRef<HTMLButtonElement>(null);
  const closeAdding = () => {
    setAdding(false);
    addRef.current?.focus();
  };
  const { drag, offset, handleProps } = useDragReorder({
    listRef,
    count: items.length,
    gap: 0,
    page: true,
    onMove: async (from, to) => {
      const next = movePlaylistItemTo(playlist.id, items[from], to);
      const shown = next([{ ...playlist, items }]);
      if (typeof shown !== 'string') setDropped(shown[0].items);
      await change(next);
      setDropped(null);
    },
  });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-1 pt-1">
        {filled ? (
          filled.tools
        ) : (
          <button ref={addRef} type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className={button('quiet')}>
            <HiPlus aria-hidden="true" className="w-4 h-4" />
            Add tracks
          </button>
        )}
        {onCovers && items.length > 0 && !local && (
          <button type="button" aria-pressed={covers} onClick={() => onCovers(!covers)} className={button('quiet')}>
            <HiPhoto aria-hidden="true" className="w-4 h-4" />
            {covers ? 'Hide covers' : 'Show covers'}
          </button>
        )}
      </div>
      {adding && !filled && (
        <AddTracks
          playlist={playlist}
          files={files}
          cutOff={!local && partial}
          tagged={!local}
          onAdd={(paths) => store.apply(addManyToPlaylist(playlist.id, paths))}
          onClose={closeAdding}
        />
      )}
      {items.length > 1 && (
        <div className="py-1">
          <SearchField
            label={`Search ${name}`}
            value={query}
            onChange={setQuery}
            note={
              filtered
                ? `${searchNote(listed.length, items.length, 'file', reading)}${listed.length ? ' Play plays these' + (filled ? '.' : '; clear the search to reorder.') : ''}`
                : ''
            }
          />
        </div>
      )}
      <ol ref={listRef} aria-label={`Files in ${name}`} className="panel-swap pt-1">
        {items.length === 0 && (
          <li className="px-2 py-1 text-xs text-slate-500">
            {filled?.empty ?? 'Empty. Use Add tracks, or the playlist button next to a file.'}
          </li>
        )}
        {listed.map(({ path, i }) => (
          <li
            key={path}
            style={offset(i) ? { transform: `translateY(${offset(i)}px)` } : undefined}
            className={`group flex items-center gap-1 rounded-xl ${
              drag?.from === i ? 'relative z-10 bg-slate-700 shadow-xl shadow-black/50' : drag ? 'transition-transform duration-200' : ''
            }`}
          >
            {!filtered && !filled && (
              <span
                aria-hidden="true"
                title="Drag to reorder"
                {...handleProps(i)}
                className={`self-stretch grid place-items-center w-7 shrink-0 touch-none select-none text-slate-600 group-hover:text-slate-400 ${drag ? 'cursor-grabbing' : 'cursor-grab'}`}
              >
                <HiBars2 className="w-4 h-4" />
              </span>
            )}
            <FileButton
              path={path}
              // While searching, the titles and artists searched are shown, so that each match makes sense.
              covers={(covers || filtered) && !local}
              current={player.current?.id === path}
              missing={missing(path)}
              local={Boolean(local)}
              onPlay={() => play(path)}
            />
            {(filtered || filled ? [] : ([-1, 1] as const)).map((step) => (
              <button
                key={step}
                type="button"
                aria-label={`Move ${trackName(path)} ${step < 0 ? 'up' : 'down'} in ${name}`}
                title={step < 0 ? 'Move up' : 'Move down'}
                disabled={step < 0 ? i === 0 : i === items.length - 1}
                onClick={() => change(movePlaylistItem(playlist.id, path, step))}
                // A phone has no room for these beside a cover: the handle drags there, and they stay for keyboards and screen readers.
                className={`${SMALL_ICON_BUTTON} ${covers && !local ? 'max-sm:sr-only max-sm:focus-visible:not-sr-only' : ''}`}
              >
                {step < 0 ? <HiChevronUp className="w-4 h-4" /> : <HiChevronDown className="w-4 h-4" />}
              </button>
            ))}
            {!filled && (
              <button
                type="button"
                aria-label={`Remove ${trackName(path)} from ${name}`}
                title="Remove"
                onClick={() => change(removeFromPlaylist(playlist.id, path))}
                className={ICON_BUTTON}
              >
                <HiXMark className="w-4 h-4" />
              </button>
            )}
          </li>
        ))}
      </ol>
      {open.error && (
        <p role="alert" className="px-1 pt-1 text-xs text-red-400">
          {open.error}
        </p>
      )}
    </>
  );
};

export default PlaylistTracks;
