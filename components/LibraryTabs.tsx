import React from 'react';
import { HiMusicalNote, HiQueueList } from 'react-icons/hi2';
import Segmented from './Segmented';

/** What the Library shows: the tracks, or the playlists with one of them open or none. Held by `App`, so a visit elsewhere keeps it. */
export interface LibraryPlace {
  part: 'tracks' | 'playlists';
  playlist?: string;
}

const PARTS = [
  { value: 'tracks', label: 'Tracks', icon: <HiMusicalNote aria-hidden="true" className="w-4 h-4" /> },
  { value: 'playlists', label: 'Playlists', icon: <HiQueueList aria-hidden="true" className="w-4 h-4" /> },
] as const;

const LibraryTabs: React.FC<{ place: LibraryPlace; onPlace: (place: LibraryPlace) => void }> = ({ place, onPlace }) => (
  <div className="mb-4">
    <Segmented label="Show" options={PARTS} value={place.part} onChange={(part) => onPlace({ part })} />
  </div>
);

export default LibraryTabs;
