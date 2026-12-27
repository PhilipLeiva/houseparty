import React, { useState } from 'react';
import { HiArrowDownTray, HiChevronDown, HiPencil, HiPlay, HiSignal, HiTrash } from 'react-icons/hi2';
import { IS_DEMO } from '../constants';
import { useOpenPlaylist, type PlaylistFiles } from '../hooks/useOpenPlaylist';
import { loadCovers, saveCovers } from '../lib/coversPref';
import type { PlaylistAddon } from '../lib/pagePlugin';
import { createPlaylist, type Playlist } from '../lib/playlists';
import { DeletePlaylist, exportPlaylist, ImportPlaylist, RenamePlaylist } from './PlaylistActions';
import PlaylistNameForm from './PlaylistNameForm';
import { newId } from './PlaylistPicker';
import PlaylistTracks from './PlaylistTracks';
import { ICON_BUTTON, SECTION_TITLE } from './ui';

interface Props extends PlaylistFiles {
  /** Set when the container can broadcast. */
  onGoLive?: (playlistId: string) => void;
  /** The playlist being broadcast, if one is. */
  livePlaylistId?: string;
  /** What plugins add. */
  addon?: PlaylistAddon;
}

interface RowProps extends Props {
  playlist: Playlist;
  covers: boolean;
  onCovers: (on: boolean) => void;
}

const Row: React.FC<RowProps> = ({
  playlist,
  files,
  partial = false,
  player,
  store,
  local,
  onGoLive,
  livePlaylistId,
  covers,
  onCovers,
  addon,
}) => {
  const filled = addon?.filled(playlist.id);
  const onAir = playlist.id === livePlaylistId;
  const [mode, setMode] = useState<'closed' | 'open' | 'rename' | 'delete'>('closed');
  const { name } = playlist;
  const open = useOpenPlaylist(playlist, { files, partial, player, store, local }, mode === 'open');
  const { items, playable, playing, filtered, play, change } = open;
  const toggle = (next: typeof mode) => setMode(mode === next ? 'closed' : next);

  return (
    <li className="rounded-xl bg-white/[0.03] p-1.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={filtered ? `Play the files found in ${name}` : `Play playlist ${name}`}
          title={filtered ? 'Play the files found' : 'Play'}
          disabled={!playing.length}
          onClick={() => play()}
          className={ICON_BUTTON}
        >
          <HiPlay className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-expanded={mode === 'open'}
          onClick={() => toggle('open')}
          className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
        >
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-sm text-slate-200">
              {filled && (
                <span role="img" aria-label={filled.kind} title={filled.kind} className="shrink-0 text-emerald-300">
                  <filled.Icon aria-hidden="true" className="w-3.5 h-3.5" />
                </span>
              )}
              <span dir="auto" className="truncate">
                {name}
              </span>
            </span>
            {filled && (
              <span dir="auto" title={filled.line} className="block truncate text-xs text-slate-400">
                {filled.line}
              </span>
            )}
            <span className="flex flex-wrap gap-x-2 text-xs text-slate-500">
              <span>
                {items.length} {items.length === 1 ? 'file' : 'files'}
              </span>
              {filled?.notice && <span className="text-amber-300">{filled.notice}</span>}
              {onAir && <span className="text-red-400">On air</span>}
            </span>
          </span>
          <HiChevronDown
            aria-hidden="true"
            className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${mode === 'open' ? 'rotate-180' : ''}`}
          />
        </button>
        {onGoLive && (
          <button
            type="button"
            aria-label={`Go live with ${name}`}
            title="Go live: stream this playlist"
            disabled={!playable.length}
            onClick={() => onGoLive(playlist.id)}
            className={ICON_BUTTON}
          >
            <HiSignal className="w-4 h-4" />
          </button>
        )}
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
        <button type="button" aria-label={`Rename ${name}`} title="Rename" onClick={() => toggle('rename')} className={ICON_BUTTON}>
          <HiPencil className="w-4 h-4" />
        </button>
        <button type="button" aria-label={`Delete ${name}`} title="Delete" onClick={() => toggle('delete')} className={ICON_BUTTON}>
          <HiTrash className="w-4 h-4" />
        </button>
      </div>
      {mode === 'rename' && (
        <div className="panel-swap px-1 pt-2 pb-1">
          <RenamePlaylist playlist={playlist} store={store} onDone={() => setMode('closed')} />
        </div>
      )}
      {mode === 'delete' && <DeletePlaylist playlist={playlist} onAir={onAir} onDelete={change} onKeep={() => setMode('closed')} />}
      {mode === 'open' && onAir && (
        <p className="panel-swap px-2 pt-2 pb-1 text-xs text-slate-400">
          {filled?.onAir ??
            'The show follows changes you make here. The song playing now always finishes, and approved requests still play next.'}
        </p>
      )}
      {mode === 'open' && (
        <PlaylistTracks
          playlist={playlist}
          open={open}
          filled={filled}
          covers={covers}
          onCovers={onCovers}
          files={files}
          partial={partial}
          player={player}
          store={store}
          local={local}
        />
      )}
      {/* An open one says it under its files. */}
      {mode !== 'open' && open.error && (
        <p role="alert" className="px-1 pt-1 text-xs text-red-400">
          {open.error}
        </p>
      )}
    </li>
  );
};

/** The user's own playlists. */
const PlaylistSection: React.FC<Props> = (props) => {
  const [covers, setCovers] = useState(loadCovers);
  const chooseCovers = (on: boolean) => {
    saveCovers(on);
    setCovers(on);
  };

  return (
    <section aria-label="Playlists" className="mt-10 space-y-3 text-left">
      <h2 className={`px-1 ${SECTION_TITLE}`}>
        Playlists <span className="font-normal text-slate-400">{props.store.playlists.length}</span>
      </h2>
      <PlaylistNameForm
        label="Playlist name"
        submit="Create playlist"
        onSubmit={(name) => props.store.apply(createPlaylist(newId(), name))}
      />
      {props.addon?.create}
      <ImportPlaylist {...props} />
      {props.store.playlists.length > 0 && (
        <ul className="space-y-1">
          {props.store.playlists.map((p) => (
            <Row key={p.id} playlist={p} covers={covers} onCovers={chooseCovers} {...props} />
          ))}
        </ul>
      )}
    </section>
  );
};

export default PlaylistSection;
