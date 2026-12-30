import React, { useState } from 'react';
import { HiAdjustmentsHorizontal, HiChatBubbleLeftRight, HiQueueList } from 'react-icons/hi2';
import type { PartyRoom } from '../hooks/useParty';
import type { Station } from '../hooks/useStation';
import type { PlaylistAddon } from '../lib/pagePlugin';
import type { Playlist } from '../lib/playlists';
import InviteListeners from './InviteListeners';
import ListenerRoom from './ListenerRoom';
import OnAir from './OnAir';
import Segmented from './Segmented';
import ShowQueue from './ShowQueue';
import ShowSettings from './ShowSettings';
import SongRequests from './SongRequests';
import StartShow from './StartShow';
import { CARD } from './ui';

type Pane = 'music' | 'listeners' | 'setup';

/** The part of a show in view below 1024 px. `chat` counts what came in while the chat was out of view. */
const usePane = (room: PartyRoom['status']) => {
  const [pane, setPane] = useState<Pane>('music');
  const said = room?.messages.filter((m) => m.kind === 'person') ?? [];
  const last = Math.max(0, ...said.map((m) => m.id));
  const [seen, setSeen] = useState<number>();
  // What was there on opening the page is not new, and neither is what is being looked at. The numbers start again with the server.
  if (room && seen !== last && (seen === undefined || pane === 'listeners' || last < seen)) setSeen(last);
  return { pane, setPane, chat: seen === undefined ? 0 : said.filter((m) => m.id > seen).length };
};

interface Props {
  station: Station;
  room: PartyRoom;
  playlists: Playlist[];
  addon?: PlaylistAddon;
  /** To the playlists in the Library, with one open or none. */
  onPlaylists: (id?: string) => void;
}

/** The live radio: the stage (what is on, or how to start), then the music and the listeners, then what is set once. */
const LiveStation: React.FC<Props> = ({ station, room, playlists, addon, onPlaylists }) => {
  const { status, error, send } = station;
  const { pane, setPane, chat } = usePane(room.status);
  if (!status) return null;
  const origin = status.publicUrl ?? `${window.location.protocol}//${window.location.hostname}:${status.port}`;
  const link = `${origin}${status.pagePath}`;
  const problem = error || (status.health?.state === 'down' ? '' : status.error); // the health line says it already
  const { live } = status;
  const requests = room.status?.requests ?? [];
  const waiting = requests.filter((r) => r.state === 'waiting').length;
  // Off air there may be people waiting for the start, or the chat of the show before.
  const somebody = room.status && room.status.people.length + room.status.guests + room.status.messages.length > 0;
  /** On a small screen one part at a time while live; side by side, or off air, all of them. */
  const only = (part: Pane) => (live && pane !== part ? 'max-lg:hidden' : '');

  return (
    <div className="space-y-6">
      {live ? (
        <OnAir status={status} problem={problem} send={send} />
      ) : (
        <StartShow status={status} playlists={playlists} problem={problem} send={send} addon={addon} onPlaylists={() => onPlaylists()} />
      )}

      {live && (
        <div className="lg:hidden">
          <Segmented
            size="lg"
            label="Part of the show"
            options={[
              {
                value: 'music',
                label: 'Music',
                badge: waiting,
                icon: <HiQueueList aria-hidden="true" className="w-4 h-4 max-sm:hidden" />,
              },
              {
                value: 'listeners',
                label: 'Chat',
                badge: chat,
                icon: <HiChatBubbleLeftRight aria-hidden="true" className="w-4 h-4 max-sm:hidden" />,
              },
              { value: 'setup', label: 'Setup', icon: <HiAdjustmentsHorizontal aria-hidden="true" className="w-4 h-4 max-sm:hidden" /> },
            ]}
            value={pane}
            onChange={setPane}
          />
        </div>
      )}

      {(live || requests.length > 0 || somebody) && (
        <div
          className={`grid gap-6 ${live || (requests.length > 0 && somebody) ? 'lg:grid-cols-2' : ''} ${only('music') && only('listeners')}`}
        >
          {(live || requests.length > 0) && (
            <div className={`min-w-0 overflow-hidden ${CARD} text-left divide-y divide-white/10 ${only('music')}`}>
              <SongRequests room={room} live={live} onAir={live ? status.item : ''} />
              {live && <ShowQueue status={status} playlists={playlists} send={send} addon={addon} onEdit={onPlaylists} />}
            </div>
          )}
          {(live || somebody) && (
            <div className={`min-w-0 ${only('listeners')}`}>
              <ListenerRoom room={room} link={link} />
            </div>
          )}
        </div>
      )}

      <div className={`grid items-start gap-6 lg:grid-cols-2 ${only('setup')}`}>
        <InviteListeners
          link={link}
          audio={`${origin}${status.path}`}
          isPublic={Boolean(status.publicUrl)}
          live={live}
          listeners={status.listeners}
          onNewLink={() => void send({ action: 'newLink' })}
        />
        <ShowSettings status={status} playlists={playlists} send={send} room={room} />
      </div>
    </div>
  );
};

export default LiveStation;
