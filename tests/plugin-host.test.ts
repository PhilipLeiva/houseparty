// What the app gives a plugin (`PluginHost` in server/plugin.ts): the library records, tags and playlists.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYLIST_ITEMS_MAX, PLAYLISTS_MAX_CHARS } from '../lib/playlists';
import { configFromEnv, createApp, type App } from '../server/app';
import type { PluginHost } from '../server/plugin';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
let dir = '';
let app: App | undefined;
let api = '';
let host: PluginHost;
const music = () => join(dir, 'music');
const saved = () => join(dir, 'data', 'playlists.json');

const start = async (env: NodeJS.ProcessEnv = { DATA_DIR: join(dir, 'data') }) => {
  await app?.close();
  app = createApp(configFromEnv({ DOWNLOAD_DIR: music(), ...env }), [
    {
      id: 'probe',
      name: 'Probe',
      create: (given) => {
        host = given;
        return { handle: () => false };
      },
    },
  ]);
  await new Promise<void>((ok) => app!.server.listen(0, '127.0.0.1', ok));
  api = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api`;
};
const known = () =>
  vi.waitFor(() => {
    const records = host.library.records();
    expect(records).toBeDefined();
    return records!;
  });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hc-host-'));
  mkdirSync(music());
  mkdirSync(join(dir, 'data'));
});
afterEach(async () => {
  await app?.close();
  app = undefined;
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe('the library records', () => {
  it('are there once the folder has been looked through, as a copy', async () => {
    writeFileSync(join(music(), 'a.mp3'), 'a');
    await start();
    const records = await known();
    expect([...records.keys()]).toEqual(['a.mp3']);
    expect(records).not.toBe(host.library.records());
  });

  it('are unknown, not empty, when they cannot be read or are not kept', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    writeFileSync(join(dir, 'data', 'library.json'), '{');
    await start();
    await host.library.sync();
    expect(host.library.records()).toBeUndefined();
    await start({});
    await host.library.sync();
    expect(host.library.records()).toBeUndefined();
  });

  it('tell of changes until asked to stop, whatever a listener does', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const name of ['a.mp3', 'b.mp3']) writeFileSync(join(music(), name), name);
    await start();
    // The whole first look, tags too: while a file is being read, Windows will not move it, and reading saves again.
    await host.library.sync();
    const broken = vi.fn(() => {
      throw new Error('broken');
    });
    const tell = vi.fn();
    host.library.onChanged(broken);
    const stop = host.library.onChanged(tell);
    await fetch(`${api}/file?path=a.mp3`, { method: 'DELETE' });
    expect(tell).toHaveBeenCalled();
    expect(host.library.records()!.has('a.mp3')).toBe(false);
    stop();
    tell.mockClear();
    await fetch(`${api}/file?path=b.mp3`, { method: 'DELETE' });
    expect(tell).not.toHaveBeenCalled();
    expect(broken).toHaveBeenCalledTimes(2);
  });
});

describe('reading tags', () => {
  it.skipIf(!hasFfmpeg)('gives the tags and length, and says which files it cannot read', async () => {
    const made = spawnSync('ffmpeg', [
      ...['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=2'],
      ...['-metadata', 'title=Tïtle', '-metadata', 'genre=Jazz; Soul', join(music(), 'song.mp3')],
    ]);
    expect(made.status).toBe(0);
    writeFileSync(join(music(), 'junk.mp3'), 'not music');
    writeFileSync(join(dir, 'outside.mp3'), 'x');
    await start();
    const read = await host.readTags('song.mp3');
    expect(read?.tags).toMatchObject({ title: 'Tïtle', genre: 'Jazz; Soul' });
    expect(read?.duration).toBeCloseTo(2, 0);
    for (const path of ['gone.mp3', '../outside.mp3', 'notes.txt', '']) expect(await host.readTags(path)).toBeUndefined();
    await expect(host.readTags('junk.mp3')).rejects.toThrow();
  });
});

describe('playlists', () => {
  const stored = () => JSON.parse(readFileSync(saved(), 'utf8')) as { rev: number; playlists: { name: string; items: string[] }[] };
  const create = (name: string, items: string[] = []) => (host.playlists.create(name, items) as { id: string }).id;

  it('are created and filled as the page sees them, each file once', async () => {
    await start();
    expect(host.playlists.read()).toEqual([]);
    const id = create('  Late   jazz ', ['a.mp3', 'a.mp3']);
    expect(host.playlists.replace(id, ['b.mp3', 'c.mp3', 'b.mp3'])).toBeUndefined();
    const page = await (await fetch(`${api}/playlists`)).json();
    expect(page).toEqual({ rev: 2, playlists: [{ id, name: 'Late jazz', items: ['b.mp3', 'c.mp3'] }] });
    expect(host.playlists.read()).toEqual(page.playlists);
  });

  it('are not written when nothing changes', async () => {
    await start();
    const id = create('One', ['a.mp3']);
    expect(host.playlists.replace(id, ['a.mp3'])).toBeUndefined();
    expect(stored().rev).toBe(1);
  });

  it('are left as they are when the change does not fit', async () => {
    await start();
    const id = create('One', ['a.mp3']);
    const before = readFileSync(saved(), 'utf8');
    const many = (count: number, length = 0) => Array.from({ length: count }, (_, i) => `${i}${'x'.repeat(length)}.mp3`);
    expect(host.playlists.create('one', [])).toEqual({ error: 'A playlist with that name already exists' });
    expect(host.playlists.replace('gone', [])).toBe('That playlist no longer exists');
    expect(host.playlists.replace(id, many(PLAYLIST_ITEMS_MAX + 1))).toBe(`At most ${PLAYLIST_ITEMS_MAX} files in a playlist`);
    expect(host.playlists.replace(id, many(PLAYLIST_ITEMS_MAX, PLAYLISTS_MAX_CHARS / PLAYLIST_ITEMS_MAX))).toMatch(/too large/);
    expect(host.playlists.replace(id, ['../a.mp3'])).toMatch(/cannot be put/);
    expect(readFileSync(saved(), 'utf8')).toBe(before);
  });

  it('that cannot be read are neither empty nor overwritten', async () => {
    writeFileSync(saved(), '{');
    await start();
    expect(() => host.playlists.read()).toThrow();
    expect(() => host.playlists.create('One', [])).toThrow();
    expect(() => host.playlists.replace('a', [])).toThrow();
    expect(readFileSync(saved(), 'utf8')).toBe('{');
  });

  it('cannot be read or made without a data folder', async () => {
    await start({});
    expect(() => host.playlists.read()).toThrow();
    expect(host.playlists.create('One', [])).toEqual({ error: 'No data folder to keep playlists in' });
    expect(existsSync(saved())).toBe(false);
  });
});
