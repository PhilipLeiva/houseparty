import React, { useState } from 'react';
import { HiArrowUp, HiCheck, HiForward } from 'react-icons/hi2';
import type { PartyRoom } from '../hooks/useParty';
import { MESSAGE_MAX, type PartyCommand, type SongRequest } from '../lib/party';
import { artworkUrl } from '../lib/runner';
import Chat from './Chat';
import Thumb from './Thumb';
import Toggle from './Toggle';
import FoldIcon from './FoldIcon';
import { button, CARD, CARD_TITLE, FOLD_SUMMARY, PART_TITLE, TILE } from './ui';

interface RowProps {
  request: SongRequest;
  /** The show is on, so there is something to play it after. */
  live: boolean;
  /** The track is the one on air. */
  playing: boolean;
  send: (command: PartyCommand) => Promise<boolean>;
}

// The actions take a line of their own on a phone, where there is no room beside the title.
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
      <div className="flex basis-full items-center justify-end gap-1 sm:basis-auto">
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
  /** The chat, requests and people, kept by the Party view so they load with the rest of it. */
  room: PartyRoom;
  live: boolean;
  /** The playlist item on air, or ''. */
  onAir: string;
}

/** The host's side of the listener page: who is there, the chat, and song requests to approve. */
const SECTION = 'border-t border-white/10 px-5 sm:px-8 py-5 space-y-3';

const ListenerRoom: React.FC<Props> = ({ room, live, onAir }) => {
  const { status, error, send } = room;
  const [line, setLine] = useState('');
  if (!status) return null;
  const { settings, people, guests } = status;
  const here = [...people, ...(guests ? [`${guests} ${guests === 1 ? 'guest' : 'guests'}`] : [])];
  const open = status.requests.filter((r) => r.state === 'waiting');
  const answered = status.requests.filter((r) => r.state !== 'waiting').slice(-5);
  const set = (change: Partial<typeof settings>) => send({ action: 'settings', settings: { ...settings, ...change } });
  const on = [settings.chat && 'Chat', settings.requests && 'Requests', settings.upNext && 'Up next', settings.ratings && 'Likes'].filter(
    Boolean,
  );
  // Likes are lines in the chat, and still arrive when the chat is off.
  const lines = settings.chat ? status.messages : status.messages.filter((m) => m.kind === 'rating');

  return (
    <section aria-label="Listeners" className={`overflow-hidden ${CARD} text-left`}>
      <div className="px-5 sm:px-8 pt-6 pb-5">
        <h3 className={CARD_TITLE}>Listeners</h3>
        <p dir="auto" className="mt-1 text-sm text-slate-400 break-words">
          {here.length ? `On the page now: ${here.join(', ')}` : 'Nobody has the listen page open.'}
        </p>
      </div>
      <details className="border-t border-white/10">
        <summary className={FOLD_SUMMARY}>
          <span className="shrink-0 font-medium text-slate-200">Listener page</span>
          <span className="ml-auto min-w-0 truncate text-slate-400">{on.length ? on.join(' · ') : 'Player only'}</span>
          <FoldIcon />
        </summary>
        <div className="px-5 sm:px-8 pb-3 divide-y divide-white/10">
          <Toggle label="Chat" description="Listeners write one-line messages" checked={settings.chat} onChange={(chat) => set({ chat })} />
          <Toggle
            label="Take song requests"
            description="Listeners tap Like a second time to ask for a track"
            checked={settings.requests}
            onChange={(requests) => set({ requests })}
          />
          <Toggle
            label="Show what plays next"
            description="The next three songs on the page"
            checked={settings.upNext}
            onChange={(upNext) => set({ upNext })}
          />
          <Toggle
            label="Likes and dislikes"
            description="Listeners rate tracks; you see who chose what"
            checked={settings.ratings}
            onChange={(ratings) => set({ ratings })}
          />
        </div>
      </details>

      {(settings.requests || open.length > 0) && (
        <div className={SECTION}>
          <h4 className={PART_TITLE}>
            Requests <span className="font-normal text-slate-400">{open.length}</span>
          </h4>
          <p className="text-sm text-slate-400">
            {open.length === 0
              ? 'No requests yet. Listeners ask by tapping Like twice on a track.'
              : live
                ? 'Play next puts the track after the one on air. The listener sees your answer.'
                : 'Go live to play a request. You can decline one at any time.'}
          </p>
          {open.length + answered.length > 0 && (
            <ul aria-label="Song requests" className="divide-y divide-white/10">
              {[...open, ...answered.reverse()].map((r) => (
                <RequestRow key={r.id} request={r} live={live} playing={r.item === onAir} send={send} />
              ))}
            </ul>
          )}
        </div>
      )}

      {(settings.chat || lines.length > 0) && (
        <div className={SECTION}>
          <h4 className={PART_TITLE}>{settings.chat ? 'Chat' : 'Likes'}</h4>
          {lines.length > 0 && <Chat messages={lines} onRemove={(id) => void send({ action: 'delete', id })} />}
          {settings.chat && (
            <form
              className="relative"
              onSubmit={async (e) => {
                e.preventDefault();
                if (line.trim() && (await send({ action: 'say', text: line }))) setLine('');
              }}
            >
              <input
                aria-label="Message to listeners"
                placeholder="Say something as Host"
                value={line}
                maxLength={MESSAGE_MAX}
                autoComplete="off"
                enterKeyHint="send"
                onChange={(e) => setLine(e.target.value)}
                className="h-11 w-full rounded-full border border-white/20 bg-black/25 pl-4 pr-13 text-slate-100 text-ellipsis transition placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              <button
                type="submit"
                aria-label="Send"
                disabled={!line.trim()}
                className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-emerald-500 text-slate-950 cursor-pointer transition active:scale-90 disabled:cursor-default disabled:bg-white/10 disabled:text-white disabled:opacity-60"
              >
                <HiArrowUp aria-hidden="true" className="h-4 w-4 stroke-1" />
              </button>
            </form>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="px-5 sm:px-8 pb-5 text-sm text-red-400">
          {error}
        </p>
      )}
    </section>
  );
};

export default ListenerRoom;
