import React, { useState } from 'react';
import type { PlaylistFiles } from '../hooks/useOpenPlaylist';
import {
  createPlaylist,
  deletePlaylist,
  freeName,
  matchEntries,
  parseM3u8,
  renamePlaylist,
  toM3u8,
  type Change,
  type Playlist,
} from '../lib/playlists';
import type { PlaylistStore } from '../hooks/usePlaylists';
import PlaylistNameForm from './PlaylistNameForm';
import { newId } from './PlaylistPicker';
import { button } from './ui';

/** Saves it as an M3U8 file. */
export const exportPlaylist = (playlist: Playlist) => {
  const url = URL.createObjectURL(new Blob([toM3u8(playlist)], { type: 'audio/x-mpegurl' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${playlist.name.replace(/[\\/:*?"<>|]/g, '_')}.m3u8`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const RenamePlaylist: React.FC<{ playlist: Playlist; store: PlaylistStore; onDone: () => void }> = ({ playlist, store, onDone }) => (
  <PlaylistNameForm
    label={`New name for ${playlist.name}`}
    submit="Save"
    initial={playlist.name}
    autoFocus
    onSubmit={async (next) => {
      const problem = await store.apply(renamePlaylist(playlist.id, next));
      if (!problem) onDone();
      return problem;
    }}
  />
);

interface DeleteProps {
  playlist: Playlist;
  onAir?: boolean;
  onDelete: (change: Change) => void;
  onKeep: () => void;
}

/** Asks before a playlist is deleted. */
export const DeletePlaylist: React.FC<DeleteProps> = ({ playlist, onAir, onDelete, onKeep }) => (
  <div className="panel-swap flex flex-wrap items-center gap-2 px-1 pt-2 pb-1 text-xs text-slate-300">
    <span>Delete this playlist? The files stay{onAir && ', and the show goes on until you stop it'}.</span>
    <button type="button" onClick={() => onDelete(deletePlaylist(playlist.id))} className={button('danger')}>
      Delete
    </button>
    <button type="button" onClick={onKeep} className={button('quiet')}>
      Keep
    </button>
  </div>
);

export const ImportPlaylist: React.FC<Pick<PlaylistFiles, 'files' | 'store' | 'local'>> = ({ files, store, local }) => {
  const [message, setMessage] = useState('');

  const load = async (file: File) => {
    if (file.size > 1_000_000) return setMessage('That file is too large to be a playlist');
    const { name, entries } = parseM3u8(await file.text());
    const { items, skipped } = matchEntries(entries, local ? undefined : files.map((f) => f.path));
    if (!items.length) return setMessage('None of the files in that playlist were found');
    const wanted = name || file.name.replace(/\.[^.]+$/, '');
    let used = wanted;
    const problem = await store.apply((all) => {
      used = freeName(all, wanted);
      return createPlaylist(newId(), used, items)(all);
    });
    setMessage(problem ?? `Imported "${used}"${skipped ? `; ${skipped} not found` : ''}`);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className={button('quiet')}>
        Import M3U8
        <input
          type="file"
          accept=".m3u8,.m3u"
          aria-label="Import M3U8"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void load(file);
          }}
        />
      </label>
      <span role="status" className="text-xs text-slate-400">
        {message}
      </span>
    </div>
  );
};
