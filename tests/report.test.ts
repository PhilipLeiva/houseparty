// The report the host copies into an issue (server/report.ts), and the route that gives it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { configFromEnv, createApp } from '../server/app';
import { buildReport } from '../server/report';
import { createShows, type ShowRecord } from '../server/shows';

const NOW = Date.parse('2026-12-30T12:00:00Z');
const HOUR = 3600_000;
const show = (ago: number, extra: Partial<ShowRecord> = {}): ShowRecord => ({
  v: 1,
  id: '20261229-200000-abcdef',
  name: 'Secret Friday',
  playlistId: 'private-id',
  startedAt: NOW - ago - HOUR,
  endedAt: NOW - ago,
  end: 'stopped',
  tracks: [{ item: 'Some Artist - Some Song.mp3', title: 'Some Song', request: false, at: NOW - ago - HOUR, length: 100, heard: 100 }],
  ...extra,
});

describe('the report', () => {
  it('gives ranges and counts and names nothing', () => {
    const text = buildReport({
      version: '1.2.3',
      plugins: ['download'],
      files: [...Array.from({ length: 12 }, (_, i) => `Some Artist/${i}.mp3`), 'clip.mp4', 'notes.txt'],
      shows: [
        show(HOUR, {
          end: 'failed',
          totals: {
            ...{ listeners: 12, peak: 9, seconds: 100, others: 0, otherSeconds: 0 },
            ...{ requests: 0, messages: 0, reactions: 0, turnedAway: 3 },
          },
          trouble: [
            { at: NOW, kind: 'encoder-lost' },
            { at: NOW, kind: 'encoder-lost' },
          ],
        }),
        show(31 * 24 * HOUR, { trouble: [{ at: NOW, kind: 'silence' }] }),
      ],
      now: NOW,
    });
    expect(text).toContain('Version: 1.2.3\nPlugins: download\nLibrary: audio files 10-99, video files 1-9');
    expect(text).toContain('Shows: 1-9, hours on air 1-9, tracks 1-9');
    expect(text).toContain('Shows ended by a failure: 1, by a crash: 0');
    expect(text).toContain('- connection to the streaming server lost: 2');
    expect(text).not.toContain('silence');
    expect(text).toContain('Listeners in a show: at most 10-99, turned away 1-9');
    expect(text).not.toMatch(/Secret|Some|private|abcdef|notes/);
  });

  it('says so when there is nothing', () => {
    const text = buildReport({ version: '1', plugins: [], files: [], shows: [], now: NOW });
    expect(text).toContain('Plugins: none\nLibrary: audio files none, video files none');
    expect(text).toContain('Shows: none, hours on air none, tracks none');
    expect(text).toContain('- none recorded\nListeners: none recorded');
  });

  it('counts the trouble that a show records, also before it is saved', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dlc-report-'));
    const shows = createShows(dir);
    shows.trouble('silence'); // off air: nowhere to put it
    shows.begin('x', 'p');
    shows.trouble('file-hung');
    expect(shows.all().map((s) => s.trouble?.map((t) => t.kind))).toEqual([['file-hung']]);
    shows.heard({ item: 'a.mp3', title: 'a', request: false });
    shows.end('stopped');
    expect(createShows(dir).all()[0].trouble).toHaveLength(1);
    rmSync(dir, { recursive: true, force: true });
  });

  it('is given to the signed-in host only', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dlc-report-'));
    mkdirSync(join(dir, 'music'));
    writeFileSync(join(dir, 'music', 'a.mp3'), 'x');
    const env = { DOWNLOAD_DIR: join(dir, 'music'), DATA_DIR: join(dir, 'data'), AUTH_TOKEN: 'key' };
    const app = createApp(configFromEnv(env));
    await new Promise<void>((ok) => app.server.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    try {
      expect((await fetch(`${base}/api/report`)).status).toBe(401);
      const login = await fetch(`${base}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'key' }),
      });
      const res = await fetch(`${base}/api/report`, { headers: { Cookie: login.headers.get('set-cookie')!.split(';')[0] } });
      const { text } = (await res.json()) as { text: string };
      expect(text).toMatch(/Version: \d+\.\d+\.\d+\n/);
      expect(text).toContain('audio files 1-9');
    } finally {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
