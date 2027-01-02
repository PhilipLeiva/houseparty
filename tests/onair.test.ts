import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createShowFile, goOnAt } from '../server/onair';

const MINUTE = 60_000;
const show = { name: 'Mix', playlistId: 'p', items: ['a.mp3', 'b.mp3'], queued: 0, index: 1, position: 12.5, at: 1_000_000, tries: 0 };
let dir = '';
let file = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dlc-onair-'));
  file = join(dir, 'sub', 'onair.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('the show on air, kept over a restart', () => {
  it('gives back what was saved, for ten minutes', () => {
    const kept = createShowFile(file);
    expect(kept.read()).toBeUndefined();
    kept.write(show);
    expect(kept.read(show.at + 9 * MINUTE)).toEqual(show);
    expect(kept.read(show.at + 11 * MINUTE)).toBeUndefined();
    expect(kept.read(show.at - 11 * MINUTE)).toBeUndefined(); // the clock was wrong then or is now
    kept.clear();
    expect(existsSync(file)).toBe(false);
    kept.clear(); // nothing there: fine
  });

  it('gives up on a show that keeps ending the app, and on a file that makes no sense', () => {
    const kept = createShowFile(file);
    kept.write({ ...show, tries: 2 });
    expect(kept.read(show.at)).toBeDefined();
    kept.write({ ...show, tries: 3 });
    expect(kept.read(show.at)).toBeUndefined();
    for (const bad of [{ index: 2 }, { index: -1 }, { items: [] }, { items: [1, 2] }, { position: null }, { at: 'x' }, { name: 5 }]) {
      writeFileSync(file, JSON.stringify({ ...show, ...bad }));
      expect(kept.read(show.at)).toBeUndefined();
    }
    for (const text of ['', 'null', '{']) {
      writeFileSync(file, text);
      expect(kept.read(show.at)).toBeUndefined();
    }
  });

  it('keeps which play of the file it was, and the one before', () => {
    const kept = createShowFile(file);
    const named = { ...show, key: 'k2', before: { key: 'k1', item: 'a.mp3', turn: 'a.mp3' } };
    kept.write(named);
    expect(kept.read(show.at)).toEqual(named);
    writeFileSync(file, JSON.stringify({ ...show, key: 5, before: { key: 'k1' } }));
    expect(kept.read(show.at)).toEqual(show);
  });

  it('goes on where the finished pieces of the picture end', () => {
    const named = { ...show, turn: 'b.mp3', key: 'k2', before: { key: 'k1', item: 'a.mp3', turn: 'a.mp3' } };
    expect(goOnAt(named, undefined)).toBe(named);
    expect(goOnAt(named, { key: 'k2', at: 9 })).toEqual({ ...named, position: 9 });
    expect(goOnAt(named, { key: 'k1', at: 200 })).toEqual({ ...named, index: 0, turn: 'a.mp3', position: 200 });
    expect(goOnAt(named, { key: 'k0', at: 9 })).toBe(named); // of some other show
    expect(goOnAt({ ...named, items: ['c.mp3', 'b.mp3'] }, { key: 'k1', at: 9 })).toMatchObject({ index: 1, position: 12.5 }); // edited away
  });

  it('keeps nothing without a file', () => {
    const kept = createShowFile('');
    kept.write(show);
    kept.clear();
    expect(kept.read(show.at)).toBeUndefined();
  });
});
