import { useEffect, useRef, useState } from 'react';
import * as Q from '../lib/queue';
import { isVideo } from '../lib/media';
import { loadQueue, saveQueue } from '../lib/queueStore';
import { artworkUrl, fileUrl, mediaUrl } from '../lib/runner';

export const trackFromFile = (path: string): Q.Track => ({
  id: path,
  title: path
    .split('/')
    .pop()!
    .replace(/\.[^.]+$/, ''),
  src: mediaUrl(path),
  video: isVideo(path),
  downloadUrl: fileUrl(path),
  artworkUrl: artworkUrl(path),
  file: path,
});

/** Queue state for the whole app, so playback carries on while you switch tabs. */
export const usePlayer = () => {
  const [start] = useState(() => loadQueue(trackFromFile));
  const [queue, setQueue] = useState<Q.Queue>(start?.queue ?? Q.EMPTY_QUEUE);
  const [repeat, setRepeat] = useState<Q.Repeat>(start?.repeat ?? 'off');
  /** Brought back by a reload and not played yet: it waits, paused, to be asked. */
  const [held, setHeld] = useState(Boolean(start));
  const changed = useRef(false);
  useEffect(() => {
    // Not on opening the page: a second tab with nothing to say must not replace what the first one saved.
    changed.current ||= queue !== (start?.queue ?? Q.EMPTY_QUEUE) || repeat !== (start?.repeat ?? 'off');
    if (changed.current) saveQueue(queue, repeat);
  }, [queue, repeat, start]);
  /** Choosing something to play ends the wait. */
  const choose = (change: (q: Q.Queue) => Q.Queue) => {
    setHeld(false);
    setQueue(change);
  };
  return {
    queue,
    repeat,
    current: queue.tracks[queue.index] as Q.Track | undefined,
    held,
    release: () => setHeld(false),
    play: (tracks: Q.Track[], index: number) => choose((q) => Q.startQueue(q, tracks, index)),
    /** Turns shuffle on and starts anywhere in the list. */
    playShuffled: (tracks: Q.Track[]) => choose((q) => Q.startShuffled(q, tracks)),
    enqueue: (track: Q.Track) => setQueue((q) => Q.enqueue(q, track)),
    remove: (index: number) => setQueue((q) => Q.removeAt(q, index)),
    move: (from: number, to: number) => setQueue((q) => Q.moveTrack(q, from, to)),
    jump: (index: number) => choose((q) => ({ ...q, index })),
    toggleShuffle: () => setQueue((q) => Q.toggleShuffle(q)),
    cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    close: () => choose(() => Q.EMPTY_QUEUE),
  };
};

export type Player = ReturnType<typeof usePlayer>;
