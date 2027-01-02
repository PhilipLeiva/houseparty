// The audience of a real show, over the addresses a listener page uses: the file must hold the numbers and nothing that
// says who it was.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ShowRecord } from '../server/shows';
import { configFromEnv, createApp, type App } from './fixtures/app';
import { fakeIcecast, listen, port, until } from './fixtures/fake-icecast';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const key = (n: number) => `${n}`.repeat(32);
const visit = (n: number) => `${n}`.repeat(16);

let app: App | undefined;
let ice: ReturnType<typeof fakeIcecast> | undefined;
let dir = '';
const leaving: (() => void)[] = [];

afterEach(async () => {
  for (const leave of leaving.splice(0)) leave();
  await app?.close();
  ice?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe.skipIf(!hasFfmpeg)('the audience of a real show', () => {
  it('is written down without keys, visit numbers, nicknames, messages or addresses', async () => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-audience-live-'));
    mkdirSync(join(dir, 'music'));
    spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=90', join(dir, 'music', 'one.mp3')]);
    ice = fakeIcecast();
    await listen(ice.server);
    const env = { DOWNLOAD_DIR: join(dir, 'music'), DATA_DIR: join(dir, 'data') };
    app = createApp({ ...configFromEnv(env), icecastUrl: `http://127.0.0.1:${port(ice.server)}`, icecastPassword: 'pw' });
    await Promise.all([listen(app.server), listen(app.listener!)]);
    const api = async (path: string, method: string, body?: unknown) => {
      const init = { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) } as RequestInit;
      return (await fetch(`http://127.0.0.1:${port(app!.server)}/api/${path}`, init)).json();
    };
    const open = (path: string, headers = {}) =>
      new Promise<{ code: number; leave: () => void }>((ok) => {
        const req = get(`http://127.0.0.1:${port(app!.listener!)}${path}`, { headers, agent: false }, (res) => {
          res.on('error', () => undefined);
          res.resume();
          ok({ code: res.statusCode!, leave: () => req.destroy() });
        });
        req.on('error', () => undefined);
        leaving.push(() => req.destroy());
      });

    await api('playlists', 'POST', { rev: 0, playlists: [{ id: 'p1', name: 'Mix', items: ['one.mp3'] }] });
    const { pagePath } = await api('stream', 'POST', { action: 'start', playlistId: 'p1' });
    const page = (n: number, extra = '') => open(`${pagePath}.events?k=${key(n)}&v=${visit(n)}${extra}`);
    const audio = (n: number, extra = '', headers = {}) => open(`${pagePath}.mp3?r=1&v=${visit(n)}${extra}`, headers);
    const say = (n: number, body: object) =>
      fetch(`http://127.0.0.1:${port(app!.listener!)}${pagePath}.say`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ k: key(n), ...body }),
      });

    await Promise.all([page(1), page(2), page(3)]);
    await say(1, { type: 'name', text: 'Zebedee' });
    await say(1, { type: 'chat', text: 'a secret message' });
    await say(3, { type: 'chat', text: 'not counted in the end' });
    await Promise.all([
      audio(1, '&b=1'),
      audio(1), // a second connection of the same page
      audio(2),
      audio(3),
      audio(4, '', { 'Sec-GPC': '1' }),
      audio(5, '&out=1'),
      open(`${pagePath}.mp3`), // another player
    ]);
    await until(async () => (await api('stream', 'GET')).listeners === 7);
    await page(3, '&out=1'); // the third changes their mind

    // The house is full for the next two, one of whom tries twice.
    const crowd = await Promise.all(Array.from({ length: 18 }, () => open(`${pagePath}.mp3?v=bad`)));
    expect((await audio(6)).code).toBe(503);
    expect((await audio(6)).code).toBe(503);
    expect((await audio(7)).code).toBe(503);
    for (const { leave } of crowd) leave();

    await new Promise((ok) => setTimeout(ok, 13_000)); // less than ten seconds is not counted
    await api('stream', 'POST', { action: 'stop' });
    const shows = join(dir, 'data', 'shows');
    const text = readFileSync(join(shows, readdirSync(shows)[0]), 'utf8');
    const show = JSON.parse(text) as ShowRecord;
    expect(show.totals).toMatchObject({ listeners: 2, peak: 2, messages: 1, turnedAway: 2, others: 1 });
    expect(show.tracks).toMatchObject([{ item: 'one.mp3', stayed: 2, left: 0, end: 'show-ended' }]);
    expect(show.sessions!.filter((s) => s.page).map((s) => s.returning)).toHaveLength(2);
    expect(show.sessions!.some((s) => s.returning)).toBe(true);
    expect(text).not.toMatch(/Zebedee|secret|message"|127\.0\.0|::1|(\d)\1{15}/);
    expect(text).not.toContain(pagePath.split('/').at(-1));
  }, 60_000);
});
