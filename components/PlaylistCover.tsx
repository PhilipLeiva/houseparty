import React, { useState } from 'react';
import { HiQueueList } from 'react-icons/hi2';
import type { FilledPlaylist } from '../lib/pagePlugin';
import { artworkUrl } from '../lib/runner';
import Thumb from './Thumb';

/** How many files are tried for a cover before giving up. */
const TRIED = 12;

/** Before the name of a playlist that a plugin fills. */
export const FilledMark: React.FC<{ filled: FilledPlaylist }> = ({ filled }) => (
  <span role="img" aria-label={filled.kind} title={filled.kind} className="shrink-0 text-emerald-300">
    <filled.Icon aria-hidden="true" className="w-4 h-4" />
  </span>
);

/** The picture of a playlist: the covers of its first files that have one, four together or else the first. */
const PlaylistCover: React.FC<{ items: string[]; className?: string }> = ({ items, className = '' }) => {
  const [without, setWithout] = useState<ReadonlySet<string>>(new Set());
  const found = items
    .slice(0, TRIED)
    .filter((path) => !without.has(path))
    .slice(0, 4);
  const shown = found.length === 4 ? found : found.slice(0, 1);
  return (
    <span
      aria-hidden="true"
      className={`grid aspect-square overflow-hidden rounded-2xl bg-linear-to-br from-white/20 to-white/5 ${shown.length === 4 ? 'grid-cols-2 grid-rows-2' : ''} ${className}`}
    >
      {shown.map((path) => (
        <span key={path} className="grid min-h-0 min-w-0 place-items-center overflow-hidden">
          <Thumb src={artworkUrl(path)} onMissing={() => setWithout((seen) => new Set(seen).add(path))} />
        </span>
      ))}
      {shown.length === 0 && <HiQueueList className="w-1/4 h-1/4 place-self-center text-slate-400" />}
    </span>
  );
};

export default PlaylistCover;
