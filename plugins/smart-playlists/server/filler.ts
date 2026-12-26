// Keeps smart playlists filled: reads the tags of new and changed files, then writes what matches into the playlists.
import { join } from 'node:path';
import type { PluginHost } from '../../../server/plugin.ts';
import type { Playlist } from '../../../lib/playlists.ts';
import { select, type Context, type Definition, type Track } from '../lib/rules.ts';
import { createDefinitions } from './definitions.ts';
import { createTagIndex, type Records } from './tag-index.ts';

export interface Timing {
  /** Changes come several in a row: wait this long after the last. */
  settleMs: number;
  /** Dates move on, and files are copied in by hand. */
  everyMs: number;
  /** In a long read, how often what is known so far is saved and used. */
  stepMs: number;
}

export interface Filled {
  /** How many files match, also those over the limit. */
  matched?: number;
  /** Left as it is until the tags of the files in it are known. */
  waiting?: true;
  /** Why it could not be filled. */
  error?: string;
}

export const createFiller = ({ folders, library, playlists, readTags, listening }: PluginHost, { settleMs, everyMs, stepMs }: Timing) => {
  const definitions = createDefinitions(join(folders.dataDir, 'smart-playlists.json'));
  const index = createTagIndex(join(folders.dataDir, 'smart-index.json'), readTags);
  const filled = new Map<string, Filled>();
  /** Files that could not be read for a reason that may pass: tried again within the hour. */
  const later = new Set<string>();
  let broken = false;
  let closed = false;

  /** The files with their tags, and how often each was on air and liked. */
  const tracksOf = (records: Records): Track[] => {
    const counts = listening.counts();
    return index.tracks(records).map((track) => ({ ...track, counts: counts.get(track.path) }));
  };

  const contextOf = (lists: readonly Playlist[]): Context => ({
    now: Date.now(),
    playlists: new Map(lists.filter((p) => !definitions.all()?.has(p.id)).map((p) => [p.id, new Set(p.items)])),
  });

  const fillOne = (definition: Definition, list: Playlist, records: Records, tracks: Track[], context: Context): Filled => {
    const { paths, matched } = select(definition, tracks, context);
    // Without this, a lost index would empty the playlist, also of a show on air. Its files are read before all others;
    // from then on the best of what is known includes them.
    if (list.items.some((path) => index.unknown(path, records))) return { matched, waiting: true };
    try {
      const error = playlists.replace(list.id, paths);
      return error === undefined ? { matched } : { matched, error };
    } catch (e) {
      console.error('Smart playlists:', (e as Error).message);
      return { matched, error: 'The playlist could not be saved' };
    }
  };

  /** Fill every smart playlist, or one, from what is known now. No await: no other save can come in between. */
  const fill = (only?: string) => {
    const all = definitions.all();
    if (!all?.size || closed) return;
    let lists: Playlist[];
    try {
      lists = playlists.read();
    } catch (e) {
      console.error('Smart playlists: the playlists cannot be read:', (e as Error).message);
      return; // that says nothing about which were deleted
    }
    // None at all may also mean that playlists.json is gone: the rules are kept until it is there again.
    const gone = lists.length ? [...all.keys()].filter((id) => !lists.some((p) => p.id === id)) : [];
    if (gone.length) {
      try {
        definitions.remove(gone);
        for (const id of gone) filled.delete(id);
      } catch (e) {
        console.error('Smart playlists:', (e as Error).message);
      }
    }
    const records = library.records();
    // Not looked through yet, or a drive that is not connected: not an empty library.
    if (!records || !index.progress(records).total) return;
    const tracks = tracksOf(records);
    const context = contextOf(lists);
    for (const list of lists) {
      const definition = all.get(list.id);
      if (definition && (only === undefined || only === list.id)) filled.set(list.id, fillOne(definition, list, records, tracks, context));
    }
  };

  /** Files in smart playlists come first: those playlists wait for them. */
  const urgent = (): Set<string> => {
    try {
      return new Set(playlists.read().flatMap((p) => (definitions.all()?.has(p.id) ? p.items : [])));
    } catch {
      return new Set();
    }
  };

  let running = false;
  let again = false;

  const readAll = async () => {
    let step = Date.now();
    let records: Records | undefined;
    let queue: string[] = [];
    broken = false;
    while (!closed) {
      if (!records || again) {
        again = false;
        records = library.records();
        if (!records) return; // their first save asks again
        queue = index.todo(records, urgent()).filter((path) => !later.has(path));
        queue.reverse(); // taken from the end
      }
      const path = queue.pop();
      const record = path === undefined ? undefined : records.get(path);
      if (path === undefined || !record) return;
      const outcome = await index.read(path, record);
      if (outcome === 'later') later.add(path);
      if (outcome === 'broken') {
        broken = true;
        return;
      }
      if (Date.now() - step >= stepMs && !closed) {
        index.save();
        fill();
        step = Date.now();
      }
    }
  };

  /** Read what is new, then fill. A change meanwhile is taken in by the run under way. */
  const run = async () => {
    again = true;
    if (running || closed) return;
    running = true;
    try {
      while (again && !closed) {
        await readAll();
        if (closed) break;
        index.save(library.records());
        fill();
        if (broken) break;
      }
    } catch (e) {
      console.error('Smart playlists:', (e as Error).message);
    } finally {
      running = false;
    }
  };

  let settle: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    if (closed) return;
    clearTimeout(settle);
    settle = setTimeout(() => void run(), settleMs);
    settle.unref();
  };
  const hourly = setInterval(() => {
    later.clear();
    void library.sync().then(run);
  }, everyMs);
  hourly.unref();
  const stops = [library.onChanged(soon), playlists.onChanged(soon), listening.onChanged(soon)];
  soon(); // the records of a library that has not changed say nothing at the start

  return {
    definitions,
    fill,
    /** What a definition would take now. */
    preview: (definition: Definition) => {
      const records = library.records();
      const tracks = records ? tracksOf(records) : [];
      const { paths, matched } = select(definition, tracks, contextOf(playlists.read()));
      const byPath = new Map(tracks.map((t) => [t.path, t]));
      return { matched, paths, about: (path: string) => byPath.get(path)?.tags };
    },
    status: (id: string): Filled => filled.get(id) ?? {},
    note: (id: string, state: Filled) => void filled.set(id, state),
    forget: (id: string) => void filled.delete(id),
    progress: () => {
      const records = library.records();
      return { ...(records ? index.progress(records) : { read: 0, total: null, unreadable: 0 }), reading: running, broken };
    },
    reread: () => {
      index.expire();
      later.clear();
      void run();
    },
    close: () => {
      closed = true;
      clearTimeout(settle);
      clearInterval(hourly);
      for (const stop of stops) stop();
      index.save();
    },
  };
};

export type Filler = ReturnType<typeof createFiller>;
