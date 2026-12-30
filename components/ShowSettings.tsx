import React from 'react';
import type { PartyRoom } from '../hooks/useParty';
import type { Station } from '../hooks/useStation';
import { CROSSFADES, type PartySettings } from '../lib/party';
import type { Playlist } from '../lib/playlists';
import type { StreamStatus } from '../lib/runner';
import LicenceNotice from './LicenceNotice';
import PlannedStart from './PlannedStart';
import Segmented from './Segmented';
import Toggle from './Toggle';
import { CARD, CARD_TITLE } from './ui';

const FADES = CROSSFADES.map((s) => ({ value: String(s), label: s ? `${s} s` : 'Off', name: s ? `${s} s of crossfade` : 'Off' }));

const SWITCHES: { key: keyof PartySettings; label: string; description: string }[] = [
  { key: 'chat', label: 'Chat', description: 'Listeners write one-line messages' },
  { key: 'requests', label: 'Take song requests', description: 'Listeners tap Like a second time to ask for a track' },
  { key: 'upNext', label: 'Show what plays next', description: 'The next three songs on the page' },
  { key: 'ratings', label: 'Likes and dislikes', description: 'Listeners rate tracks; you see who chose what' },
];

interface Props {
  status: StreamStatus;
  playlists: Playlist[];
  send: Station['send'];
  room: PartyRoom;
}

const PART = 'px-5 sm:px-8 py-5';

/** What is set once and then left alone: what listeners can do, how tracks follow each other, and the next show. */
const ShowSettings: React.FC<Props> = ({ status, playlists, send, room }) => {
  const settings = room.status?.settings;
  const plan = status.live && (status.planned || playlists.some((p) => p.items.length > 0));
  return (
    <section aria-label="Show settings" className={`overflow-hidden ${CARD} text-left divide-y divide-white/10`}>
      {settings && (
        <div className="px-5 sm:px-8 pt-6 pb-2">
          <h3 className={CARD_TITLE}>Listener page</h3>
          <div className="mt-1 divide-y divide-white/10">
            {SWITCHES.map(({ key, label, description }) => (
              <Toggle
                key={key}
                label={label}
                description={description}
                checked={settings[key]}
                onChange={(on) => void room.send({ action: 'settings', settings: { ...settings, [key]: on } })}
              />
            ))}
          </div>
        </div>
      )}
      <div className={PART}>
        <h4 className="text-sm font-medium text-slate-100">Crossfade</h4>
        <p className="mt-0.5 mb-3 text-xs text-slate-400">
          {status.crossfade ? 'Each track blends into the next. Skip fades quickly.' : 'Tracks play one after the other, as they are.'}
        </p>
        <Segmented
          label="Crossfade"
          options={FADES}
          value={String(status.crossfade)}
          onChange={(seconds) => void send({ action: 'crossfade', seconds: Number(seconds) })}
        />
      </div>
      {/* Off air the plan is made where a show is started. */}
      {plan && (
        <div className={PART}>
          <h4 className="text-sm font-medium text-slate-100">Planned start</h4>
          <p className="mt-0.5 mb-3 text-xs text-slate-400">A playlist that takes over at a set time.</p>
          <PlannedStart planned={status.planned} playlists={playlists} send={send} />
        </div>
      )}
      {status.live && <LicenceNotice />}
    </section>
  );
};

export default ShowSettings;
