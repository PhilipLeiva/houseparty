import React, { useId, useState } from 'react';
import { HiCheck } from 'react-icons/hi2';
import type { PlaylistAddon } from '../lib/pagePlugin';
import type { Playlist } from '../lib/playlists';
import PlaylistCover, { FilledMark } from './PlaylistCover';
import { button } from './ui';

/** Shown at first: two rows, of three on a phone and five on a wider screen. */
const FIRST = { phone: 6, wide: 10 };

export const trackCount = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'track' : 'tracks'}`;

interface Props {
  /** Names the group for screen readers. */
  label: string;
  playlists: Playlist[];
  value: string;
  onChange: (id: string) => void;
  addon?: PlaylistAddon;
  /** In half a page, where five beside each other do not fit. */
  narrow?: boolean;
}

/** One playlist out of all, picked by its cover. Real radio inputs underneath, so arrow keys and screen readers work. */
const PlaylistChoice: React.FC<Props> = ({ label, playlists, value, onChange, addon, narrow = false }) => {
  const name = useId();
  const [all, setAll] = useState(false);
  const first = narrow ? FIRST.phone : FIRST.wide;
  // The chosen one is always in view, also when it is far down the list.
  const hidden = (p: Playlist, i: number) => !all && p.id !== value && i >= first;
  const hiddenOnPhone = (p: Playlist, i: number) => !all && p.id !== value && i >= FIRST.phone;
  return (
    <div>
      <div role="radiogroup" aria-label={label} className={`grid grid-cols-3 gap-x-3 gap-y-4 ${narrow ? '' : 'sm:grid-cols-5 sm:gap-x-4'}`}>
        {playlists.map((p, i) => {
          if (hidden(p, i)) return null;
          const filled = addon?.filled(p.id);
          return (
            <label key={p.id} title={p.name} className={`group min-w-0 cursor-pointer ${hiddenOnPhone(p, i) ? 'max-sm:hidden' : ''}`}>
              <input
                type="radio"
                name={name}
                value={p.id}
                checked={p.id === value}
                onChange={() => onChange(p.id)}
                className="peer sr-only"
              />
              <span className="relative block rounded-2xl outline-2 outline-offset-3 outline-transparent transition peer-checked:outline-white peer-focus-visible:outline-4 peer-focus-visible:outline-emerald-300">
                <PlaylistCover items={p.items} className="w-full transition group-hover:brightness-110" />
                {p.id === value && (
                  <span
                    aria-hidden="true"
                    className="absolute right-2 bottom-2 grid h-6 w-6 place-items-center rounded-full bg-white text-slate-900 shadow-lg shadow-black/30"
                  >
                    <HiCheck className="h-4 w-4 stroke-1" />
                  </span>
                )}
              </span>
              <span className="mt-2.5 flex items-start gap-1 text-sm leading-tight font-medium text-slate-100">
                {filled && <FilledMark filled={filled} />}
                <span dir="auto" className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">
                  {p.name}
                </span>
              </span>
              <span className="mt-0.5 block truncate text-xs text-slate-400">{trackCount(p.items.length)}</span>
              {filled?.notice && <span className="block text-xs text-amber-300">{filled.notice}</span>}
            </label>
          );
        })}
      </div>
      {!all && playlists.length > FIRST.phone && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className={`${button('quiet')} mt-3 -ml-3 ${playlists.length > first ? '' : 'sm:hidden'}`}
        >
          Show all {playlists.length}
        </button>
      )}
    </div>
  );
};

export default PlaylistChoice;
