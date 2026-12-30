import React, { useState } from 'react';
import { HiArrowUp } from 'react-icons/hi2';
import type { PartyRoom } from '../hooks/useParty';
import { MESSAGE_MAX } from '../lib/party';
import Chat from './Chat';
import CopyButton from './CopyButton';
import { button, CARD, CARD_TITLE } from './ui';

/** Names in view before the rest is a number. */
const NAMES = 12;
const CHIP = 'max-w-full truncate rounded-full bg-white/10 px-3 py-1 text-xs text-slate-200';

interface Props {
  /** The chat, requests and people, kept by the Party view so they load with the rest of it. */
  room: PartyRoom;
  /** The listener page, to send to someone. */
  link: string;
}

/** Who is on the listener page, and the chat with them. */
const ListenerRoom: React.FC<Props> = ({ room, link }) => {
  const { status, error, send } = room;
  const [line, setLine] = useState('');
  const [all, setAll] = useState(false);
  if (!status) return null;
  const { settings, people, guests } = status;
  const names = all ? people : people.slice(0, NAMES);
  const rest = people.length - names.length;
  // Likes are lines in the chat, and still arrive when the chat is off.
  const lines = settings.chat ? status.messages : status.messages.filter((m) => m.kind === 'rating');

  return (
    <section aria-label="Listeners" className={`flex h-full flex-col ${CARD} px-5 sm:px-8 py-6 text-left`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className={CARD_TITLE}>Listeners</h3>
        <CopyButton key={link} text={link} label="Copy link" done="Listen link copied" />
      </div>
      {people.length + guests > 0 ? (
        <ul aria-label="On the page now" className="mt-3 flex flex-wrap gap-1.5">
          {names.map((name) => (
            <li key={name} dir="auto" title={name} className={CHIP}>
              {name}
            </li>
          ))}
          {rest > 0 && (
            <li>
              <button type="button" onClick={() => setAll(true)} className={`${button()} !py-1`}>
                {rest} more
              </button>
            </li>
          )}
          {guests > 0 && (
            <li className={CHIP}>
              {guests} {guests === 1 ? 'guest' : 'guests'}
            </li>
          )}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-slate-400">Nobody has the listen page open. Send the link to invite people.</p>
      )}

      {lines.length > 0 && (
        <div className="mt-3 mb-3">
          <Chat messages={lines} onRemove={(id) => void send({ action: 'delete', id })} />
        </div>
      )}
      {settings.chat ? (
        <div className="mt-auto pt-2">
          {lines.length === 0 && <p className="py-6 text-center text-sm text-slate-400">No messages yet.</p>}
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
        </div>
      ) : (
        <p className="mt-auto pt-3 text-sm text-slate-400">The chat is off. Turn it on under Listener page.</p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}
    </section>
  );
};

export default ListenerRoom;
