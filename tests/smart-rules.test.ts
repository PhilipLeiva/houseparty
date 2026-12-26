import { describe, expect, it } from 'vitest';
import {
  matches,
  parseDefinition,
  select,
  sortTracks,
  summarize,
  type Context,
  type Definition,
  type Rule,
  type Track,
} from '../plugins/smart-playlists/lib/rules';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const context: Context = { now: NOW, playlists: new Map([['road', new Set(['a.mp3'])]]) };

const definition = (over: Partial<Definition> = {}): Definition => ({
  rules: [],
  match: 'all',
  kind: 'audio',
  order: 'title',
  desc: false,
  limit: 100,
  seed: 1,
  ...over,
});

const track = (path: string, tags: Track['tags'] = {}, record: Partial<NonNullable<Track['record']>> = {}, duration?: number): Track => ({
  path,
  tags,
  duration,
  record: { firstSeenAt: '2026-12-20T10:00:00Z', size: 1, modified: 1, ...record },
});

const song = track(
  'Jazz/Night/a.mp3',
  { title: 'Déjà Vu', artist: 'Beyoncé', genre: 'Jazz; Soul', date: '1999-05-01', bpm: '120', composer: 'Ana' },
  {
    downloadedAt: '2026-12-01T10:00:00Z',
    uploaded: '2020-02-02',
    source: { from: 'download', channel: 'Blue Notes', site: 'Youtube', playlist: 'Late set' },
  },
  200.4,
);
/** Nothing is known about it but its name. */
const bare = track('b.mp3', {}, { before: true });

const is = (rule: Rule, t: Track = song) => matches(definition({ rules: [rule] }), t, context);

describe('text rules', () => {
  it('ignore case, accents and extra spaces', () => {
    expect(is({ field: 'artist', op: 'is', value: 'BEYONCE' })).toBe(true);
    expect(is({ field: 'title', op: 'contains', value: 'deja  vu' })).toBe(true);
    expect(is({ field: 'title', op: 'is', value: 'deja' })).toBe(false);
    expect(is({ field: 'artist', op: 'isNot', value: 'beyonce' })).toBe(false);
    expect(is({ field: 'artist', op: 'notContains', value: 'xyz' })).toBe(true);
    expect(is({ field: 'composer', op: 'notEmpty' })).toBe(true);
    expect(is({ field: 'composer', op: 'empty' })).toBe(false);
  });

  it('count several genres in one tag one by one', () => {
    expect(is({ field: 'genre', op: 'is', value: 'soul' })).toBe(true);
    expect(is({ field: 'genre', op: 'is', value: 'Jazz' })).toBe(true);
    expect(is({ field: 'genre', op: 'isNot', value: 'soul' })).toBe(false);
    expect(is({ field: 'genre', op: 'isNot', value: 'rock' })).toBe(true);
    expect(is({ field: 'genre', op: 'contains', value: 'z; s' })).toBe(false);
  });

  it('read the folder and what a site said from the path and the record', () => {
    expect(is({ field: 'folder', op: 'is', value: 'jazz/night' })).toBe(true);
    expect(is({ field: 'folder', op: 'empty' }, bare)).toBe(true);
    expect(is({ field: 'channel', op: 'is', value: 'blue notes' })).toBe(true);
    expect(is({ field: 'site', op: 'is', value: 'youtube' })).toBe(true);
    expect(is({ field: 'source_playlist', op: 'contains', value: 'late' })).toBe(true);
  });

  it('match an unknown value only when asked what it is not', () => {
    for (const field of ['title', 'album', 'label', 'grouping', 'comment', 'album_artist'] as const) {
      expect(is({ field, op: 'is', value: 'x' }, bare)).toBe(false);
      expect(is({ field, op: 'contains', value: 'x' }, bare)).toBe(false);
      expect(is({ field, op: 'isNot', value: 'x' }, bare)).toBe(true);
      expect(is({ field, op: 'notContains', value: 'x' }, bare)).toBe(true);
      expect(is({ field, op: 'empty' }, bare)).toBe(true);
      expect(is({ field, op: 'notEmpty' }, bare)).toBe(false);
    }
  });
});

describe('number rules', () => {
  it('compare the year, BPM and length', () => {
    expect(is({ field: 'year', op: 'is', value: 1999 })).toBe(true);
    expect(is({ field: 'year', op: 'between', value: [1990, 1999] })).toBe(true);
    expect(is({ field: 'year', op: 'atLeast', value: 2000 })).toBe(false);
    expect(is({ field: 'bpm', op: 'atMost', value: 120 })).toBe(true);
    expect(is({ field: 'length', op: 'is', value: 200 })).toBe(true);
    expect(is({ field: 'length', op: 'atLeast', value: 201 })).toBe(false);
  });

  it('take the year from the release day, never from the day it was put online', () => {
    expect(is({ field: 'year', op: 'is', value: 1980 }, track('c.mp3', {}, { released: '1980-03-03' }))).toBe(true);
    expect(is({ field: 'year', op: 'is', value: 1975 }, track('c.mp3', { date: '3 May 1975' }))).toBe(true);
    expect(is({ field: 'year', op: 'empty' }, track('c.mp3', {}, { uploaded: '2020-02-02' }))).toBe(true);
  });

  it('never match what is not known, except "is empty"', () => {
    for (const field of ['year', 'bpm', 'length'] as const) {
      expect(is({ field, op: 'is', value: 0 }, bare)).toBe(false);
      expect(is({ field, op: 'atLeast', value: 0 }, bare)).toBe(false);
      expect(is({ field, op: 'atMost', value: 9999 }, bare)).toBe(false);
      expect(is({ field, op: 'between', value: [0, 9999] }, bare)).toBe(false);
      expect(is({ field, op: 'empty' }, bare)).toBe(true);
      expect(is({ field, op: 'empty' })).toBe(false);
    }
  });
});

describe('date rules', () => {
  it('count days back, and compare whole days', () => {
    expect(is({ field: 'added', op: 'inLast', value: 30 })).toBe(true);
    expect(is({ field: 'added', op: 'inLast', value: 7 })).toBe(false);
    expect(is({ field: 'added', op: 'notInLast', value: 7 })).toBe(true);
    expect(is({ field: 'added', op: 'before', value: '2026-12-02' })).toBe(true);
    expect(is({ field: 'added', op: 'before', value: '2026-12-01' })).toBe(false);
    expect(is({ field: 'added', op: 'after', value: '2026-12-01' })).toBe(false);
    expect(is({ field: 'added', op: 'after', value: '2026-11-30' })).toBe(true);
    expect(is({ field: 'online', op: 'before', value: '2021-01-01' })).toBe(true);
    expect(is({ field: 'edited', op: 'empty' })).toBe(true);
  });

  it('take the added date from the download, else the upload, else the first time seen', () => {
    const rule: Rule = { field: 'added', op: 'inLast', value: 3 };
    expect(is(rule, track('c.mp3', {}, { addedAt: '2026-12-25T00:00:00Z' }))).toBe(true);
    expect(is(rule, track('c.mp3', {}, { firstSeenAt: '2026-12-25T00:00:00Z' }))).toBe(true);
  });

  it('give files from before the records no added date', () => {
    expect(is({ field: 'added', op: 'inLast', value: 30 }, bare)).toBe(false);
    expect(is({ field: 'added', op: 'notInLast', value: 30 }, bare)).toBe(false);
    expect(is({ field: 'added', op: 'after', value: '2000-01-01' }, bare)).toBe(false);
    expect(is({ field: 'added', op: 'empty' }, bare)).toBe(true);
  });
});

describe('playlist rules and the files looked at', () => {
  it('tell whether a file is in an ordinary playlist', () => {
    const a = track('a.mp3');
    expect(is({ field: 'playlist', op: 'in', value: 'road' }, a)).toBe(true);
    expect(is({ field: 'playlist', op: 'notIn', value: 'road' }, a)).toBe(false);
    expect(is({ field: 'playlist', op: 'notIn', value: 'road' })).toBe(true);
  });

  it('match nothing for a playlist that is gone, either way', () => {
    expect(is({ field: 'playlist', op: 'in', value: 'gone' })).toBe(false);
    expect(is({ field: 'playlist', op: 'notIn', value: 'gone' })).toBe(false);
  });

  it('take all or any of the rules', () => {
    const rules: Rule[] = [
      { field: 'genre', op: 'is', value: 'jazz' },
      { field: 'year', op: 'is', value: 2000 },
    ];
    expect(matches(definition({ rules }), song, context)).toBe(false);
    expect(matches(definition({ rules, match: 'any' }), song, context)).toBe(true);
    expect(matches(definition({ match: 'any' }), song, context)).toBe(true);
  });

  it('are of the kind asked for, and still there', () => {
    const video = track('v.mp4');
    expect(matches(definition(), video, context)).toBe(false);
    expect(matches(definition({ kind: 'video' }), video, context)).toBe(true);
    expect(matches(definition({ kind: 'video' }), song, context)).toBe(false);
    expect(matches(definition({ kind: 'both' }), video, context)).toBe(true);
    expect(matches(definition({ kind: 'both' }), track('x.txt'), context)).toBe(false);
    expect(matches(definition(), track('.trash/a.mp3'), context)).toBe(false);
    expect(matches(definition(), track('a.mp3', {}, { deletedAt: '2026-12-01T00:00:00Z' }), context)).toBe(false);
    expect(matches(definition(), track('a.mp3', {}, { missingSince: '2026-12-01T00:00:00Z' }), context)).toBe(false);
  });
});

describe('order', () => {
  const x = track(
    'x.mp3',
    { title: 'B', artist: 'Zed', album: 'Two', track: '2/3', date: '2001' },
    { addedAt: '2026-01-02T00:00:00Z' },
    10,
  );
  const y = track(
    'y.mp3',
    { title: 'a', artist: 'abe', album: 'Two', track: '1/3', date: '1990' },
    { addedAt: '2026-01-03T00:00:00Z' },
    30,
  );
  const z = track('z.mp3', { title: 'C', artist: 'Abe', album: 'One', track: '10', disc: '1' }, { before: true });
  const order = (order: Definition['order'], desc = false) => sortTracks(definition({ order, desc }), [x, y, z]).map((t) => t.path[0]);

  it('sorts each way, with what is not known last', () => {
    expect(order('title')).toEqual(['y', 'x', 'z']);
    expect(order('title', true)).toEqual(['z', 'x', 'y']);
    expect(order('artist')).toEqual(['z', 'y', 'x']);
    expect(order('album')).toEqual(['z', 'y', 'x']);
    expect(order('album', true)).toEqual(['y', 'x', 'z']);
    expect(order('added')).toEqual(['x', 'y', 'z']);
    expect(order('added', true)).toEqual(['y', 'x', 'z']);
    expect(order('year', true)).toEqual(['x', 'y', 'z']);
    expect(order('length')).toEqual(['x', 'y', 'z']);
  });

  it('shuffles the same way for the same number, also when files come and go', () => {
    const many = Array.from({ length: 50 }, (_, i) => track(`t${i}.mp3`));
    const paths = (seed: number, list = many) => sortTracks(definition({ order: 'shuffle', seed }), list).map((t) => t.path);
    expect(paths(5)).toEqual(paths(5, [...many].reverse()));
    expect(paths(5)).not.toEqual(paths(6));
    expect(paths(5)).not.toEqual(many.map((t) => t.path));
    const fewer = many.slice(0, 40);
    expect(paths(5, fewer)).toEqual(paths(5).filter((p) => fewer.some((t) => t.path === p)));
  });

  it('keeps a compilation in track order, and albums of the same name apart', () => {
    const on = (path: string, artist: string, number: string) => track(path, { album: 'Hits', artist, track: number });
    const list = [on('va/1.mp3', 'Zed', '1'), on('va/2.mp3', 'Abe', '2'), on('other/1.mp3', 'Ana', '1')];
    expect(sortTracks(definition({ order: 'album' }), list).map((t) => t.path)).toEqual(['other/1.mp3', 'va/1.mp3', 'va/2.mp3']);
  });

  it('takes the first files up to the limit, and says how many matched', () => {
    expect(select(definition({ limit: 2 }), [x, y, z], context)).toEqual({ paths: ['y.mp3', 'x.mp3'], matched: 3 });
  });
});

describe('checking a definition', () => {
  const check = (rule: unknown, ordinary?: (id: string) => boolean) => parseDefinition({ ...definition(), rules: [rule] }, ordinary);

  it('keeps a good one, without what does not belong', () => {
    const rules = [
      { field: 'year', op: 'between', value: [2000, 1990] },
      { field: 'genre', op: 'is', value: ' Jazz ' },
    ];
    expect(parseDefinition({ ...definition(), rules, extra: 1 })).toEqual(
      definition({
        rules: [
          { field: 'year', op: 'between', value: [1990, 2000] },
          { field: 'genre', op: 'is', value: 'Jazz' },
        ],
      }),
    );
    expect(check({ field: 'bpm', op: 'empty', value: 3 })).toEqual(definition({ rules: [{ field: 'bpm', op: 'empty' }] }));
  });

  it.each([
    [null],
    [{ field: 'nope', op: 'is', value: 'x' }],
    [{ field: 'toString', op: 'is', value: 'x' }],
    [{ field: 'title', op: 'atLeast', value: 'x' }],
    [{ field: 'title', op: 'is', value: '   ' }],
    [{ field: 'title', op: 'is', value: 'x'.repeat(201) }],
    [{ field: 'year', op: 'is', value: '1999' }],
    [{ field: 'year', op: 'is', value: Number.NaN }],
    [{ field: 'year', op: 'between', value: [1] }],
    [{ field: 'added', op: 'inLast', value: 0 }],
    [{ field: 'added', op: 'before', value: '2026-02-30' }],
    [{ field: 'playlist', op: 'in', value: '../x' }],
  ])('refuses %j', (rule) => {
    expect(typeof check(rule)).toBe('string');
  });

  it('refuses a rule on a smart playlist', () => {
    const rule = { field: 'playlist', op: 'in', value: 'smart' };
    expect(check(rule, (id) => id !== 'smart')).toBe('Choose an ordinary playlist');
  });

  it('refuses what is wrong around the rules', () => {
    for (const over of [{ match: 'some' }, { kind: 'text' }, { order: 'random' }, { desc: 1 }, { limit: 0 }, { limit: 1001 }, { seed: -1 }])
      expect(typeof parseDefinition({ ...definition(), ...over })).toBe('string');
    expect(typeof parseDefinition({ ...definition(), rules: Array(21).fill({ field: 'bpm', op: 'empty' }) })).toBe('string');
    expect(typeof parseDefinition('x')).toBe('string');
  });
});

describe('likes and plays', () => {
  const played = (path: string, counts: Track['counts']): Track => ({ ...track(path), counts });
  const often = played('often.mp3', { likes: 2, dislikes: 1, plays: 5, playedAt: NOW - 3 * 86_400_000 });
  const once = played('once.mp3', { likes: 0, dislikes: 0, plays: 1, playedAt: NOW - 40 * 86_400_000 });
  const never = played('never.mp3', undefined);
  const all = [often, once, never];
  const names = (over: Partial<Definition>) => select(definition(over), all, context).paths;

  it('count none for a file nobody rated or heard', () => {
    expect(is({ field: 'plays', op: 'is', value: 0 }, never)).toBe(true);
    expect(is({ field: 'likes', op: 'atMost', value: 0 }, never)).toBe(true);
    expect(is({ field: 'likes', op: 'atLeast', value: 1 }, often)).toBe(true);
    expect(is({ field: 'dislikes', op: 'is', value: 1 }, often)).toBe(true);
    expect(is({ field: 'plays', op: 'between', value: [1, 4] }, once)).toBe(true);
  });

  it('take never played as not played lately, and as nothing else', () => {
    expect(names({ rules: [{ field: 'played', op: 'notInLast', value: 30 }] })).toEqual(['never.mp3', 'once.mp3']);
    expect(names({ rules: [{ field: 'played', op: 'inLast', value: 30 }] })).toEqual(['often.mp3']);
    expect(names({ rules: [{ field: 'played', op: 'empty' }] })).toEqual(['never.mp3']);
    expect(names({ rules: [{ field: 'played', op: 'before', value: '2026-12-01' }] })).toEqual(['once.mp3']);
  });

  it('order by them', () => {
    expect(names({ order: 'plays', desc: true })).toEqual(['often.mp3', 'once.mp3', 'never.mp3']);
    expect(names({ order: 'likes', desc: true })[0]).toBe('often.mp3');
    expect(names({ order: 'played', desc: false })).toEqual(['never.mp3', 'once.mp3', 'often.mp3']);
  });

  it('read in one line', () => {
    const one = (rules: Rule[]) => summarize(definition({ rules }));
    expect(one([{ field: 'plays', op: 'atMost', value: 2 }])).toBe('Times played at most 2');
    expect(one([{ field: 'played', op: 'notInLast', value: 14 }])).toBe('Not played in the last 14 days');
    expect(one([{ field: 'played', op: 'empty' }])).toBe('Never played');
  });
});

describe('the rules in one line', () => {
  const line = (rules: Rule[], over: Partial<Definition> = {}) => summarize(definition({ rules, ...over }), new Map([['road', 'Road']]));

  it('reads like a short description', () => {
    expect(
      line([
        { field: 'genre', op: 'is', value: 'Jazz' },
        { field: 'added', op: 'inLast', value: 30 },
      ]),
    ).toBe('Jazz, last 30 days');
    expect(
      line(
        [
          { field: 'year', op: 'between', value: [1990, 1999] },
          { field: 'bpm', op: 'atMost', value: 90 },
        ],
        { match: 'any' },
      ),
    ).toBe('Year 1990–1999 or BPM at most 90');
    expect(line([{ field: 'length', op: 'atLeast', value: 185 }])).toBe('Length at least 3:05');
    expect(line([{ field: 'playlist', op: 'notIn', value: 'road' }])).toBe('Not in Road');
    expect(line([{ field: 'playlist', op: 'in', value: 'gone' }])).toBe('In a deleted playlist');
    expect(line([{ field: 'artist', op: 'isNot', value: 'Ana' }], { kind: 'video' })).toBe('Videos: artist is not Ana');
    expect(line([{ field: 'online', op: 'notInLast', value: 1 }])).toBe('Not put online in the last day');
    expect(line([])).toBe('All music');
    expect(line([], { kind: 'both' })).toBe('Music and videos');
  });
});
