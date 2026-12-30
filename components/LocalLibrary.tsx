import React, { useState } from 'react';
import { HiPlay, HiPlus, HiQueueList } from 'react-icons/hi2';
import { trackFromLocal, type LocalFiles } from '../hooks/useLocalFiles';
import type { Player } from '../hooks/usePlayer';
import { usePlaylists } from '../hooks/usePlaylists';
import { browserStorage } from '../lib/playlistStore';
import { matchesSearch, searchNote } from '../lib/search';
import LibraryPlaylists from './LibraryPlaylists';
import LibraryTabs, { type LibraryPlace } from './LibraryTabs';
import PlaylistPicker from './PlaylistPicker';
import SearchField from './SearchField';
import SourceButton, { type ShownSource } from './SourceButton';
import { button, CARD, ICON_BUTTON, TILE } from './ui';

interface Props {
  local: LocalFiles;
  player: Player;
  place: LibraryPlace;
  onPlace: (place: LibraryPlace) => void;
  /** Their content is shown above this card. */
  sources?: readonly ShownSource[];
}

/** Without the container: play files from this computer, with playlists kept in this browser. */
const LocalLibrary: React.FC<Props> = ({ local, player, place, onPlace, sources = [] }) => {
  const playlists = usePlaylists(browserStorage);
  const inPlaylists = playlists.available && place.part === 'playlists';
  const [picking, setPicking] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [over, setOver] = useState(false);
  const { files, add } = local;
  const [query, setQuery] = useState('');
  const shown = files.filter((f) => matchesSearch(query, f.path));
  const find = (path: string) => {
    const file = files.find((f) => f.path === path);
    return file && trackFromLocal(file);
  };

  return (
    <section
      aria-label="Your files"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        setSkipped(add([...e.dataTransfer.files]));
      }}
      className={`${CARD} p-4 sm:px-6 text-left transition-shadow ${over ? 'ring-2 ring-emerald-400' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400">
          <span className="font-semibold text-slate-200">Play your files</span> · choose or drop audio and video from this computer. Nothing
          is uploaded.
        </p>
        <div className="flex gap-2">
          {sources.map((source) => (
            <SourceButton key={source.id} source={source} />
          ))}
          <label className={button('secondary', 'md')}>
            Open files
            <input
              type="file"
              multiple
              accept="audio/*,video/*,.mkv,.opus,.flac,.m4a"
              aria-label="Open files"
              className="sr-only"
              onChange={(e) => {
                setSkipped(add([...(e.target.files ?? [])]));
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>
      {skipped > 0 && (
        <p role="status" className="mt-2 text-xs text-amber-300">
          {skipped} {skipped === 1 ? 'file is' : 'files are'} not a playable type.
        </p>
      )}
      {playlists.available && (
        <div className="mt-4">
          <LibraryTabs place={place} onPlace={onPlace} />
        </div>
      )}
      {!inPlaylists && files.length > 1 && (
        <div className="mt-3">
          <SearchField
            label="Search your files"
            value={query}
            onChange={setQuery}
            note={query.trim() ? searchNote(shown.length, files.length, 'file', false) : ''}
          />
        </div>
      )}
      {!inPlaylists && files.length > 0 && (
        <ul aria-label="Opened files" className="panel-scroll mt-3 space-y-1 max-h-96 overflow-y-auto">
          {shown.map((f, i) => (
            <li key={f.path} className="flex flex-wrap items-center gap-1 rounded-xl bg-white/[0.03] p-1.5">
              <button
                type="button"
                aria-label={`Play ${f.path}`}
                onClick={() => player.play(shown.map(trackFromLocal), i)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
              >
                <span className={`${TILE} w-11 h-11`}>
                  <HiPlay aria-hidden="true" className="w-4 h-4 text-white" />
                </span>
                <span className="min-w-0 line-clamp-2 break-words text-sm text-slate-200">{f.path}</span>
              </button>
              <button
                type="button"
                aria-label={`Add ${f.path} to queue`}
                title="Add to queue"
                onClick={() => player.enqueue(trackFromLocal(f))}
                className={ICON_BUTTON}
              >
                <HiPlus className="w-4 h-4" />
              </button>
              {playlists.available && (
                <button
                  type="button"
                  aria-label={`Add ${f.path} to a playlist`}
                  aria-expanded={picking === f.path}
                  title="Add to playlist"
                  onClick={() => setPicking(picking === f.path ? null : f.path)}
                  className={ICON_BUTTON}
                >
                  <HiQueueList className="w-4 h-4" />
                </button>
              )}
              {picking === f.path && <PlaylistPicker path={f.path} store={playlists} />}
            </li>
          ))}
        </ul>
      )}
      {inPlaylists && (
        <LibraryPlaylists
          files={files}
          player={player}
          store={playlists}
          local={find}
          opened={place.playlist}
          onOpen={(playlist) => onPlace({ part: 'playlists', playlist })}
        />
      )}
    </section>
  );
};

export default LocalLibrary;
