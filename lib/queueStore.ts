// The play queue, kept in this browser so that a reload brings it back. Only files of the library are kept: a file opened
// from this computer is gone with the page. Storage may be disabled, so every access is guarded.
import type { Queue, Repeat, Track } from './queue';

export const QUEUE_KEY = 'houseparty-queue';
/** Written every few seconds, so apart from the list, which can be long. */
export const PLACE_KEY = 'houseparty-queue-at';
/** A file that is being converted so it plays here, to be asked for again if that is cut off. */
export const CONVERTING_KEY = 'houseparty-converting';

export interface StoredQueue {
  files: string[];
  index: number;
  /** The order before shuffling, as positions in `files`. */
  unshuffled: number[] | null;
  repeat: Repeat;
}

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};

const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or disabled: nothing to bring back next time.
  }
};

export const saveQueue = (q: Queue, repeat: Repeat) => {
  const tracks = q.tracks.filter((t) => t.file);
  if (!tracks.length) {
    write(QUEUE_KEY, null);
    write(PLACE_KEY, null);
    return;
  }
  // The track that was playing, or the next one that can be kept.
  const index = q.tracks.slice(0, q.index).filter((t) => t.file).length;
  const stored: StoredQueue = {
    files: tracks.map((t) => t.file!),
    index: Math.min(index, tracks.length - 1),
    unshuffled: q.unshuffled && q.unshuffled.map((t) => tracks.indexOf(t)).filter((i) => i >= 0),
    repeat,
  };
  write(QUEUE_KEY, stored);
};

export const loadQueue = (track: (file: string) => Track): { queue: Queue; repeat: Repeat } | null => {
  const raw = read(QUEUE_KEY) as Partial<StoredQueue> | null;
  if (!raw || !Array.isArray(raw.files) || !raw.files.length || !raw.files.every((f) => typeof f === 'string')) return null;
  const tracks = raw.files.map(track);
  const index = Number.isInteger(raw.index) && tracks[raw.index!] ? raw.index! : 0;
  const unshuffled = Array.isArray(raw.unshuffled) ? raw.unshuffled.map((i) => tracks[i]).filter(Boolean) : null;
  const repeat = raw.repeat === 'all' || raw.repeat === 'one' ? raw.repeat : 'off';
  return { queue: { tracks, index, unshuffled }, repeat };
};

export const savePlace = (file: string, seconds: number) => write(PLACE_KEY, [file, Math.floor(seconds * 10) / 10]);

/** Seconds into `file` where it was left, or 0. */
export const loadPlace = (file: string): number => {
  const raw = read(PLACE_KEY);
  return Array.isArray(raw) && raw[0] === file && typeof raw[1] === 'number' ? raw[1] : 0;
};

export const saveConverting = (file: string | null) => write(CONVERTING_KEY, file);
export const loadConverting = (): string | null => {
  const raw = read(CONVERTING_KEY);
  return typeof raw === 'string' ? raw : null;
};
