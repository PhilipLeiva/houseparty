// The record of each show (server/shows.ts) and the numbers plugins get from it (server/listening.ts).
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createListening } from '../server/listening';
import { createRatings } from '../server/ratings';
import { counts, createShows, type HeardTrack, type ShowRecord } from '../server/shows';

let dir = '';
const track = (item: string, request = false): HeardTrack => ({ item, title: item, request });
const files = (): ShowRecord[] => readdirSync(dir).map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as ShowRecord);
const later = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dlc-shows-'));
  vi.useFakeTimers({ now: Date.parse('2026-12-26T20:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

describe('a play', () => {
  const t = (heard: number, length: number, end?: 'finished' | 'skipped') => ({ ...track('a'), at: 0, heard, length, end });
  it('is half of the track, four minutes, or its end', () => {
    expect(counts(t(49, 100, 'skipped'))).toBe(false);
    expect(counts(t(50, 100, 'skipped'))).toBe(true);
    expect(counts(t(240, 1000, 'skipped'))).toBe(true);
    expect(counts(t(29, 0, 'skipped'))).toBe(false);
    expect(counts(t(30, 0, 'skipped'))).toBe(true);
    expect(counts(t(2, 100, 'finished'))).toBe(true);
    expect(counts(t(0, 0, 'skipped'))).toBe(false);
  });
});

describe('the record of a show', () => {
  it('lists what was heard, for how long and why each ended, and counts the plays', () => {
    const shows = createShows(dir);
    shows.begin('Friday', 'p');
    shows.heard(track('a.mp3'));
    shows.length('a.mp3', 100);
    later(101);
    shows.heard(track('b.mp3', true));
    shows.length('b.mp3', 200);
    later(10);
    shows.heard(track('c.mp3'), 'skipped');
    shows.failed(track('gone.mp3'));
    later(40);
    shows.end('stopped');
    const [show] = files();
    expect(show).toMatchObject({ v: 1, name: 'Friday', playlistId: 'p', end: 'stopped' });
    expect(show.tracks.map(({ item, heard, end }) => [item, heard, end])).toEqual([
      ['a.mp3', 100, 'finished'],
      ['b.mp3', 10, 'skipped'],
      ['gone.mp3', 0, 'failed'],
      ['c.mp3', 40, 'show-ended'],
    ]);
    expect(show.tracks[1].request).toBe(true);
    expect([...shows.plays()].map(([item, p]) => [item, p.plays])).toEqual([
      ['a.mp3', 1],
      ['c.mp3', 1],
    ]);
    // Read again by the next start of the app.
    const again = createShows(dir);
    again.load();
    expect(again.plays()).toEqual(shows.plays());
  });

  it('leaves no file for a show in which nothing was heard', () => {
    const shows = createShows(dir);
    shows.begin('Friday', 'p');
    shows.end('stopped');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('goes on after a restart, with the same track heard in two goes', () => {
    const first = createShows(dir);
    const id = first.begin('Friday', 'p');
    first.heard(track('a.mp3'));
    first.length('a.mp3', 100);
    later(30);
    first.suspend();
    later(60);
    const second = createShows(dir);
    second.load(id);
    expect(second.resume(id)).toBe(true);
    second.heard(track('a.mp3'));
    later(30);
    second.end('stopped');
    expect(files()[0].tracks).toMatchObject([{ item: 'a.mp3', heard: 60, end: 'show-ended' }]);
    expect(second.plays().get('a.mp3')?.plays).toBe(1);
  });

  it('closes a show that a crash cut off and will not be gone on with', () => {
    const first = createShows(dir);
    first.begin('Friday', 'p');
    first.heard(track('a.mp3'));
    first.length('a.mp3', 100);
    later(60);
    first.beat();
    const second = createShows(dir);
    second.load();
    expect(files()[0]).toMatchObject({ end: 'interrupted', tracks: [{ heard: 60, end: 'show-ended' }] });
    expect(second.plays().get('a.mp3')?.plays).toBe(1);
    expect(second.resume(files()[0].id)).toBe(false);
  });

  it('cuts a show that runs past a day into parts', () => {
    const shows = createShows(dir);
    const id = shows.begin('Radio', 'p');
    shows.heard(track('a.mp3'));
    later(24 * 3600);
    const next = shows.beat();
    expect(next).not.toBe(id);
    later(60);
    shows.end('stopped');
    expect(
      files()
        .map((s) => s.end)
        .sort(),
    ).toEqual(['split', 'stopped']);
  });

  it('counts in memory without a data folder', () => {
    const shows = createShows('');
    shows.begin('Friday', 'p');
    shows.heard(track('a.mp3'));
    shows.end('stopped');
    expect(shows.plays().size).toBe(0);
    shows.begin('Friday', 'p');
    shows.heard(track('a.mp3'));
    later(31);
    shows.end('stopped');
    expect(shows.plays().get('a.mp3')?.plays).toBe(1);
  });

  it('is not stopped by a record that cannot be read', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    createShows(dir).load();
    const shows = createShows(join(dir, 'shows'));
    shows.load();
    expect(shows.plays().size).toBe(0);
    error.mockRestore();
  });
});

describe('the numbers plugins get', () => {
  it('are totals only, and stand still while a show is on', () => {
    const ratings = createRatings('');
    const shows = createShows('');
    let onAir = false;
    const listening = createListening(ratings, shows, () => onAir);
    const { counts: read, onChanged } = listening.forPlugins;
    let told = 0;
    onChanged(() => told++);
    ratings.vote('a.mp3', 'key-one', 1);
    ratings.vote('a.mp3', 'key-two', -1);
    expect(read().get('a.mp3')).toEqual({ likes: 1, dislikes: 1, plays: 0 });
    expect(told).toBe(2);
    onAir = true;
    ratings.vote('a.mp3', 'key-two', 1);
    shows.begin('Friday', 'p');
    shows.heard(track('a.mp3'));
    later(60);
    listening.refresh();
    expect(read().get('a.mp3')).toEqual({ likes: 1, dislikes: 1, plays: 0 });
    shows.end('stopped');
    onAir = false;
    listening.refresh();
    expect(read().get('a.mp3')).toEqual({ likes: 2, dislikes: 0, plays: 1, playedAt: Date.parse('2026-12-26T20:00:00Z') });
    expect(JSON.stringify([...read()])).not.toMatch(/key-/);
  });
});
