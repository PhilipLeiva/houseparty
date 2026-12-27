import React, { useEffect, useRef, useState } from 'react';
import { HiArrowDownTray, HiArrowLeft, HiArrowsRightLeft, HiPencil, HiPlay, HiPlus, HiTrash } from 'react-icons/hi2';
import { IS_DEMO } from '../constants';
import { useOpenPlaylist, type PlaylistFiles } from '../hooks/useOpenPlaylist';
import type { FilledPlaylist, PlaylistAddon } from '../lib/pagePlugin';
import { createPlaylist, type Playlist } from '../lib/playlists';
import { matchesSearch, searchNote } from '../lib/search';
import { DeletePlaylist, exportPlaylist, ImportPlaylist, RenamePlaylist } from './PlaylistActions';
import PlaylistCover from './PlaylistCover';
import PlaylistNameForm from './PlaylistNameForm';
import { newId } from './PlaylistPicker';
import PlaylistTracks from './PlaylistTracks';
import SearchField from './SearchField';
import { button, CARD, CARD_TITLE, ICON_BUTTON } from './ui';

/** With more playlists than this there is a search. */
const SEARCH_FROM = 8;

const count = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'track' : 'tracks'}`;

const Mark: React.FC<{ filled: FilledPlaylist }> = ({ filled }) => (
  <span role="img" aria-label={filled.kind} title={filled.kind} className="shrink-0 text-emerald-300">
    <filled.Icon aria-hidden="true" className="w-4 h-4" />
  </span>
);

interface CardProps extends PlaylistFiles {
  playlist: Playlist;
  filled?: FilledPlaylist;
  /** The one that was open: the keyboard goes on from it. */
  returned: boolean;
  onOpen: () => void;
}

const PlaylistCard: React.FC<CardProps> = ({ playlist, filled, returned, onOpen, ...given }) => {
  const { name, items } = playlist;
  const { playing, play } = useOpenPlaylist(playlist, given, false);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (returned) ref.current?.focus({ preventScroll: true });
  }, [returned]);
  return (
    <li className="group relative min-w-0">
      <button
        ref={ref}
        type="button"
        aria-label={`Open ${name}, ${filled ? `${filled.kind}, ` : ''}${count(items.length)}`}
        title={name}
        onClick={onOpen}
        className="block w-full rounded-2xl text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
      >
        <PlaylistCover items={given.local ? [] : items} className="w-full transition group-hover:brightness-110" />
        <span className="mt-2 flex items-center gap-1.5 px-1 text-sm font-medium text-slate-100">
          {filled && <Mark filled={filled} />}
          <span dir="auto" className="min-w-0 truncate">
            {name}
          </span>
        </span>
        <span className="block truncate px-1 text-xs text-slate-400">{count(items.length)}</span>
      </button>
      {playing.length > 0 && (
        // The square of the cover, so that the button sits in its corner whatever the text below; only the button takes a press.
        <span className="pointer-events-none absolute inset-x-0 top-0 aspect-square">
          <button
            type="button"
            aria-label={`Play playlist ${name}`}
            title="Play"
            onClick={() => play()}
            // Always there on touch screens, where nothing can be hovered.
            className={`${button('primary')} pointer-events-auto absolute right-2 bottom-2 h-10 w-10 shadow-lg shadow-black/30 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100`}
          >
            <HiPlay aria-hidden="true" className="w-5 h-5 shrink-0" />
          </button>
        </span>
      )}
    </li>
  );
};

interface PageProps extends PlaylistFiles {
  playlist: Playlist;
  filled?: FilledPlaylist;
  /** It was just made: offer the files at once. */
  fresh: boolean;
  onBack: () => void;
}

/** One playlist: what it is, playing it, changing it, and its files. */
const PlaylistPage: React.FC<PageProps> = ({ playlist, filled, fresh, onBack, ...given }) => {
  const { name, items } = playlist;
  const open = useOpenPlaylist(playlist, given);
  const [mode, setMode] = useState<'rename' | 'delete' | null>(null);
  const toggle = (next: typeof mode) => setMode(mode === next ? null : next);
  const top = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Opened from far down the grid, the page would otherwise start in the middle.
  useEffect(() => {
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={top} className="panel-swap">
      <button type="button" onClick={onBack} className={`mb-3 ${button('quiet', 'md')}`}>
        <HiArrowLeft aria-hidden="true" className="w-4 h-4 rtl:rotate-180" /> All playlists
      </button>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-4 px-1 sm:gap-x-6">
        <PlaylistCover items={given.local ? [] : items} className="w-24 shadow-xl shadow-black/30 sm:row-span-2 sm:w-44" />
        <div className="min-w-0 self-center sm:self-end">
          <h3 ref={heading} tabIndex={-1} dir="auto" className={`${CARD_TITLE} line-clamp-3 break-words outline-none sm:text-2xl`}>
            {name}
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-400">
            {filled && <Mark filled={filled} />}
            <span>{count(items.length)}</span>
            {filled?.notice && <span className="text-amber-300">{filled.notice}</span>}
          </p>
          {filled && (
            <p dir="auto" title={filled.line} className="mt-1 line-clamp-2 text-xs text-slate-400">
              {filled.line}
            </p>
          )}
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1 sm:col-start-2">
          <button type="button" disabled={!open.playing.length} onClick={() => open.play()} className={button('primary', 'md')}>
            <HiPlay aria-hidden="true" className="w-4 h-4" /> Play
          </button>
          <button type="button" disabled={!open.playing.length} onClick={open.shuffle} className={button('secondary', 'md')}>
            <HiArrowsRightLeft aria-hidden="true" className="w-4 h-4" /> Shuffle
          </button>
          <span className="flex">
            <button
              type="button"
              aria-label={`Rename ${name}`}
              aria-expanded={mode === 'rename'}
              title="Rename"
              onClick={() => toggle('rename')}
              className={ICON_BUTTON}
            >
              <HiPencil className="w-4 h-4" />
            </button>
            {!IS_DEMO && (
              <button
                type="button"
                aria-label={`Export ${name}`}
                title="Export as M3U8"
                disabled={!items.length}
                onClick={() => exportPlaylist(playlist)}
                className={ICON_BUTTON}
              >
                <HiArrowDownTray className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              aria-label={`Delete ${name}`}
              aria-expanded={mode === 'delete'}
              title="Delete"
              onClick={() => toggle('delete')}
              className={ICON_BUTTON}
            >
              <HiTrash className="w-4 h-4" />
            </button>
          </span>
        </div>
      </div>
      {mode === 'rename' && (
        <div className="panel-swap mt-4">
          <RenamePlaylist playlist={playlist} store={given.store} onDone={() => setMode(null)} />
        </div>
      )}
      {mode === 'delete' && (
        <div className="mt-3">
          {/* Once it is gone, the grid shows by itself. */}
          <DeletePlaylist playlist={playlist} onDelete={(change) => void open.change(change)} onKeep={() => setMode(null)} />
        </div>
      )}
      <div className="mt-4">
        <PlaylistTracks {...given} playlist={playlist} open={open} filled={filled} covers={!given.local} startAdding={fresh} />
      </div>
    </div>
  );
};

interface Props extends PlaylistFiles {
  /** What plugins add. */
  addon?: PlaylistAddon;
  /** The id of the open playlist. */
  opened?: string;
  onOpen: (id: string | undefined) => void;
}

/** The playlists of the Library: a grid of them, or the one that is open. */
const LibraryPlaylists: React.FC<Props> = ({ addon, opened, onOpen, ...given }) => {
  const { store } = given;
  const all = store.playlists;
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<string>();
  const [left, setLeft] = useState<string>();
  const [query, setQuery] = useState('');
  const playlist = all.find((p) => p.id === opened);

  if (playlist)
    return (
      <PlaylistPage
        key={playlist.id}
        {...given}
        playlist={playlist}
        filled={addon?.filled(playlist.id)}
        fresh={playlist.id === fresh}
        onBack={() => {
          setLeft(playlist.id);
          setFresh(undefined);
          onOpen(undefined);
        }}
      />
    );

  const searching = all.length > SEARCH_FROM && query.trim() !== '';
  const listed = searching ? all.filter((p) => matchesSearch(query, p.name)) : all;
  return (
    <div className="panel-swap space-y-4">
      {creating && (
        <div className={`panel-swap space-y-2 p-4 ${CARD}`}>
          <PlaylistNameForm
            label="Playlist name"
            submit="Create"
            autoFocus
            onSubmit={async (name) => {
              const id = newId();
              const problem = await store.apply(createPlaylist(id, name));
              if (!problem) {
                setCreating(false);
                setFresh(id);
                onOpen(id);
              }
              return problem;
            }}
          />
          {addon?.create}
          <ImportPlaylist files={given.files} store={store} local={given.local} />
        </div>
      )}
      {all.length > SEARCH_FROM && (
        <SearchField
          label="Search playlists"
          value={query}
          onChange={setQuery}
          note={searching ? searchNote(listed.length, all.length, 'playlist', false) : ''}
        />
      )}
      {all.length === 0 && !creating && (
        <div className={`${CARD} px-5 sm:px-8 py-10 text-center`}>
          <p className="text-slate-100">No playlists yet</p>
          <p className="mt-1 text-sm text-slate-400">Make one, then add tracks from your library.</p>
          <button type="button" onClick={() => setCreating(true)} className={`mt-5 ${button('primary', 'md')}`}>
            New playlist
          </button>
        </div>
      )}
      <ul aria-label="Playlists" className="grid grid-cols-2 gap-x-4 gap-y-6 empty:hidden sm:grid-cols-3 md:grid-cols-4">
        {all.length > 0 && !searching && (
          <li className="min-w-0">
            <button
              type="button"
              aria-expanded={creating}
              onClick={() => setCreating(!creating)}
              className="group block w-full rounded-2xl text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
            >
              <span className="grid aspect-square place-items-center rounded-2xl border-2 border-dashed border-white/20 bg-white/5 transition group-hover:bg-white/10">
                <HiPlus aria-hidden="true" className="w-8 h-8 text-slate-300" />
              </span>
              <span className="mt-2 block px-1 text-sm font-medium text-slate-100">New playlist</span>
            </button>
          </li>
        )}
        {listed.map((p) => (
          <PlaylistCard
            key={p.id}
            {...given}
            playlist={p}
            filled={addon?.filled(p.id)}
            returned={p.id === left}
            onOpen={() => onOpen(p.id)}
          />
        ))}
      </ul>
    </div>
  );
};

export default LibraryPlaylists;
