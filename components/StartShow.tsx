import React, { useState } from 'react';
import { HiSignal } from 'react-icons/hi2';
import type { Station } from '../hooks/useStation';
import type { PlaylistAddon } from '../lib/pagePlugin';
import type { Playlist } from '../lib/playlists';
import type { StreamStatus } from '../lib/runner';
import LicenceNotice from './LicenceNotice';
import PlannedStart from './PlannedStart';
import PlaylistChoice from './PlaylistChoice';
import { button, CARD } from './ui';

interface Props {
  status: StreamStatus;
  playlists: Playlist[];
  problem: string;
  send: Station['send'];
  addon?: PlaylistAddon;
  /** Playlists are made and changed in the Library. */
  onPlaylists: () => void;
}

/** The stage while nothing is on: pick a playlist by its cover, then go live now or at a set time. */
const StartShow: React.FC<Props> = ({ status, playlists, problem, send, addon, onPlaylists }) => {
  const playable = playlists.filter((p) => p.items.length > 0);
  const [chosen, setChosen] = useState('');
  const playlist = playable.find((p) => p.id === chosen) ?? playable[0];

  return (
    <section aria-label="Live stream" className={`overflow-hidden ${CARD} text-left`}>
      <div className="px-5 sm:px-8 pt-6 sm:pt-8 pb-6">
        <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[13px] font-medium text-slate-300">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-white/40" />
          Off air
        </p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h3 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">Start a show</h3>
            <p className="mt-1 text-sm text-slate-400">Everyone with the link hears the playlist, on repeat until you stop it.</p>
          </div>
          {playlist && (
            <button type="button" onClick={onPlaylists} className={`${button('quiet')} -ml-3 sm:ml-0 sm:-mr-3`}>
              Edit playlists
            </button>
          )}
        </div>

        {playlist ? (
          <div className="mt-6">
            <PlaylistChoice label="Playlist to play" playlists={playable} value={playlist.id} onChange={setChosen} addon={addon} />
          </div>
        ) : (
          <div className="mt-6">
            <p className="text-sm text-slate-300">A show plays one of your playlists. Make one in the Library and add songs to it first.</p>
            <button type="button" onClick={onPlaylists} className={`mt-4 ${button('primary', 'md')}`}>
              Go to playlists
            </button>
          </div>
        )}
      </div>

      {(playlist || status.planned) && (
        <div className="flex flex-col gap-x-6 gap-y-3 border-t border-white/10 bg-black/15 px-5 sm:px-8 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          {playlist && (
            <button
              type="button"
              onClick={() => void send({ action: 'start', playlistId: playlist.id })}
              className={`${button('primary', 'lg')} max-w-full min-w-0 sm:max-w-md`}
            >
              <HiSignal aria-hidden="true" className="w-5 h-5 shrink-0" />
              {/* The name on its own, so that a long one loses its end, whatever way it is written. */}
              <span className="shrink-0">Go live with</span>{' '}
              <span dir="auto" className="min-w-0 truncate">
                {playlist.name}
              </span>
            </button>
          )}
          <PlannedStart planned={status.planned} playlists={playlists} playlistId={playlist?.id} send={send} />
        </div>
      )}
      {problem && (
        <p role="alert" className="border-t border-white/10 px-5 sm:px-8 py-4 text-sm text-red-400 wrap-anywhere">
          {problem}
        </p>
      )}
      <LicenceNotice />
    </section>
  );
};

export default StartShow;
