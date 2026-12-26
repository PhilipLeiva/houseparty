// The tags and length of every file in the library, so that rules can be tried on all of them at once. Kept in
// DATA_DIR/smart-index.json, which may be deleted: it is made again.
import { existsSync, readFileSync } from 'node:fs';
import { saveJson, type PluginHost } from '../../../server/plugin.ts';
import type { FileRecord } from '../../../lib/library.ts';
import type { Tags } from '../../../lib/tags.ts';
import type { Track } from '../lib/rules.ts';

const VERSION = 1;
/** What rules and orders look at. Lyrics would make the file many times larger. */
const KEPT = [
  ...['title', 'artist', 'album', 'album_artist', 'genre', 'composer', 'label', 'grouping', 'comment'],
  ...['date', 'bpm', 'disc', 'track'],
] as (keyof Tags)[];
const TEXT_MAX = 1000;

export type Records = ReadonlyMap<string, Readonly<FileRecord>>;

interface Entry {
  /** Of the file when it was read, as in its record. -1: to be read again. */
  size: number;
  modified: number;
  /** Missing: the file could not be read. Those of an older version stay until the new one is read. */
  tags?: Tags;
  duration?: number;
}

/** `done`: read, or noted as unreadable. `later`: not now, the file may be fine. `broken`: no file can be read. */
export type Outcome = 'done' | 'later' | 'broken';

const here = (record: Readonly<FileRecord> | undefined): record is FileRecord =>
  record !== undefined && !record.deletedAt && !record.missingSince;

const load = (file: string): Map<string, Entry> => {
  try {
    if (!existsSync(file)) return new Map();
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown; files?: unknown } | null;
    if (raw?.version === VERSION && typeof raw.files === 'object' && raw.files) return new Map(Object.entries(raw.files));
  } catch (e) {
    console.error('Smart playlists: the tags are read again:', (e as Error).message);
  }
  return new Map();
};

export const createTagIndex = (file: string, readTags: PluginHost['readTags']) => {
  const entries = load(file);
  let changed = false;

  const current = (path: string, { size, modified }: Readonly<FileRecord>) => {
    const entry = entries.get(path);
    return entry?.size === size && entry.modified === modified;
  };

  return {
    /** The files rules can be tried on: there now, and read at least once. */
    tracks: (records: Records): Track[] => {
      const out: Track[] = [];
      for (const [path, record] of records) {
        const entry = entries.get(path);
        if (here(record) && entry?.tags) out.push({ path, record, tags: entry.tags, duration: entry.duration });
      }
      return out;
    },
    /** There, but never read: nothing can be said about it yet. */
    unknown: (path: string, records: Records) => here(records.get(path)) && !entries.has(path),
    /** What is to be read, `first` before the rest. */
    todo: (records: Records, first: ReadonlySet<string>): string[] => {
      const paths = [...records].filter(([path, r]) => here(r) && !current(path, r)).map(([path]) => path);
      return [...paths.filter((p) => first.has(p)), ...paths.filter((p) => !first.has(p))];
    },
    progress: (records: Records) => {
      const out = { read: 0, total: 0, unreadable: 0 };
      for (const [path, record] of records) {
        if (!here(record)) continue;
        out.total++;
        if (!current(path, record)) continue;
        out.read++;
        if (!entries.get(path)?.tags) out.unreadable++;
      }
      return out;
    },
    read: async (path: string, { size, modified }: Readonly<FileRecord>): Promise<Outcome> => {
      try {
        const found = await readTags(path);
        if (!found) return 'later'; // gone since; the records will say so
        const tags: Tags = {};
        for (const key of KEPT) if (found.tags[key]) tags[key] = found.tags[key].slice(0, TEXT_MAX);
        entries.set(path, { size, modified, tags, duration: found.duration });
      } catch (e) {
        const { code, syscall, killed } = e as { code?: unknown; syscall?: string; killed?: boolean };
        if (syscall?.startsWith('spawn')) return 'broken';
        // Only ffprobe's own verdict counts against a file: not a time limit, nor a file that is in use.
        if (killed || typeof code !== 'number') return 'later';
        const { tags, duration } = entries.get(path) ?? {};
        entries.set(path, { size, modified, tags, duration });
      }
      changed = true;
      return 'done';
    },
    /** Read everything again. What is known stays in use until then. */
    expire: () => {
      for (const [path, entry] of entries) entries.set(path, { ...entry, size: -1 });
      changed = true;
    },
    /** Forgets files that are gone for good, and saves if anything changed. */
    save: (records?: Records) => {
      if (records)
        for (const path of entries.keys()) {
          const record = records.get(path);
          if (!record || record.deletedAt) changed = entries.delete(path);
        }
      if (!changed) return;
      try {
        saveJson(file, { version: VERSION, files: Object.fromEntries(entries) });
        changed = false;
      } catch (e) {
        console.error('Smart playlists: the tags could not be saved:', (e as Error).message);
      }
    },
  };
};
