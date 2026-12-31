import { describe, expect, it } from 'vitest';
import {
  EXPORT_FORMAT,
  OLD_STORAGE_KEY,
  STORAGE_KEY,
  exportSettings,
  forgetApiKey,
  importSettings,
  loadSettings,
  saveSettings,
  type KeyValueStore,
  type Settings,
} from '../lib/settings';
import { DEFAULT_TITLE_LOOK, isDefaultLook, presetOf, readTitleLook, TITLE_PRESETS } from '../lib/titleLook';
import { cleanUrl } from '../plugins/download/lib/args';
import type { OS } from '../plugins/download/lib/constants';
import { HISTORY_LIMIT, addEntry, parseHistory, type HistoryEntry } from '../plugins/download/lib/history';
import {
  changeTarget,
  defaultConfig,
  profileKey,
  readSettings,
  resetSettings,
  sanitizeConfig,
  writeSettings,
} from '../plugins/download/lib/settings';

const store = (init: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map(Object.entries(init));
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};
const old = (value: unknown, more = {}) => store({ [OLD_STORAGE_KEY]: JSON.stringify(value), ...more });
/** What the download plugin makes of its part. */
const download = (s: Settings, os: OS = 'mac') => readSettings(s.plugins.download, os);
const app = { theme: 'system', keepUploads: true, hideLrc: false, title: DEFAULT_TITLE_LOOK };

describe('loading what was stored', () => {
  it('falls back to defaults for empty or corrupt storage', () => {
    for (const text of ['', '{not json', '"str"', '[1]', '{"app":5,"plugins":[]}'])
      for (const key of [STORAGE_KEY, OLD_STORAGE_KEY]) {
        const s = loadSettings(store(text ? { [key]: text } : {}));
        expect(s.app).toEqual(app);
        expect(download(s, 'linux')).toEqual({ os: 'linux', terminal: 'native', profiles: {}, config: defaultConfig('linux', 'native') });
      }
  });
  it('ignores values of the wrong type and unknown browsers', () => {
    const c = sanitizeConfig(
      { binaryPath: 5, isAudioOnly: 'yes', cookiesBrowser: 'netscape; calc', embedMetadata: false, evil: 1 },
      defaultConfig('mac', 'native'),
    );
    expect(c.binaryPath).toBe(defaultConfig('mac', 'native').binaryPath);
    expect(c.isAudioOnly).toBe(true);
    expect(c.cookiesBrowser).toBe('none');
    expect(c.embedMetadata).toBe(false);
    expect('evil' in c).toBe(false);
  });
  it('keeps a stored user agent only when it is text', () => {
    const defaults = defaultConfig('linux', 'native');
    expect(defaults.userAgent).toBe('');
    expect(sanitizeConfig({ userAgent: 'Mozilla/5.0 Firefox/140.0' }, defaults).userAgent).toBe('Mozilla/5.0 Firefox/140.0');
    expect(sanitizeConfig({ userAgent: 5 }, defaults).userAgent).toBe('');
  });
  it('keeps the part of a plugin that is not installed', () => {
    const local = store({ [STORAGE_KEY]: JSON.stringify({ version: 1, app, plugins: { other: { a: 1 } } }) });
    saveSettings(loadSettings(local), local);
    expect(JSON.parse(local.data.get(STORAGE_KEY)!).plugins.other).toEqual({ a: 1 });
  });
});

describe('settings from before the parts', () => {
  const config = { url: 'https://a.b', theme: 'dark', keepUploads: false, keepHistory: false, videoQuality: '720', apiKey: 'secret' };
  const profiles = { 'windows:wsl': { binaryPath: '/w/yt-dlp', ffmpegPath: '', outputPath: '/w' } };

  it('are divided between the app and the download plugin, and left as they were', () => {
    const local = old({ version: 2, os: 'windows', terminal: 'wsl', config, profiles });
    const before = local.data.get(OLD_STORAGE_KEY);
    const s = loadSettings(local);
    expect(s.app).toEqual({ theme: 'dark', keepUploads: false, hideLrc: false, title: DEFAULT_TITLE_LOOK });
    const d = download(s);
    expect([d.os, d.terminal, d.config.url, d.config.keepHistory, d.config.videoQuality]).toEqual([
      'windows',
      'wsl',
      'https://a.b',
      false,
      '720',
    ]);
    expect(d.config.binaryPath).toBe('/w/yt-dlp');
    saveSettings(s, local);
    expect(local.data.get(STORAGE_KEY)).not.toMatch(/secret|apiKey/i);
    expect(local.data.get(OLD_STORAGE_KEY)).toBe(before);
  });
  it('are not read again once there are new ones', () => {
    const local = old({ version: 2, config: { theme: 'dark' } });
    saveSettings({ ...loadSettings(local), app: { theme: 'vivid', keepUploads: true, hideLrc: false, title: DEFAULT_TITLE_LOOK } }, local);
    expect(loadSettings(local).app.theme).toBe('vivid');
  });
  it('can be older still: only the options, with the system beside them', () => {
    const s = loadSettings(
      old({ url: 'https://a.b', stripUrlParams: false }, { 'dl-commander-os': 'windows', 'dl-commander-terminal': 'powershell' }),
    );
    const d = download(s);
    expect([d.os, d.terminal, d.config.url, d.config.stripUrlParams]).toEqual(['windows', 'powershell', 'https://a.b', false]);
  });
  it('can have a darkMode in place of a theme', () => {
    const theme = (c: object) => loadSettings(old({ version: 2, config: c })).app.theme;
    expect(theme({ darkMode: true })).toBe('dark');
    expect(theme({ darkMode: false })).toBe('vivid');
    expect(theme({})).toBe('system');
    expect(theme({ theme: 'dark', darkMode: false })).toBe('dark');
    expect(theme({ theme: 'neon' })).toBe('system');
  });
  it('lose an API key a much older version left in them', () => {
    for (const value of [
      { url: 'https://a.b', apiKey: 'secret' },
      { version: 2, config: { url: 'https://a.b', apiKey: 'secret' } },
    ]) {
      const local = old(value);
      forgetApiKey(local);
      expect(local.data.get(OLD_STORAGE_KEY)).not.toMatch(/secret|apiKey/);
      expect(local.data.get(OLD_STORAGE_KEY)).toContain('https://a.b');
    }
  });
});

it('does not throw when storage is unavailable', () => {
  const fail = () => {
    throw new Error('x');
  };
  const broken: KeyValueStore = { getItem: fail, setItem: fail, removeItem: fail };
  expect(() => saveSettings(loadSettings(broken), broken)).not.toThrow();
  expect(() => forgetApiKey(broken)).not.toThrow();
});

describe('path profiles', () => {
  const fresh = (os: OS) => readSettings(undefined, os);
  it('remembers edited paths per target and restores them', () => {
    let s = fresh('mac');
    s = { ...s, config: { ...s.config, binaryPath: '/my/yt-dlp' } };
    s = changeTarget(s, 'windows', 'native');
    expect(s.config.binaryPath).toBe(defaultConfig('windows', 'native').binaryPath);
    s = { ...s, config: { ...s.config, outputPath: 'D:\\Music' } };
    s = changeTarget(s, 'mac', 'native');
    expect(s.config.binaryPath).toBe('/my/yt-dlp');
    s = changeTarget(s, 'windows', 'native');
    expect(s.config.outputPath).toBe('D:\\Music');
  });
  it('come back from storage as they were, whichever target is on', () => {
    let s = fresh('mac');
    s = { ...s, config: { ...s.config, url: 'https://a.b', binaryPath: '/custom/yt-dlp' } };
    s = changeTarget(s, 'linux', 'native');
    const again = readSettings(JSON.parse(JSON.stringify(writeSettings(s))), 'windows');
    expect(again.config).toEqual(s.config);
    expect([again.os, changeTarget(again, 'mac', 'native').config.binaryPath]).toEqual(['linux', '/custom/yt-dlp']);
  });
  it('reset restores target defaults but keeps the URL', () => {
    let s = fresh('mac');
    s = { ...s, config: { ...s.config, url: 'https://a.b', binaryPath: '/x', isAudioOnly: false } };
    s = readSettings(writeSettings(resetSettings(s)), 'mac');
    expect(s.config.binaryPath).toBe(defaultConfig('mac', 'native').binaryPath);
    expect(s.config.isAudioOnly).toBe(true);
    expect(s.config.url).toBe('https://a.b');
    expect(profileKey('windows', 'wsl')).toBe('windows:wsl');
  });
});

describe('cleanUrl', () => {
  it('YouTube: keeps only v, or only list on playlist pages', () => {
    expect(cleanUrl('https://www.youtube.com/watch?feature=share&v=ID&list=PL&t=5', true)).toBe('https://www.youtube.com/watch?v=ID');
    expect(cleanUrl('https://www.youtube.com/playlist?list=PL&si=x', true)).toBe('https://www.youtube.com/playlist?list=PL');
    expect(cleanUrl('https://youtu.be/ID?si=abc', true)).toBe('https://youtu.be/ID');
  });
  it('other sites: drops tracking params but keeps the rest', () => {
    expect(cleanUrl('https://vimeo.com/123?utm_source=x&h=abc&fbclid=1', true)).toBe('https://vimeo.com/123?h=abc');
    expect(cleanUrl('https://x.com/u/status/1?s=20&t=zz', true)).toBe('https://x.com/u/status/1');
  });
  it('leaves URLs alone when disabled or unparseable', () => {
    expect(cleanUrl(' https://a.b/?utm_x=1 ', false)).toBe('https://a.b/?utm_x=1');
    expect(cleanUrl('not a url&x=1', true)).toBe('not a url&x=1');
  });
});

describe('export and import', () => {
  const settings = (config: object, more: Partial<Settings> = {}): Settings => {
    const d = readSettings(undefined, 'linux');
    return {
      app: { theme: 'system', keepUploads: true, hideLrc: false, title: DEFAULT_TITLE_LOOK },
      plugins: { download: writeSettings({ ...d, config: { ...d.config, ...config } }) },
      ...more,
    };
  };
  it('round-trips the settings of the app and of every plugin, but never the URL', () => {
    const from = settings({ url: 'https://example.com/v', videoQuality: '720', rateLimit: '1M' });
    from.app = { theme: 'dark', keepUploads: false, hideLrc: false, title: DEFAULT_TITLE_LOOK };
    from.plugins.other = { a: 1, local: { secret: 'here' } };
    const text = exportSettings(from);
    expect(text).not.toMatch(/example\.com|secret/);
    const imported = importSettings(text, settings({ url: 'https://keep.me/' }, {}));
    expect(imported.app).toEqual({ theme: 'dark', keepUploads: false, hideLrc: false, title: DEFAULT_TITLE_LOOK });
    expect(imported.plugins.other).toEqual({ a: 1 });
    const { config } = download(imported);
    expect([config.videoQuality, config.rateLimit, config.url]).toEqual(['720', '1M', 'https://keep.me/']);
  });
  it('takes a file of an older version', () => {
    const file = { format: 'dl-commander-settings', version: 1, os: 'linux', config: { theme: 'dark', videoQuality: '480' }, profiles: {} };
    const s = importSettings(JSON.stringify(file), settings({ url: 'https://keep.me/' }));
    expect([s.app.theme, download(s).config.videoQuality, download(s).config.url]).toEqual(['dark', '480', 'https://keep.me/']);
  });
  it('takes a file from when the app was called Housecast', () => {
    const text = exportSettings(settings({ videoQuality: '720' })).replace(EXPORT_FORMAT, 'housecast-settings');
    expect(download(importSettings(text, settings({}))).config.videoQuality).toBe('720');
  });
  it('leaves a plugin alone that is not in the file', () => {
    const s = importSettings(JSON.stringify({ format: EXPORT_FORMAT, version: 1, app }), settings({ videoQuality: '480' }));
    expect(download(s).config.videoQuality).toBe('480');
  });
  it('rejects foreign files and sanitises bad values', () => {
    const s = settings({});
    expect(() => importSettings('{"a":1}', s)).toThrow(/not a HouseParty/);
    expect(() => importSettings('nope', s)).toThrow();
    const config = { videoQuality: '9999', playlistMode: 'x', cookiesBrowser: 'evil' };
    const bad = JSON.stringify({ format: EXPORT_FORMAT, app: { theme: 'neon' }, plugins: { download: { os: 'linux', config }, odd: 5 } });
    const read = importSettings(bad, s);
    const c = download(read).config;
    expect([read.app.theme, c.videoQuality, c.playlistMode, c.cookiesBrowser]).toEqual(['system', 'best', 'default', 'none']);
    expect(read.plugins.odd).toBeUndefined();
  });
});

describe('history', () => {
  const e = (url: string, command = 'c'): HistoryEntry => ({ at: 1, url, command, via: 'copy' });
  it('puts repeats on top, caps the length and ignores bad storage', () => {
    let list: HistoryEntry[] = [];
    list = addEntry(list, e('a'));
    list = addEntry(list, e('b'));
    list = addEntry(list, e('a'));
    expect(list.map((x) => x.url)).toEqual(['a', 'b']);
    for (let i = 0; i < 40; i++) list = addEntry(list, e(`u${i}`));
    expect(list).toHaveLength(HISTORY_LIMIT);
    expect(parseHistory('{bad')).toEqual([]);
    expect(parseHistory(JSON.stringify([{ at: 1 }, e('ok')]))).toEqual([e('ok')]);
  });
});

describe('the look of the title', () => {
  it('takes only what it knows and keeps numbers in range', () => {
    for (const raw of [undefined, null, 5, 'x', [], {}]) expect(isDefaultLook(readTitleLook(raw))).toBe(true);
    const look = readTitleLook({
      light: false,
      pointer: 'no',
      colors: ['#FFffFF', '#000000', '#123456', '#abcdef'],
      speed: 900,
      glow: -3,
      depth: NaN,
      shimmer: 12.4,
      evil: 1,
    });
    expect(look).toEqual({
      light: false,
      pointer: true,
      shimmerOnHover: true,
      colors: ['#ffffff', '#000000', '#123456', '#abcdef'],
      speed: 100,
      glow: 0,
      depth: DEFAULT_TITLE_LOOK.depth,
      shimmer: 12,
      clear: DEFAULT_TITLE_LOOK.clear,
    });
    expect(isDefaultLook(look)).toBe(false);
  });
  it('refuses colors that are not four plain ones', () => {
    for (const colors of [['#fff', '#fff', '#fff', '#fff'], ['#ffffff'], ['red', 'url(x)', '#000000', '#000000'], 'x'])
      expect(readTitleLook({ colors }).colors).toEqual(DEFAULT_TITLE_LOOK.colors);
  });
  it('knows its presets, and they survive being stored', () => {
    for (const { name, colors } of TITLE_PRESETS) expect(presetOf(readTitleLook({ colors }).colors)).toBe(name);
    expect(presetOf(['#ffffff', '#ffffff', '#ffffff', '#ffffff'])).toBeUndefined();
  });
  it('is stored, exported and imported with the other settings', () => {
    const local = store();
    const title = { ...DEFAULT_TITLE_LOOK, shimmerOnHover: false, glow: 80, colors: TITLE_PRESETS[2].colors };
    const settings: Settings = { app: { ...app, theme: 'dark', title }, plugins: {} };
    saveSettings(settings, local);
    expect(loadSettings(local).app.title).toEqual(title);
    expect(importSettings(exportSettings(settings), loadSettings(store())).app.title).toEqual(title);
  });
});
