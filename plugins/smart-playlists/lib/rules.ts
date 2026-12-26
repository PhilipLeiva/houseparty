// The rules of a smart playlist: what they may say, which files they match, in what order, and how they read in one
// line. Pure: no DOM and no Node, so the server and the page share it. See "Rules" in docs/SMART_PLAYLISTS.md.
import type { FileRecord } from '../../../lib/library.ts';
import { mediaType } from '../../../lib/media.ts';
import { PLAYLIST_ITEMS_MAX, trackName } from '../../../lib/playlists.ts';
import { fold } from '../../../lib/search.ts';
import type { Tags } from '../../../lib/tags.ts';

export const RULES_MAX = 20;
export const VALUE_MAX = 200;
export const DAYS_MAX = 36_500;
export const LIMIT_DEFAULT = 100;
const NUMBER_MAX = 10_000_000;
const DAY_MS = 86_400_000;

/** What each field is called, in the middle of a sentence. */
export const TEXT_FIELDS = {
  title: 'title',
  artist: 'artist',
  album: 'album',
  album_artist: 'album artist',
  genre: 'genre',
  composer: 'composer',
  label: 'label',
  grouping: 'grouping',
  comment: 'comment',
  folder: 'folder',
  channel: 'channel',
  site: 'site',
  source_playlist: 'downloaded from playlist',
} as const;
/** `length` is in seconds. */
export const NUMBER_FIELDS = {
  year: 'year',
  bpm: 'BPM',
  length: 'length',
  likes: 'likes',
  dislikes: 'dislikes',
  plays: 'times played',
} as const;
export const DATE_FIELDS = { added: 'added', online: 'put online', edited: 'edited', played: 'played' } as const;
/** Always known: a file nobody rated or played has none. */
export const COUNT_FIELDS: readonly string[] = ['likes', 'dislikes', 'plays'];

export const TEXT_OPS = ['is', 'isNot', 'contains', 'notContains', 'empty', 'notEmpty'] as const;
export const NUMBER_OPS = ['is', 'atLeast', 'atMost', 'between', 'empty'] as const;
export const DATE_OPS = ['inLast', 'notInLast', 'before', 'after', 'empty'] as const;
export const PLAYLIST_OPS = ['in', 'notIn'] as const;

export const ORDERS = ['added', 'title', 'artist', 'album', 'year', 'length', 'plays', 'likes', 'played', 'shuffle'] as const;
export const KINDS = ['audio', 'video', 'both'] as const;

export type TextField = keyof typeof TEXT_FIELDS;
export type NumberField = keyof typeof NUMBER_FIELDS;
export type DateField = keyof typeof DATE_FIELDS;

// Each comparison has a member of its own, so that testing `op` narrows the type of `value`.
type Op<O extends string, V> = O extends string ? { op: O; value: V } : never;
type Bare<O extends string> = O extends string ? { op: O } : never;

export type TextRule = { field: TextField } & (Op<'is' | 'isNot' | 'contains' | 'notContains', string> | Bare<'empty' | 'notEmpty'>);
export type NumberRule = { field: NumberField } & (
  Op<'is' | 'atLeast' | 'atMost', number> | Op<'between', [number, number]> | Bare<'empty'>
);
/** `inLast` counts days; `before` and `after` take a day as YYYY-MM-DD (UTC), which itself is neither. */
export type DateRule = { field: DateField } & (Op<'inLast' | 'notInLast', number> | Op<'before' | 'after', string> | Bare<'empty'>);
/** `value` is the id of an ordinary playlist. */
export type PlaylistRule = { field: 'playlist'; op: 'in' | 'notIn'; value: string };
export type Rule = TextRule | NumberRule | DateRule | PlaylistRule;

export interface Definition {
  /** Without rules, every file of the kind matches. */
  rules: Rule[];
  match: 'all' | 'any';
  kind: (typeof KINDS)[number];
  order: (typeof ORDERS)[number];
  /** The other way round: newest, longest or Z first. A shuffle has no direction. */
  desc: boolean;
  /** The most files to take. */
  limit: number;
  /** What a shuffle is worked out from: the same number gives the same order. */
  seed: number;
}

/** A file in the library. Pass only files whose tags have been read: one still to be read would seem to have none. */
export interface Track {
  path: string;
  record?: FileRecord;
  tags?: Tags;
  /** Seconds. */
  duration?: number;
  /** How often it was on air and liked; missing if neither. */
  counts?: { likes: number; dislikes: number; plays: number; playedAt?: number };
}

export interface Context {
  /** The files of each ordinary playlist, by its id. */
  playlists: ReadonlyMap<string, ReadonlySet<string>>;
  /** The time it is (ms since epoch). */
  now: number;
}

// ---- checking ----

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);
const whole = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const amount = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= NUMBER_MAX;
const realDay = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const date = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(v);
};

/** The rule with only what belongs to it, or what is wrong with it. */
const parseRule = (raw: unknown, ordinary: (id: string) => boolean): Rule | string => {
  if (!isObject(raw)) return 'A rule is not valid';
  const { field, op, value } = raw;
  if (field === 'playlist') {
    if (!oneOf(PLAYLIST_OPS, op)) return 'A rule is not valid';
    if (typeof value !== 'string' || !/^[\w-]{1,64}$/.test(value) || !ordinary(value)) return 'Choose an ordinary playlist';
    return { field, op, value };
  }
  if (typeof field !== 'string') return 'A rule is not valid';
  if (Object.hasOwn(TEXT_FIELDS, field)) {
    const f = field as TextField;
    if (!oneOf(TEXT_OPS, op)) return 'A rule is not valid';
    if (op === 'empty' || op === 'notEmpty') return { field: f, op } as TextRule;
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) return `Give the ${TEXT_FIELDS[f]} rule a value`;
    if (text.length > VALUE_MAX) return `Use at most ${VALUE_MAX} characters in a rule`;
    return { field: f, op, value: text } as TextRule;
  }
  if (Object.hasOwn(NUMBER_FIELDS, field)) {
    const f = field as NumberField;
    const wrong = `Give the ${NUMBER_FIELDS[f]} rule a number`;
    if (!oneOf(NUMBER_OPS, op)) return 'A rule is not valid';
    if (op === 'empty') return { field: f, op };
    if (op !== 'between') return amount(value) ? { field: f, op, value } : wrong;
    if (!Array.isArray(value) || value.length !== 2 || !amount(value[0]) || !amount(value[1])) return wrong;
    // Either way round says the same.
    return { field: f, op, value: [Math.min(value[0], value[1]), Math.max(value[0], value[1])] };
  }
  if (Object.hasOwn(DATE_FIELDS, field)) {
    const f = field as DateField;
    if (!oneOf(DATE_OPS, op)) return 'A rule is not valid';
    if (op === 'empty') return { field: f, op };
    if (op === 'inLast' || op === 'notInLast')
      return whole(value, 1, DAYS_MAX) ? { field: f, op, value } : `Give a number of days from 1 to ${DAYS_MAX}`;
    return realDay(value) ? { field: f, op, value } : `Give the ${DATE_FIELDS[f]} rule a date`;
  }
  return 'A rule is not valid';
};

/**
 * A definition received from a page or read from disk, or what is wrong with it, in words for the user. `ordinary` says
 * whether a playlist rule may name a playlist: smart ones may not, so that two cannot depend on each other.
 */
export const parseDefinition = (raw: unknown, ordinary: (id: string) => boolean = () => true): Definition | string => {
  if (!isObject(raw) || !Array.isArray(raw.rules)) return 'The rules are not valid';
  const { match, kind, order, desc, limit, seed } = raw;
  if (match !== 'all' && match !== 'any') return 'The rules are not valid';
  if (!oneOf(KINDS, kind) || !oneOf(ORDERS, order) || typeof desc !== 'boolean') return 'The rules are not valid';
  if (!whole(limit, 1, PLAYLIST_ITEMS_MAX)) return `Take from 1 to ${PLAYLIST_ITEMS_MAX} files`;
  if (!whole(seed, 0, 0xffff_ffff)) return 'The rules are not valid';
  if (raw.rules.length > RULES_MAX) return `At most ${RULES_MAX} rules`;
  const rules: Rule[] = [];
  for (const one of raw.rules) {
    const rule = parseRule(one, ordinary);
    if (typeof rule === 'string') return rule;
    rules.push(rule);
  }
  return { rules, match, kind, order, desc, limit, seed };
};

// ---- matching ----

const tidy = (text: string) => fold(text).replace(/\s+/g, ' ').trim();

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** What the field says about the file: nothing, one value, or (genre) several. */
const textsOf = (field: TextField, { path, record, tags }: Track): string[] => {
  const value =
    field === 'folder'
      ? folderOf(path)
      : field === 'channel'
        ? record?.source?.channel
        : field === 'site'
          ? record?.source?.site
          : field === 'source_playlist'
            ? record?.source?.playlist
            : tags?.[field];
  const parts = field === 'genre' ? (value ?? '').split(/[;\0]/) : [value ?? ''];
  return parts.map(tidy).filter(Boolean);
};

/** The year of the music: its date tag, or the day of release a site told. Never the day it was put online. */
const yearOf = ({ record, tags }: Track): number | undefined => {
  for (const text of [tags?.date, record?.released]) {
    const year = /^\s*(\d{4})/.exec(text ?? '')?.[1] ?? /\b(?:19|20)\d\d\b/.exec(text ?? '')?.[0];
    if (year && Number(year) > 0) return Number(year);
  }
  return undefined;
};

const positive = (n: number | undefined): number | undefined => (n !== undefined && Number.isFinite(n) && n > 0 ? n : undefined);

const numberOf = (field: NumberField, track: Track): number | undefined => {
  if (field === 'year') return yearOf(track);
  if (field === 'likes' || field === 'dislikes' || field === 'plays') return track.counts?.[field] ?? 0;
  if (field === 'bpm') return positive(Number.parseFloat(track.tags?.bpm ?? ''));
  const seconds = positive(track.duration);
  return seconds === undefined ? undefined : Math.round(seconds);
};

/** As stored: a time, or just a day. */
const dateOf = (field: DateField, { record, counts }: Track): string | undefined => {
  if (field === 'played') return counts?.playedAt ? new Date(counts.playedAt).toISOString() : undefined;
  if (!record) return undefined;
  if (field === 'online') return record.uploadedAt ?? record.uploaded;
  if (field === 'edited') return record.editedAt;
  // A file from before the records has no date it was added: when it was first seen would make all of them look new.
  return record.downloadedAt ?? record.addedAt ?? (record.before ? undefined : record.firstSeenAt);
};

const matchesText = (rule: TextRule, track: Track): boolean => {
  const texts = textsOf(rule.field, track);
  if (rule.op === 'empty') return !texts.length;
  if (rule.op === 'notEmpty') return texts.length > 0;
  const wanted = tidy(rule.value);
  const whole = rule.op === 'is' || rule.op === 'isNot';
  const found = texts.some((text) => (whole ? text === wanted : text.includes(wanted)));
  return rule.op === 'is' || rule.op === 'contains' ? found : !found;
};

const matchesNumber = (rule: NumberRule, track: Track): boolean => {
  const n = numberOf(rule.field, track);
  if (rule.op === 'empty') return n === undefined;
  if (n === undefined) return false;
  if (rule.op === 'between') return n >= rule.value[0] && n <= rule.value[1];
  return rule.op === 'is' ? n === rule.value : rule.op === 'atLeast' ? n >= rule.value : n <= rule.value;
};

const matchesDate = (rule: DateRule, track: Track, now: number): boolean => {
  const date = dateOf(rule.field, track);
  const at = date ? Date.parse(date) : Number.NaN;
  if (rule.op === 'empty') return Number.isNaN(at);
  // Never played is certainly not played lately: that is what "not in the last" is mostly asked for.
  if (Number.isNaN(at)) return rule.field === 'played' && rule.op === 'notInLast';
  if (rule.op === 'inLast' || rule.op === 'notInLast') return at >= now - rule.value * DAY_MS === (rule.op === 'inLast');
  const day = new Date(at).toISOString().slice(0, 10);
  return rule.op === 'before' ? day < rule.value : day > rule.value;
};

const matchesRule = (rule: Rule, track: Track, { playlists, now }: Context): boolean => {
  if (rule.field === 'playlist') {
    const files = playlists.get(rule.value);
    // A playlist that is gone says nothing: "not in" it would otherwise take the whole library.
    return files !== undefined && files.has(track.path) === (rule.op === 'in');
  }
  if (Object.hasOwn(NUMBER_FIELDS, rule.field)) return matchesNumber(rule as NumberRule, track);
  if (Object.hasOwn(DATE_FIELDS, rule.field)) return matchesDate(rule as DateRule, track, now);
  return matchesText(rule as TextRule, track);
};

/** Whether the file belongs: of the kind asked for, still there, and matching all or any of the rules. */
export const matches = ({ rules, match, kind }: Definition, track: Track, context: Context): boolean => {
  const type = mediaType(track.path);
  if (!type || (kind !== 'both' && !type.startsWith(`${kind}/`))) return false;
  if (track.path.startsWith('.trash/') || track.record?.deletedAt || track.record?.missingSince) return false;
  if (!rules.length) return true;
  const one = (rule: Rule) => matchesRule(rule, track, context);
  return match === 'all' ? rules.every(one) : rules.some(one);
};

// ---- ordering ----

const collator = new Intl.Collator('und', { numeric: true, sensitivity: 'base' });

type Key = string | number | undefined;

/** What is not known comes last, whichever way round. */
const compare = (a: Key, b: Key, desc: boolean): number => {
  if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? 1 : -1;
  const by = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
  return desc ? -by : by;
};

const titleOf = (track: Track): string => track.tags?.title?.trim() || trackName(track.path);
const word = (value: string | undefined): string | undefined => value?.trim() || undefined;
/** "3/12" is 3. */
const place = (value: string | undefined): number | undefined => positive(Number.parseInt(value ?? '', 10));

/** What a file is ordered by, first key first. Only the first ones, the order asked for, turn round with `desc`. */
const keys = (order: Exclude<Definition['order'], 'shuffle'>, track: Track): { main: Key[]; then: Key[] } => {
  const { tags } = track;
  const inAlbum = [place(tags?.disc), place(tags?.track)];
  if (order === 'added') {
    const date = dateOf('added', track);
    return { main: [date ? Date.parse(date) : undefined], then: [] };
  }
  if (order === 'title') return { main: [titleOf(track)], then: [word(tags?.artist)] };
  if (order === 'artist') return { main: [word(tags?.artist)], then: [word(tags?.album), ...inAlbum] };
  // Two artists may have albums of the same name: their album artist or folder keeps them apart. Not the track's artist,
  // which differs from track to track on a compilation.
  if (order === 'album') return { main: [word(tags?.album)], then: [word(tags?.album_artist) ?? folderOf(track.path), ...inAlbum] };
  // Never played is the longest ago of all.
  if (order === 'played') return { main: [track.counts?.playedAt ?? 0], then: [] };
  return { main: [order === 'year' ? yearOf(track) : numberOf(order, track)], then: [] };
};

/** A number for a file that looks random, and is the same every time for the same seed (FNV-1a, then mixed). */
const draw = (seed: number, path: string): number => {
  let h = 0x811c9dc5 ^ seed;
  for (let i = 0; i < path.length; i++) h = Math.imul(h ^ path.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A new list in the order asked for. Ties go by title, then path, so the same files always come out the same. */
export const sortTracks = ({ order, desc, seed }: Definition, tracks: readonly Track[]): Track[] => {
  // Files keep their places relative to each other when others come or go.
  if (order === 'shuffle') return [...tracks].sort((a, b) => draw(seed, a.path) - draw(seed, b.path) || byPath(a.path, b.path));
  return tracks
    .map((track) => ({ track, title: titleOf(track), ...keys(order, track) }))
    .sort((a, b) => {
      for (let i = 0; i < a.main.length; i++) {
        const by = compare(a.main[i], b.main[i], desc);
        if (by) return by;
      }
      for (let i = 0; i < a.then.length; i++) {
        const by = compare(a.then[i], b.then[i], false);
        if (by) return by;
      }
      return collator.compare(a.title, b.title) || byPath(a.track.path, b.track.path);
    })
    .map(({ track }) => track);
};

/** What the playlist holds: the files that match, in order, up to the limit. `matched` counts those left out too. */
export const select = (definition: Definition, tracks: readonly Track[], context: Context): { paths: string[]; matched: number } => {
  const found = tracks.filter((track) => matches(definition, track, context));
  return {
    paths: sortTracks(definition, found)
      .slice(0, definition.limit)
      .map((t) => t.path),
    matched: found.length,
  };
};

// ---- the rules in one line ----

const minutes = (seconds: number) => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
const days = (n: number) => (n === 1 ? 'day' : `${n} days`);

const TEXT_WORDS = { is: 'is', contains: 'contains', notContains: 'does not contain', empty: 'is empty', notEmpty: 'is not empty' };

const describeText = (rule: TextRule): string => {
  const name = TEXT_FIELDS[rule.field];
  if (rule.op === 'empty' || rule.op === 'notEmpty') return `${name} ${TEXT_WORDS[rule.op]}`;
  // A genre says what it is by itself.
  if (rule.field === 'genre' && rule.op === 'is') return rule.value;
  if (rule.field === 'genre' && rule.op === 'isNot') return `not ${rule.value}`;
  return `${name} ${rule.op === 'isNot' ? 'is not' : TEXT_WORDS[rule.op]} ${rule.value}`;
};

const describeNumber = (rule: NumberRule): string => {
  const name = NUMBER_FIELDS[rule.field];
  if (rule.op === 'empty') return `${name} is empty`;
  const show = (n: number) => (rule.field === 'length' ? minutes(n) : String(n));
  if (rule.op === 'between') return `${name} ${show(rule.value[0])}–${show(rule.value[1])}`;
  const how = rule.op === 'is' ? '' : rule.op === 'atLeast' ? 'at least ' : 'at most ';
  return `${name} ${how}${show(rule.value)}`;
};

const describeDate = (rule: DateRule): string => {
  const name = DATE_FIELDS[rule.field];
  if (rule.op === 'empty') return rule.field === 'played' ? 'never played' : `${name} date is empty`;
  if (rule.op === 'before' || rule.op === 'after') return `${name} ${rule.op} ${rule.value}`;
  const span = `last ${days(rule.value)}`;
  if (rule.op === 'notInLast') return `not ${name} in the ${span}`;
  return rule.field === 'added' ? span : `${name} in the ${span}`;
};

/** The rules as one line, such as "Jazz, last 30 days". `names` are the playlists' names by id. */
export const summarize = ({ rules, match, kind }: Definition, names: ReadonlyMap<string, string> = new Map()): string => {
  const parts = rules.map((rule) => {
    if (rule.field === 'playlist') return `${rule.op === 'in' ? 'in' : 'not in'} ${names.get(rule.value) ?? 'a deleted playlist'}`;
    if (Object.hasOwn(NUMBER_FIELDS, rule.field)) return describeNumber(rule as NumberRule);
    if (Object.hasOwn(DATE_FIELDS, rule.field)) return describeDate(rule as DateRule);
    return describeText(rule as TextRule);
  });
  const what = kind === 'audio' ? '' : kind === 'video' ? 'videos' : 'music and videos';
  const line = parts.join(match === 'all' ? ', ' : ' or ') || (what ? '' : 'all music');
  const out = [what, line].filter(Boolean).join(': ');
  return out.charAt(0).toUpperCase() + out.slice(1);
};
