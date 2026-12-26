// Saved playlists: a list kept in DATA_DIR/playlists.json, saved with a revision like the notepad.
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createPlaylist,
  parsePlaylists,
  PLAYLIST_ITEMS_MAX,
  PLAYLISTS_MAX_CHARS,
  type Change,
  type Playlist,
  type Playlists,
} from '../lib/playlists.ts';
import { readJson, saveJson } from './json.ts';
import type { ServerConfig } from './config.ts';
import { send } from './http.ts';

export const createPlaylists = (cfg: ServerConfig) => {
  const playlistsFile = cfg.dataDir ? join(cfg.dataDir, 'playlists.json') : '';
  /** Throws if the file exists but cannot be read, so that it is never overwritten with an empty list. */
  const readPlaylists = (): Playlists => {
    if (!existsSync(playlistsFile)) return { playlists: [], rev: 0 };
    const raw = JSON.parse(readFileSync(playlistsFile, 'utf8')) as Partial<Playlists> | null;
    const playlists = parsePlaylists(raw?.playlists);
    if (!playlists || typeof raw?.rev !== 'number') throw new Error('playlists.json is not valid');
    return { playlists, rev: raw.rev };
  };

  let saved: (playlists: Playlist[]) => void = () => undefined;
  const listeners = new Set<() => void>();

  const writePlaylists = (playlists: Playlist[], rev: number): Playlists => {
    const next: Playlists = { playlists, rev };
    saveJson(playlistsFile, next);
    saved(playlists);
    for (const tell of listeners) {
      try {
        tell();
      } catch (e) {
        console.error('Playlists:', (e as Error).message);
      }
    }
    return next;
  };

  const handlePlaylists = async (req: IncomingMessage, res: ServerResponse) => {
    if (!playlistsFile) return send(res, 404, { error: 'No data folder to keep playlists in' });
    if (req.method === 'GET') return send(res, 200, readPlaylists());
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let body: Partial<Playlists> | null;
    try {
      // Room for the longest list with every character escaped.
      body = (await readJson(req, PLAYLISTS_MAX_CHARS * 6 + 1024)) as Partial<Playlists> | null;
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    const playlists = parsePlaylists(body?.playlists);
    if (!playlists) return send(res, 400, { error: 'Invalid playlists' });
    // No await between reading and writing: two saves cannot interleave.
    const current = readPlaylists();
    if (body?.rev !== current.rev) return send(res, 409, { error: 'The playlists were changed somewhere else' });
    return send(res, 200, writePlaylists(playlists, current.rev + 1));
  };

  /**
   * A change made by the server itself, checked as a save from the page is. Why it cannot be made, or nothing; a list
   * that does not fit leaves the file as it is. No await, so no other save can come in between.
   */
  const change = (next: Change): string | undefined => {
    if (!playlistsFile) return 'No data folder to keep playlists in';
    const current = readPlaylists();
    const wanted = next(current.playlists);
    if (typeof wanted === 'string') return wanted;
    if (wanted === current.playlists) return undefined;
    const playlists = parsePlaylists(wanted);
    if (!playlists) {
      if (wanted.some((p) => p.items.length > PLAYLIST_ITEMS_MAX)) return `At most ${PLAYLIST_ITEMS_MAX} files in a playlist`;
      return JSON.stringify(wanted).length > PLAYLISTS_MAX_CHARS
        ? 'The playlists would be too large to save'
        : 'Those files cannot be put in a playlist';
    }
    writePlaylists(playlists, current.rev + 1);
    return undefined;
  };

  /** What a plugin may do with playlists. All of it throws if the file cannot be read or written. */
  const forPlugins = {
    /** Throws also without a data folder, so that no playlist is ever mistaken for deleted. */
    read: (): Playlist[] => {
      if (!playlistsFile) throw new Error('No data folder to keep playlists in');
      return readPlaylists().playlists;
    },
    create: (name: string, items: readonly string[]): { id: string } | { error: string } => {
      const id = randomUUID();
      const error = change(createPlaylist(id, name, [...new Set(items)]));
      return error === undefined ? { id } : { error };
    },
    /** The files of one playlist, each listed once. Nothing is written if they are the ones it has. */
    replace: (id: string, items: readonly string[]): string | undefined =>
      change((all) => {
        const target = all.find((p) => p.id === id);
        if (!target) return 'That playlist no longer exists';
        const wanted = [...new Set(items)];
        if (wanted.length === target.items.length && wanted.every((item, i) => item === target.items[i])) return all;
        return all.map((p) => (p === target ? { ...p, items: wanted } : p));
      }),
    /** Called after every save, also the plugin's own. Answers with a way to stop. */
    onChanged: (tell: () => void): (() => void) => {
      listeners.add(tell);
      return () => void listeners.delete(tell);
    },
  };

  /** Called with the new lists after every save, whoever made it. */
  const onSaved = (tell: typeof saved) => {
    saved = tell;
  };

  return { file: playlistsFile, read: readPlaylists, write: writePlaylists, handle: handlePlaylists, onSaved, forPlugins };
};

export type PlaylistStore = ReturnType<typeof createPlaylists>;
