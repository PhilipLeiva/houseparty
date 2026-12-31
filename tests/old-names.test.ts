// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renameStoredKeys } from '../lib/oldNames';

beforeEach(() => localStorage.clear());

describe('what was stored under the earlier names of the app', () => {
  it('moves to the new name', () => {
    localStorage.setItem('housecast-settings', '{"version":1}');
    localStorage.setItem('dl-commander-playlists', '{"rev":3}');
    localStorage.setItem('dl-commander-history-has-notes', '1');
    renameStoredKeys();
    expect({ ...localStorage }).toEqual({
      'houseparty-settings': '{"version":1}',
      'houseparty-playlists': '{"rev":3}',
      'houseparty-history-has-notes': '1',
    });
  });

  it('never replaces what is there under the new name', () => {
    localStorage.setItem('houseparty-volume', '0.4');
    localStorage.setItem('dl-commander-volume', '1');
    renameStoredKeys();
    expect(localStorage.getItem('houseparty-volume')).toBe('0.4');
    expect(localStorage.getItem('dl-commander-volume')).toBe('1');
  });

  it('leaves settings from before the parts, and what is not ours', () => {
    const before = { 'dl-commander-config': '{}', 'dl-commander-os': 'linux', 'dlc.lyrics.auto': '1' };
    Object.entries(before).forEach(([k, v]) => localStorage.setItem(k, v));
    renameStoredKeys();
    expect({ ...localStorage }).toEqual(before);
  });

  it('keeps the old item when the new one cannot be written', () => {
    localStorage.setItem('dl-commander-history', '[1]');
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith('houseparty-')) throw new Error('full');
      real.call(this, k, v);
    });
    renameStoredKeys();
    spy.mockRestore();
    expect({ ...localStorage }).toEqual({ 'dl-commander-history': '[1]' });
  });
});
