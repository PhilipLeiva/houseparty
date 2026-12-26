// The server part of the smart playlists plugin, in the real app. Tags come from a table here, except where ffmpeg is used.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Playlist } from '../lib/playlists';
import type { Tags } from '../lib/tags';
import type { Definition } from '../plugins/smart-playlists/lib/rules';
import type { ShowRecord } from '../server/shows';
import { smartPlaylistsPlugin } from '../plugins/smart-playlists/server';
import { configFromEnv, createApp, type App } from '../server/app';
import type { Plugin, PluginHost } from '../server/plugin';
import { fakeIcecast, listen, port, until } from './fixtures/fake-icecast';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
let dir = '';
let app: App | undefined;
let api = '';
let host: PluginHost;
let ice: ReturnType<typeof fakeIcecast> | undefined;
/** What each file says; a file that is not named has no tags. */
let tags: Record<string, Tags> = {};
let reads: string[] = [];
/** Takes the place of reading a file. */
let trouble: ((path: string) => Promise<void> | void) | undefined;

const music = () => join(dir, 'music');
const data = (name: string) => join(dir, 'data', name);
const put = (...names: string[]) => names.forEach((name) => writeFileSync(join(music(), name), name));

const start = async ({ env = {}, real = false, everyMs = 3600_000, stepMs = 15_000, more = {} } = {}) => {
  await app?.close();
  const plugin = smartPlaylistsPlugin({ settleMs: 20, everyMs, stepMs });
  const watched: Plugin = {
    ...plugin,
    create: (given) => {
      host = real
        ? given
        : {
            ...given,
            readTags: async (path) => {
              reads.push(path);
              await trouble?.(path);
              return { tags: tags[path] ?? {}, duration: 100 };
            },
          };
      return plugin.create(host);
    },
  };
  app = createApp({ ...configFromEnv({ DOWNLOAD_DIR: music(), DATA_DIR: join(dir, 'data'), ...env }), ...more }, [watched]);
  await new Promise<void>((ok) => app!.server.listen(0, '127.0.0.1', ok));
  api = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api`;
};

const post = async (body: unknown, address = 'smart-playlists') => {
  const res = await fetch(`${api}/${address}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const state = async () => (await fetch(`${api}/smart-playlists`)).json();
const lists = (): Playlist[] => JSON.parse(readFileSync(data('playlists.json'), 'utf8')).playlists;
const items = (id: string) => lists().find((p) => p.id === id)?.items;
const rulesFile = () => JSON.parse(readFileSync(data('smart-playlists.json'), 'utf8')).playlists as Record<string, Definition>;
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const allRead = (total: number) => vi.waitFor(async () => expect(await state()).toMatchObject({ read: total, total, reading: false }));

const jazz: Definition = {
  rules: [{ field: 'genre', op: 'is', value: 'Jazz' }],
  ...{ match: 'all', kind: 'audio', order: 'title', desc: false, limit: 100, seed: 1 },
};
const everything: Definition = { ...jazz, rules: [] };
const save = async (name: string, definition: Definition): Promise<string> => {
  const made = await post({ op: 'save', name, definition });
  expect(made).toMatchObject({ status: 200, body: { id: expect.any(String) } });
  return made.body.id;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hc-smart-'));
  mkdirSync(music());
  mkdirSync(join(dir, 'data'));
  tags = { 'a.mp3': { genre: 'Jazz' }, 'b.mp3': { genre: 'Rock' }, 'c.mp3': { genre: 'Jazz; Soul' } };
  reads = [];
  trouble = undefined;
});
afterEach(async () => {
  await app?.close();
  ice?.close();
  [app, ice] = [undefined, undefined];
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe('a smart playlist', () => {
  it('is an ordinary playlist with what matches, and its rules are kept apart', async () => {
    put('a.mp3', 'b.mp3', 'c.mp3', 'notes.txt');
    await start();
    await allRead(3);
    const seen = await post({ op: 'preview', definition: { ...jazz, limit: 1 } });
    expect(seen.body).toMatchObject({ matched: 2, files: [{ path: 'a.mp3' }], read: 3, total: 3 });
    expect(existsSync(data('playlists.json'))).toBe(false);

    const id = await save('Late jazz', jazz);
    expect(lists()).toEqual([{ id, name: 'Late jazz', items: ['a.mp3', 'c.mp3'] }]);
    expect(rulesFile()).toEqual({ [id]: jazz });
    expect((await state()).playlists).toEqual({ [id]: { definition: jazz, matched: 2 } });

    const changed = await post({ op: 'save', id, definition: { ...jazz, desc: true, limit: 1 } });
    expect(changed.body).toEqual({ id, matched: 2 });
    expect(items(id)).toEqual(['c.mp3']);
  });

  it('is filled again when files come, change and go', async () => {
    put('a.mp3', 'b.mp3');
    await start();
    await allRead(2);
    const id = await save('Jazz', jazz);
    put('c.mp3');
    await host.library.sync();
    await vi.waitFor(() => expect(items(id)).toEqual(['a.mp3', 'c.mp3']));

    tags['b.mp3'] = { genre: 'Jazz' };
    writeFileSync(join(music(), 'b.mp3'), 'saved with other tags');
    await host.library.sync();
    await vi.waitFor(() => expect(items(id)).toEqual(['a.mp3', 'b.mp3', 'c.mp3']));
    expect(reads.filter((path) => path === 'a.mp3')).toHaveLength(1);

    unlinkSync(join(music(), 'a.mp3'));
    await host.library.sync();
    await vi.waitFor(() => expect(items(id)).toEqual(['b.mp3', 'c.mp3']));
  });

  it('is looked after by the hour, also for files copied in by hand', async () => {
    put('a.mp3');
    await start({ everyMs: 100 });
    await allRead(1);
    const id = await save('Jazz', jazz);
    put('c.mp3');
    await vi.waitFor(() => expect(items(id)).toEqual(['a.mp3', 'c.mp3']));
  });

  it('is written only when the list differs', async () => {
    put('a.mp3');
    await start({ everyMs: 30 });
    await allRead(1);
    await save('Jazz', jazz);
    const before = readFileSync(data('playlists.json'), 'utf8');
    await wait(200);
    expect(readFileSync(data('playlists.json'), 'utf8')).toBe(before); // the same rev
  });

  it('takes notice of the ordinary playlists its rules name, but may not name a smart one', async () => {
    put('a.mp3', 'c.mp3');
    await start();
    await allRead(2);
    const plain = (host.playlists.create('Heard', ['a.mp3']) as { id: string }).id;
    const rule = (value: string): Definition => ({ ...jazz, rules: [{ field: 'playlist', op: 'notIn', value }] });
    const id = await save('Not heard', rule(plain));
    expect(items(id)).toEqual(['c.mp3']);
    host.playlists.replace(plain, ['c.mp3']);
    await vi.waitFor(() => expect(items(id)).toEqual(['a.mp3']));
    for (const value of [id, 'nope'])
      expect(await post({ op: 'save', name: 'Loop', definition: rule(value) })).toMatchObject({
        status: 400,
        body: { error: 'Choose an ordinary playlist' },
      });
  });

  it('stays shuffled the same way until asked, and becomes ordinary when released', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `${i}.mp3`);
    put(...names);
    await start();
    await allRead(12);
    const id = await save('Mix', { ...everything, order: 'shuffle' });
    const first = items(id)!;
    await post({ op: 'save', id, definition: { ...everything, order: 'shuffle' } });
    expect(items(id)).toEqual(first);
    await post({ op: 'shuffle', id });
    expect(items(id)).not.toEqual(first);
    expect([...items(id)!].sort()).toEqual([...first].sort());

    expect((await post({ op: 'release', id })).status).toBe(200);
    expect(rulesFile()).toEqual({});
    const left = items(id);
    put('new.mp3');
    await host.library.sync();
    await allRead(13);
    expect(items(id)).toEqual(left);
    expect((await post({ op: 'shuffle', id })).status).toBe(404);
  });
});

describe('what must not be lost', () => {
  it('fills nothing while the playlists cannot be read, and keeps the rules', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    put('a.mp3');
    await start();
    await allRead(1);
    const id = await save('Jazz', jazz);
    writeFileSync(data('playlists.json'), '{');
    put('c.mp3');
    await host.library.sync();
    await wait(150);
    expect(readFileSync(data('playlists.json'), 'utf8')).toBe('{');
    expect(Object.keys(rulesFile())).toEqual([id]);
    expect((await fetch(`${api}/smart-playlists`)).status).toBe(500);
  });

  it('drops the rules of a deleted playlist, but not of all when the file of playlists is gone', async () => {
    put('a.mp3');
    await start({ everyMs: 50 });
    await allRead(1);
    const [one, two] = [await save('One', jazz), await save('Two', jazz)];
    renameSync(data('playlists.json'), data('away.json'));
    await wait(200);
    expect(Object.keys(rulesFile())).toEqual([one, two]);
    expect((await state()).playlists).toEqual({});
    renameSync(data('away.json'), data('playlists.json'));
    expect(Object.keys((await state()).playlists)).toEqual([one, two]);

    const { rev, playlists } = JSON.parse(readFileSync(data('playlists.json'), 'utf8'));
    await post({ rev, playlists: playlists.filter((p: Playlist) => p.id !== one) }, 'playlists');
    await vi.waitFor(() => expect(Object.keys(rulesFile())).toEqual([two]));
  });

  it('leaves a file of rules alone that it cannot read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    put('a.mp3');
    writeFileSync(data('smart-playlists.json'), '{"version":1,"playlists":{"x":{"rules":"?"}}}');
    await start();
    await wait(100);
    expect((await fetch(`${api}/smart-playlists`)).status).toBe(500);
    expect((await post({ op: 'save', name: 'Jazz', definition: jazz })).status).toBe(500);
    expect(existsSync(data('playlists.json'))).toBe(false);
    expect(readFileSync(data('smart-playlists.json'), 'utf8')).toContain('"?"');
  });

  it('says why when a playlist does not fit, and leaves it as it was', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    put('a.mp3');
    await start();
    await allRead(1);
    const id = await save('Jazz', jazz);
    // Another playlist takes nearly all the room there is.
    const { rev, playlists } = JSON.parse(readFileSync(data('playlists.json'), 'utf8'));
    const long = Array.from({ length: 1000 }, (_, i) => `${String(i).padStart(4, '0')}${'x'.repeat(985)}.mp3`);
    const used = JSON.stringify([...playlists, { id: 'big', name: 'Big', items: long }]).length;
    long[0] = long[0].replace('.mp3', `${'y'.repeat(4)}.mp3`);
    const small = Array.from({ length: Math.floor((1_000_000 - used - 60) / 13) }, (_, i) => `${String(i).padStart(6, '0')}.mp3`);
    const big = [
      { id: 'big', name: 'Big', items: long },
      { id: 'small', name: 'Small', items: small.slice(0, 1000) },
    ];
    expect((await post({ rev, playlists: [...playlists, ...big] }, 'playlists')).status).toBe(200);
    const before = lists();
    const wide = Array.from({ length: 12 }, (_, i) => `${i}${'z'.repeat(120)}.mp3`);
    put(...wide);
    await host.library.sync();
    const answer = await post({ op: 'save', id, definition: everything });
    await vi.waitFor(async () => expect((await state()).playlists[id].error).toMatch(/too large/));
    expect(answer.status).toBe(200);
    expect(lists()).toEqual(before);
  });

  it('does not empty a playlist because the index of tags is gone, and reads its files first', async () => {
    const names = Array.from({ length: 30 }, (_, i) => `x${String(i).padStart(2, '0')}.mp3`);
    put(...names, 'y.mp3', 'z.mp3');
    tags = { 'y.mp3': { genre: 'Jazz' }, 'z.mp3': { genre: 'Jazz' } };
    await start();
    await allRead(32);
    const id = await save('Jazz', jazz);
    await app!.close();
    app = undefined;
    rmSync(data('smart-index.json'));
    reads = [];
    const sizes = new Set<number>();
    trouble = async () => {
      sizes.add(items(id)!.length);
      await wait(5);
    };
    await start({ stepMs: 0 }); // fills after every file read
    await allRead(32);
    expect([...sizes]).toEqual([2]);
    expect(reads.slice(0, 2).sort()).toEqual(['y.mp3', 'z.mp3']);
    expect(items(id)).toEqual(['y.mp3', 'z.mp3']);
  });

  it('leaves playlists alone when no file can be read at all, or the drive is not there', async () => {
    put('a.mp3', 'c.mp3');
    await start();
    await allRead(2);
    const id = await save('Jazz', jazz);
    await app!.close();
    app = undefined;
    rmSync(data('smart-index.json'));
    trouble = () => {
      throw Object.assign(new Error('spawn ffprobe ENOENT'), { code: 'ENOENT', syscall: 'spawn ffprobe' });
    };
    await start();
    await vi.waitFor(async () => expect(await state()).toMatchObject({ broken: true, read: 0, playlists: { [id]: { waiting: true } } }));
    expect(items(id)).toEqual(['a.mp3', 'c.mp3']);

    trouble = undefined;
    await post({ op: 'reread' });
    await allRead(2);
    renameSync(music(), join(dir, 'unplugged'));
    mkdirSync(music());
    await host.library.sync();
    await wait(100);
    expect(items(id)).toEqual(['a.mp3', 'c.mp3']);
    rmSync(music(), { recursive: true });
    renameSync(join(dir, 'unplugged'), music());
  });
});

describe('reading tags', () => {
  it('notes a file that cannot be read once, until it changes, and never matches it', async () => {
    put('a.mp3', 'junk.mp3');
    trouble = (path) => {
      if (path === 'junk.mp3') throw Object.assign(new Error('Invalid data'), { code: 1 });
    };
    await start({ everyMs: 40 });
    await allRead(2);
    const id = await save('Not rock', { ...jazz, rules: [{ field: 'genre', op: 'isNot', value: 'Rock' }] });
    await wait(150);
    expect(items(id)).toEqual(['a.mp3']);
    expect(await state()).toMatchObject({ unreadable: 1 });
    expect(reads.filter((path) => path === 'junk.mp3')).toHaveLength(1);
    trouble = undefined;
    writeFileSync(join(music(), 'junk.mp3'), 'mended');
    await vi.waitFor(() => expect(items(id)).toEqual(['a.mp3', 'junk.mp3']));
  });

  it('tries a file again later that took too long', async () => {
    put('a.mp3');
    trouble = () => {
      throw Object.assign(new Error('timeout'), { killed: true, code: null });
    };
    await start({ everyMs: 60 });
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(1));
    expect(await state()).toMatchObject({ read: 0, unreadable: 0 });
    trouble = undefined;
    await allRead(1);
  });

  it('is not done again after a restart, and leaves lyrics out of the file', async () => {
    put('a.mp3');
    tags['a.mp3'] = { genre: 'Jazz', lyrics: 'la la la' };
    await start();
    await allRead(1);
    await start();
    await allRead(1);
    expect(reads).toEqual(['a.mp3']);
    expect(readFileSync(data('smart-index.json'), 'utf8')).not.toContain('la la');
    await post({ op: 'reread' });
    await vi.waitFor(() => expect(reads).toHaveLength(2));
    await allRead(1);
  });

  it('stops with the app', async () => {
    put('a.mp3', 'b.mp3', 'c.mp3');
    trouble = () => wait(50);
    await start();
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    await app!.close();
    app = undefined;
    await wait(150);
    expect(reads).toHaveLength(1);
  });
});

describe('the address', () => {
  it('refuses what is not valid, and people who have not signed in', async () => {
    put('a.mp3');
    await start();
    await allRead(1);
    const id = await save('Jazz', jazz);
    for (const [body, code] of [
      [null, 400],
      [{ op: 'nope' }, 400],
      [{ op: 'save', name: '', definition: jazz }, 400],
      [{ op: 'save', name: 'jazz', definition: jazz }, 400],
      [{ op: 'save', name: 'Two', definition: { ...jazz, limit: 5000 } }, 400],
      [{ op: 'save', id: 'nope', definition: jazz }, 404],
      [{ op: 'release', id: 'nope' }, 404],
      [{ op: 'release' }, 404],
      [{ op: 'shuffle', id }, 400],
    ] as const)
      expect([body, (await post(body)).status]).toEqual([body, code]);
    expect((await fetch(`${api}/smart-playlists`, { method: 'POST', body: '{}' })).status).toBe(415);
    expect((await fetch(`${api}/smart-playlists`, { method: 'DELETE' })).status).toBe(404);
    expect(lists()).toHaveLength(1);
    await start({ env: { AUTH_TOKEN: 'secret' } });
    expect((await fetch(`${api}/smart-playlists`)).status).toBe(401);
    await start({ env: { DATA_DIR: '' } });
    expect((await fetch(`${api}/smart-playlists`)).status).toBe(404);
  });
});

describe.skipIf(!hasFfmpeg)('with real files', () => {
  const song = (name: string, genre: string) =>
    spawnSync('ffmpeg', [
      ...['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=60'],
      ...['-metadata', `genre=${genre}`, join(music(), name)],
    ]);

  it('a show on air follows, plays on when nothing matches, and a planned start then does not happen', async () => {
    for (const name of ['a.mp3', 'b.mp3', 'c.mp3']) song(name, 'Jazz');
    song('d.mp3', 'Rock');
    ice = fakeIcecast();
    await listen(ice.server);
    await start({ real: true, more: { icecastUrl: `http://127.0.0.1:${port(ice.server)}`, icecastPassword: 'pw' } });
    await vi.waitFor(allReadOnce(4), { timeout: 10_000 });
    const id = await save('Jazz', jazz);
    expect((await post({ action: 'start', playlistId: id }, 'stream')).status).toBe(200);
    const status = async () => (await fetch(`${api}/stream`)).json();
    const next = async () => (await status()).next.map((s: { item: string }) => s.item).join();
    await until(async () => (await next()) === 'b.mp3,c.mp3');

    // Retagged as the app does it: b leaves the list, d joins it.
    expect((await post({ tags: { genre: 'Rock' } }, 'tags?path=b.mp3')).status).toBe(200);
    expect((await post({ tags: { genre: 'Jazz' } }, 'tags?path=d.mp3')).status).toBe(200);
    await until(async () => (await next()) === 'c.mp3,d.mp3');
    expect(await status()).toMatchObject({ live: true, item: 'a.mp3' });

    const none: Definition = { ...jazz, rules: [{ field: 'genre', op: 'is', value: 'Polka' }] };
    expect((await post({ op: 'save', id, definition: none })).body).toEqual({ id, matched: 0 });
    expect(items(id)).toEqual([]);
    await wait(100);
    expect(await status()).toMatchObject({ live: true, item: 'a.mp3' });

    // Planned while it had files, and emptied before the time came.
    await post({ action: 'stop' }, 'stream');
    await post({ op: 'save', id, definition: jazz });
    expect((await post({ action: 'schedule', playlistId: id, at: Date.now() + 1500 }, 'stream')).status).toBe(200);
    await post({ op: 'save', id, definition: none });
    await until(async () => /did not happen/.test((await status()).error));
    expect((await status()).live).toBe(false);
  }, 40_000);

  it('plays are recorded and reach the rules when the show ends, not before', async () => {
    // A second each, so that both are heard to the end.
    for (const name of ['a.mp3', 'b.mp3'])
      spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', '-metadata', 'genre=Jazz', join(music(), name)]);
    ice = fakeIcecast();
    await listen(ice.server);
    const more = { icecastUrl: `http://127.0.0.1:${port(ice.server)}`, icecastPassword: 'pw' };
    await start({ real: true, more });
    await vi.waitFor(allReadOnce(2), { timeout: 10_000 });
    const unplayed: Definition = { ...jazz, rules: [{ field: 'plays', op: 'is', value: 0 }] };
    const fresh = await save('Unplayed', unplayed);
    const jazzId = await save('Jazz', jazz);
    await post({ action: 'start', playlistId: jazzId }, 'stream');
    // Both are over quickly, and the list goes round.
    const shows = () => (existsSync(data('shows')) ? readdirSync(data('shows')) : []);
    await new Promise((ok) => setTimeout(ok, 4000));
    expect(items(fresh)).toEqual(['a.mp3', 'b.mp3']);
    await post({ action: 'stop' }, 'stream');
    expect(shows()).toHaveLength(1);
    const record = JSON.parse(readFileSync(data(`shows/${shows()[0]!}`), 'utf8')) as ShowRecord;
    expect(record).toMatchObject({ name: 'Jazz', playlistId: jazzId, end: 'stopped' });
    expect(record.tracks.slice(0, 2)).toMatchObject([
      { item: 'a.mp3', end: 'finished' },
      { item: 'b.mp3', end: expect.any(String) },
    ]);
    await until(async () => items(fresh)!.length === 0);

    // Counted again from the files by a new start.
    await start({ real: true, more });
    await until(async () => (await post({ op: 'preview', definition: unplayed })).body.matched === 0);
  }, 40_000);

  it('a file with nothing readable in it is noted, not tried for ever', async () => {
    song('a.mp3', 'Jazz');
    writeFileSync(join(music(), 'junk.mp3'), 'not music');
    utimesSync(join(music(), 'junk.mp3'), 1, 1);
    await start({ real: true });
    await vi.waitFor(allReadOnce(2), { timeout: 10_000 });
    expect(await state()).toMatchObject({ unreadable: 1, broken: false });
  }, 20_000);
});

function allReadOnce(total: number) {
  return async () => expect(await state()).toMatchObject({ read: total, total, reading: false });
}
