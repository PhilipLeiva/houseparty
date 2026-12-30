import React from 'react';
import { HiCheck, HiForward } from 'react-icons/hi2';
import type { PartyRoom } from '../hooks/useParty';
import type { PartyCommand, SongRequest } from '../lib/party';
import { artworkUrl } from '../lib/runner';
import Thumb from './Thumb';
import { button, CARD_TITLE, TILE } from './ui';

interface RowProps {
  request: SongRequest;
  /** The show is on, so there is something to play it after. */
  live: boolean;
  /** The track is the one on air. */
  playing: boolean;
  send: (command: PartyCommand) => Promise<boolean>;
}

// The actions take a line of their own on a phone and in half a page, where there is no room beside the title.
const RequestRow: React.FC<RowProps> = ({ request: { id, from, text, state, item }, live, playing, send }) => (
  <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
    <span className={`${TILE} w-10 h-10 ${state === 'waiting' ? '' : 'opacity-50'}`}>
      <Thumb src={artworkUrl(item)} />
    </span>
    <div className="min-w-0 flex-1">
      <p dir="auto" title={text} className={`truncate text-sm ${state === 'waiting' ? 'text-slate-200' : 'text-slate-400'}`}>
        {text}
      </p>
      <p className="text-xs text-slate-400 break-words">
        <bdi>{from}</bdi>
        {state === 'waiting' && playing && ' · On air now'}
      </p>
    </div>
    {state === 'waiting' ? (
      <div className="flex basis-full items-center justify-end gap-1 sm:max-lg:basis-auto">
        <button type="button" disabled={!live || playing} onClick={() => send({ action: 'approve', id })} className={button()}>
          <HiForward aria-hidden="true" className="w-4 h-4" /> Play next
        </button>
        <button type="button" onClick={() => send({ action: 'decline', id })} className={button('quiet')}>
          Decline
        </button>
      </div>
    ) : (
      <span className="flex shrink-0 items-center gap-1 text-xs text-slate-400">
        {state === 'added' && <HiCheck aria-hidden="true" className="w-4 h-4" />}
        {state === 'added' ? 'Queued' : 'Declined'}
      </span>
    )}
  </li>
);

interface Props {
  room: PartyRoom;
  live: boolean;
  /** The playlist item on air, or ''. */
  onAir: string;
}

/** The tracks listeners asked for, to play next or decline. Nothing is shown until somebody asks. */
const SongRequests: React.FC<Props> = ({ room: { status, send }, live, onAir }) => {
  const requests = status?.requests ?? [];
  if (!requests.length) return null;
  const open = requests.filter((r) => r.state === 'waiting');
  const answered = requests.filter((r) => r.state !== 'waiting').slice(-5);
  return (
    <section aria-label="Requests" className="px-5 sm:px-8 pt-6 pb-3">
      <h3 className={CARD_TITLE}>
        Requests <span className="font-normal text-slate-400">{open.length}</span>
      </h3>
      {open.length > 0 && (
        <p className="mt-1 text-sm text-slate-400">
          {live
            ? 'Play next puts the track after the one on air. The listener sees your answer.'
            : 'Go live to play a request. You can decline one at any time.'}
        </p>
      )}
      <ul aria-label="Song requests" className="mt-1 divide-y divide-white/10">
        {[...open, ...answered.reverse()].map((r) => (
          <RequestRow key={r.id} request={r} live={live} playing={r.item === onAir} send={send} />
        ))}
      </ul>
    </section>
  );
};

export default SongRequests;
