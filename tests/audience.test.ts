// Who listened to a show, as numbers (server/audience.ts), through the record it is written into (server/shows.ts).
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudience } from '../server/audience';
import { createShows, type ShowRecord, type Shows } from '../server/shows';

let dir = '';
let shows: Shows;
const key = (n: number) => String(n).padStart(32, '0');
const visit = (n: number) => String(n).padStart(16, 'a');
const track = (item: string) => ({ item, title: item, request: false });
const files = () => readdirSync(dir).map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as ShowRecord);
const now = () => shows.all().at(-1)!;
/** The show goes on for this long, with the beat of the station. */
const later = (seconds: number) => {
  for (let i = 0; i < seconds; i++) {
    vi.advanceTimersByTime(1000);
    shows.beat();
  }
};
/** An audio connection that takes data until it is `lost`. */
const audio = (v?: number, extra: { out?: boolean; returning?: boolean; level?: number } = {}) => {
  let stopped = 0;
  const taken = () => (stopped || Date.now()) - 1;
  const close = shows.listen({ visit: v === undefined ? undefined : visit(v), out: false, returning: false, level: 128, ...extra, taken });
  return { leave: () => close(false), cut: () => close(true), lost: () => (stopped = Date.now()) };
};
const numbers = ({ tracks }: ShowRecord) =>
  tracks.map(({ item, start, stayed, joined, left, peak }) => [item, start, stayed, joined, left, peak]);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dlc-audience-'));
  vi.useFakeTimers({ now: Date.parse('2026-12-26T20:00:00Z') });
  shows = createShows(dir);
  shows.begin('Friday', 'p');
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

describe('the audience of a show', () => {
  it('counts who stayed, joined and left during each track, and stopping is not leaving', () => {
    shows.heard(track('a'));
    later(2);
    const ann = audio(1); // waited for the start, and needed a moment to connect
    const bob = audio(2, { returning: true, level: 32 });
    later(98);
    shows.heard(track('b'));
    later(30);
    audio(3);
    later(30);
    bob.leave();
    later(40);
    shows.heard(track('c'));
    later(20);
    shows.end('stopped');
    ann.leave(); // the connections close after the show has ended
    const [show] = files();
    expect(numbers(show)).toEqual([
      ['a', 2, 2, 0, 0, 2],
      ['b', 2, 1, 1, 1, 3],
      ['c', 2, 2, 0, 0, 2],
    ]);
    expect(show.tracks.map((t) => t.seconds)).toEqual([194, 228, 40].map((n) => expect.closeTo(n, -1)));
    expect(show.totals).toMatchObject({ listeners: 3, peak: 3, others: 0, turnedAway: 0 });
    expect(show.sessions!.map(({ who, levels, returning, cut }) => [who, levels, returning, cut])).toEqual([
      [1, [128], false, true],
      [2, [32], true, undefined],
      [3, [128], false, true],
    ]);
  });

  it('takes a reconnect, a change of quality and two tabs for one listener', () => {
    shows.link(visit(1), key(1), false);
    shows.link(visit(2), key(1), false);
    shows.heard(track('a'));
    const first = audio(1);
    later(60);
    first.leave();
    later(60);
    const second = audio(1, { level: 64 }); // back after a minute, at another quality
    later(60);
    const tab = audio(2);
    later(30);
    second.leave();
    later(30);
    shows.heard(track('b')); // while nobody is connected for a moment, but back soon
    tab.leave();
    later(90);
    audio(2);
    later(60);
    expect(now().totals).toMatchObject({ listeners: 1, peak: 1 });
    expect(now().sessions).toMatchObject([{ who: 1, levels: [128, 64], open: true, away: [expect.any(Array), expect.any(Array)] }]);
    expect(numbers(now())).toEqual([
      ['a', 1, 1, 0, 0, 1],
      ['b', 1, 1, 0, 0, 1],
    ]);
    expect(now().totals!.seconds).toBeLessThan(250); // the gaps are not listening
  });

  it('starts a new session after two minutes away, and ends the old one when data was last taken', () => {
    shows.heard(track('a'));
    const phone = audio(1);
    later(60);
    phone.lost(); // no goodbye: the connection ends a minute later
    later(60);
    phone.leave();
    later(100);
    audio(1);
    later(30);
    const { sessions, startedAt, totals } = now();
    expect(totals!.listeners).toBe(1);
    expect(sessions!.map((s) => s.who)).toEqual([1, 1]);
    expect((sessions![0].to - startedAt) / 1000).toBeCloseTo(60, -1);
  });

  it('does not count ten seconds or less, and counts other players apart', () => {
    shows.heard(track('a'));
    const passing = audio(1);
    const player = audio();
    later(8);
    passing.leave();
    later(60);
    player.leave();
    audio();
    later(20);
    expect(now().totals).toMatchObject({ listeners: 0, peak: 0, seconds: 0, others: 2 });
    expect(now().totals!.otherSeconds).toBeGreaterThan(80);
    expect(now().sessions!.every((s) => !s.page)).toBe(true);
    expect(numbers(now())).toEqual([['a', 0, 0, 0, 0, 0]]);
  });

  it('does not say that people left when a new link or a lost stream cut them off', () => {
    shows.heard(track('a'));
    audio(1);
    const two = audio(2);
    later(60);
    two.cut();
    shows.cutOff();
    later(200);
    shows.heard(track('b'));
    later(20);
    expect(numbers(now())).toEqual([
      ['a', 2, 0, 0, 0, 2],
      ['b', 0, 0, 0, 0, 0],
    ]);
  });

  it('ties the audio to the person also when the page reports later', () => {
    shows.heard(track('a'));
    shows.link(visit(1), key(1), false);
    audio(1);
    audio(2);
    later(30);
    expect(now().totals!.listeners).toBe(2);
    shows.link(visit(2), key(1), false); // it was the same person
    later(1);
    expect(now().totals).toMatchObject({ listeners: 1, peak: 1 });
  });

  it('counts each listener turned away once', () => {
    shows.heard(track('a'));
    shows.link(visit(1), key(1), false);
    shows.link(visit(2), key(1), false);
    for (const v of [1, 1, 2, 3]) shows.turnedAway(visit(v), false);
    shows.turnedAway(undefined, false);
    shows.turnedAway(visit(4), true);
    expect(now().totals!.turnedAway).toBe(2);
  });

  it('counts what people did, and a like for the play it was given in', () => {
    shows.heard(track('a'));
    shows.rated(key(1), 'a', 1);
    shows.rated(key(2), 'a', -1);
    shows.rated(key(1), 'b', 1); // still coming up
    shows.rated(key(3), 'c', 1); // never played
    shows.did(key(1), 'messages');
    shows.did(key(1), 'requests');
    shows.did(key(2), 'reactions');
    later(30);
    shows.heard(track('b'));
    later(30);
    shows.heard(track('a'));
    shows.rated(key(2), 'a', 1); // a change of mind
    shows.rated(key(3), 'a', 1);
    shows.rated(key(3), 'a', 0);
    later(30);
    expect(now().tracks.map(({ item, up, down }) => [item, up, down])).toEqual([
      ['a', 2, 0],
      ['b', 1, 0],
      ['a', 0, 0],
    ]);
    expect(now().totals).toMatchObject({ listeners: 0, messages: 1, requests: 1, reactions: 1 });
  });
});

describe('a listener who asks to be left out', () => {
  it('is in none of the numbers, and the rest of the record closes up', () => {
    shows.link(visit(1), key(1), false);
    shows.link(visit(2), key(2), false);
    shows.heard(track('a'));
    audio(1);
    later(5);
    audio(2);
    shows.rated(key(1), 'a', 1);
    shows.did(key(1), 'messages');
    shows.turnedAway(visit(1), false);
    later(60);
    expect(now().totals).toMatchObject({ listeners: 2, messages: 1, turnedAway: 1 });
    shows.link(visit(1), key(1), true);
    later(60);
    expect(now().totals).toMatchObject({ listeners: 1, peak: 1, messages: 0, turnedAway: 0 });
    expect(now().tracks[0]).toMatchObject({ start: 1, up: 0 });
    expect(now().sessions!.map((s) => s.who)).toEqual([1]);

    shows.link(visit(1), key(1), false); // changed their mind: counted from now on, in the same connection
    later(30);
    const back = now().sessions!.find((s) => s.to - s.from < 40_000)!;
    expect(back).toBeDefined();
    expect(now().totals!.listeners).toBe(2);
  });

  it('is left out from the first second when the audio comes before the page', () => {
    shows.heard(track('a'));
    const c = audio(1, { out: true });
    later(60);
    expect(now().totals!.listeners).toBe(0);
    c.leave();
    audio(2);
    later(30);
    audio(2, { out: true }); // without a page that reports, the address of the audio says so
    later(30);
    expect(now()).toMatchObject({ totals: { listeners: 0 }, sessions: [] });
  });
});

describe('the audience over a restart, a long show and a long time', () => {
  it('goes on with the numbers, and takes those who come back for those who were there', () => {
    const id = shows.begin('Friday', 'p');
    shows.link(visit(1), key(1), false);
    shows.heard(track('a'));
    for (const v of [1, 2, 3]) audio(v);
    shows.rated(key(1), 'a', 1);
    shows.did(key(1), 'messages');
    later(60);
    shows.suspend();
    expect(files()[0].sessions!.map((s) => s.open)).toEqual([true, true, true]);
    vi.advanceTimersByTime(20_000);

    shows = createShows(dir);
    shows.load(id);
    expect(shows.resume(id)).toBe(true);
    shows.heard(track('a'));
    audio(1);
    later(1);
    shows.link(visit(1), key(1), false);
    audio(2); // the third does not come back: the restart may be why, so that is not leaving
    later(200);
    audio(4); // too late to be one of them
    later(30);
    shows.end('stopped');
    const [show] = files();
    expect(numbers(show)).toEqual([['a', 3, 2, 1, 0, 3]]);
    expect(show.totals).toMatchObject({ listeners: 4, messages: 1 });
    expect(show.tracks[0].up).toBe(1);
    expect(show.sessions!.some((s) => s.open)).toBe(false);
  });

  it('carries the listeners into the next part of a long show, as new numbers', () => {
    shows.heard(track('a'));
    later(1);
    vi.advanceTimersByTime(24 * 3600_000 - 60_000);
    const gone = audio(1);
    audio(2);
    later(30);
    gone.leave();
    later(60);
    shows.end('stopped');
    const [first, second] = files();
    expect([first.end, first.totals!.listeners, second.totals!.listeners]).toEqual(['split', 2, 1]);
    expect(numbers(first)).toEqual([['a', 0, 0, 2, 1, 2]]);
    expect(numbers(second)).toEqual([['a', 1, 1, 0, 0, 1]]);
  });

  it('deletes the sessions after 30 days and keeps the totals', () => {
    shows.heard(track('a'));
    audio(1);
    later(60);
    shows.end('stopped');
    vi.advanceTimersByTime(29 * 24 * 3600_000);
    shows.tidy();
    expect(files()[0].sessions).toHaveLength(1);
    vi.advanceTimersByTime(2 * 24 * 3600_000);
    shows.tidy();
    expect(files()[0].sessions).toBeUndefined();
    expect(files()[0]).toMatchObject({ totals: { listeners: 1 }, tracks: [{ start: 1, stayed: 1 }] });
  });

  it('goes on without the count when that fails', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    shows.heard(track('a'));
    shows.listen({
      ...{ visit: visit(1), out: false, returning: false, level: 128 },
      taken: () => {
        throw new Error('broken');
      },
    })(false);
    later(60);
    shows.end('stopped');
    expect(files()[0].tracks).toMatchObject([{ item: 'a', heard: 60 }]);
    error.mockRestore();

    // A record that somebody edited by hand does not stop the show that goes on in it.
    const id = shows.begin('Friday', 'p');
    shows.heard(track('a'));
    later(40);
    shows.suspend();
    const file = join(dir, `${id}.json`);
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), sessions: [{ who: 1 }] }));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    shows = createShows(dir);
    expect(shows.resume(id)).toBe(true);
    shows.heard(track('a'));
    later(5);
    quiet.mockRestore();
  });

  it('keeps the numbers of a full day small and quick to work out', () => {
    // 25 places, each taken by somebody new every half hour, and a track every four minutes.
    const audience = createAudience();
    const start = Date.now();
    let [at, v] = [start, 0];
    const sit = () => audience.connect({ visit: visit(++v), out: false, returning: false, level: 128, taken: () => at });
    const tracks = Array.from({ length: 360 }, (_, i) => ({
      ...{ ...track(`Some Artist - Some Song ${i}.mp3`), at: start + i * 240_000, length: 240, heard: 240, end: 'finished' as const },
    }));
    let places = Array.from({ length: 25 }, sit);
    for (let i = 1; i <= 24 * 360; i++) {
      audience.beat((at = start + i * 10_000));
      if (i % 180) continue;
      for (const leave of places) leave(false);
      places = Array.from({ length: 25 }, sit);
    }
    const record: ShowRecord = { v: 1, id: 'x', name: 'Radio', playlistId: 'p', startedAt: start, tracks };
    const before = performance.now();
    audience.write(record, at);
    expect(performance.now() - before).toBeLessThan(1000);
    expect(record.totals).toMatchObject({ listeners: 1000, peak: 25 }); // 1200 came: a limit, as for a link that is abused
    expect(JSON.stringify(record).length).toBeLessThan(300_000);
  });
});
