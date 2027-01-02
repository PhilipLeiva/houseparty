// A record of each live show, of what was heard in it and by how many: one JSON file per show in DATA_DIR/shows/. Host
// only, and about the show, never about who listened (audience.ts). stream.ts and party.ts say what happened; this never
// calls back into them. A failure to record is logged and ignored: it never touches the music. See docs/ANALYTICS.md.
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createAudience, type Arrival, type AudienceTotals, type Deed, type Session, type TrackAudience } from './audience.ts';
import type { Vote } from './ratings.ts';
import { saveJson } from './json.ts';

export type TrackEnd = 'finished' | 'skipped' | 'jumped' | 'failed' | 'show-ended';
export type ShowEnd = 'stopped' | 'replaced' | 'failed' | 'interrupted' | 'split';

/** What is said of a track when it is first heard. */
export interface HeardTrack {
  item: string;
  title: string;
  artist?: string;
  album?: string;
  label?: string;
  /** A listener asked for it. */
  request: boolean;
}

/** The numbers of its audience are missing in shows from before they were counted, and for a file that gave no sound. */
export interface ShowTrack extends HeardTrack, Partial<TrackAudience> {
  /** When it was first heard (ms since epoch). */
  at: number;
  /** Its length in seconds; 0 if not known. */
  length: number;
  /** Seconds it was on air. */
  heard: number;
  /** Missing while it is on. */
  end?: TrackEnd;
}

export type TroubleKind = 'encoder-lost' | 'encoder-stuck' | 'file-hung' | 'file-unplayable' | 'silence' | 'restarted';

export interface ShowRecord {
  v: 1;
  id: string;
  name: string;
  playlistId: string;
  startedAt: number;
  endedAt?: number;
  end?: ShowEnd;
  tracks: ShowTrack[];
  /** What went wrong with the stream; missing in shows where nothing did. */
  trouble?: { at: number; kind: TroubleKind }[];
  /** The audience; missing in shows from before it was counted. */
  totals?: AudienceTotals;
  /** Each stretch of listening. Deleted 30 days after the show; the totals and the numbers per track stay. */
  sessions?: Session[];
}

/** How often a file has been on air, and when last. */
export interface Plays {
  plays: number;
  playedAt: number;
}

const SAVE_EVERY = 30_000;
/** A show longer than this is cut into parts, so that a radio that runs for days still gives readable records. */
const PART_MS = 24 * 3600_000;
/** A stream that keeps failing must not fill the file. */
const TROUBLE_KEPT = 200;
/** Half of a track, or this long, counts as a play; so does its end, however short it is. */
const PLAYED_SECONDS = 240;
/** For a track whose length is not known. */
const PLAYED_UNKNOWN_SECONDS = 30;
/** How long it is kept when each listener came and went. The listener page says so too. */
export const SESSIONS_DAYS = 30;
const DAY_MS = 24 * 3600_000;
const ID = /^\d{8}-\d{6}-[0-9a-f]{6}$/;

export const counts = ({ heard, length, end }: ShowTrack): boolean =>
  end === 'finished' || (heard > 0 && heard >= (length > 0 ? Math.min(PLAYED_SECONDS, length / 2) : PLAYED_UNKNOWN_SECONDS));

const newId = (now: number) => {
  const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `${stamp}-${randomBytes(3).toString('hex')}`;
};

const isRecord = (raw: unknown): raw is ShowRecord => {
  const r = raw as Partial<ShowRecord> | null;
  return Boolean(r && r.v === 1 && typeof r.id === 'string' && ID.test(r.id) && Array.isArray(r.tracks));
};

/** `dir` empty keeps nothing on disk; plays are then counted until the app ends. */
export const createShows = (dir: string) => {
  let show: ShowRecord | undefined;
  /** When the track on now was heard again, and how much of it had been heard before that. */
  let on: { since: number; before: number } | undefined;
  let saved = 0;
  const plays = new Map<string, Plays>();
  const audience = createAudience();
  /** Counting people must never stop the music or the chat, whatever goes wrong in it. */
  let warned = 0;
  const safely = <T>(count: () => T): T | undefined => {
    try {
      return count();
    } catch (e) {
      if (Date.now() - warned < SAVE_EVERY) return undefined; // the beat comes four times a second
      warned = Date.now();
      console.error('Could not count the audience:', (e as Error).message);
      return undefined;
    }
  };

  const fileOf = (id: string) => join(dir, `${id}.json`);
  const count = (track: ShowTrack) => {
    if (!counts(track)) return;
    const before = plays.get(track.item);
    plays.set(track.item, { plays: (before?.plays ?? 0) + 1, playedAt: Math.max(before?.playedAt ?? 0, track.at) });
  };

  /** A show with nothing heard in it leaves no file. */
  const save = (record: ShowRecord) => {
    saved = Date.now();
    if (!dir || !record.tracks.length) return;
    try {
      saveJson(fileOf(record.id), record);
    } catch (e) {
      console.error('Could not save the record of the show:', (e as Error).message);
    }
  };

  const read = (id: string): ShowRecord | undefined => {
    try {
      const raw: unknown = JSON.parse(readFileSync(fileOf(id), 'utf8'));
      return isRecord(raw) ? raw : undefined;
    } catch (e) {
      console.error(`The record of show ${id} cannot be read:`, (e as Error).message);
      return undefined;
    }
  };

  /** The ids of the recorded shows, oldest first. */
  const ids = (): string[] => {
    try {
      if (!dir || !existsSync(dir)) return [];
      return readdirSync(dir)
        .filter((name) => name.endsWith('.json') && ID.test(name.slice(0, -5)))
        .map((name) => name.slice(0, -5))
        .sort();
    } catch (e) {
      console.error('The records of shows cannot be read:', (e as Error).message);
      return [];
    }
  };

  /** How long the track on now has been on air, then what ended it. */
  const hear = (now: number) => {
    const track = show?.tracks.at(-1);
    if (!track || !on || track.end) return;
    const heard = on.before + Math.max(0, now - on.since) / 1000;
    track.heard = Math.round(track.length > 0 ? Math.min(heard, track.length) : heard);
  };
  const closeTrack = (end: TrackEnd, now: number) => {
    const track = show?.tracks.at(-1);
    if (!track || track.end) return;
    hear(now);
    track.end = end;
    on = undefined;
    count(track);
  };

  const end = (why: ShowEnd, trackEnd: TrackEnd = 'show-ended', now = Date.now()) => {
    if (!show) return;
    const record = show;
    closeTrack(trackEnd, now);
    record.end = why;
    record.endedAt = now;
    safely(() => {
      if (why !== 'split') audience.cutOff(now); // the app ends the show: nobody has left
      audience.write(record, now);
      if (why !== 'split') audience.begin(); // who they were is no longer needed
    });
    save(record);
    show = undefined;
  };

  const begin = (name: string, playlistId: string, newAudience = audience.begin): string => {
    const now = Date.now();
    show = { v: 1, id: newId(now), name, playlistId, startedAt: now, tracks: [] };
    saved = now;
    safely(newAudience);
    return show.id;
  };

  /** Forget when each listener came and went, once that is long enough ago. */
  const tidy = () => {
    const old = Date.now() - SESSIONS_DAYS * DAY_MS;
    for (const id of ids()) {
      // The name tells when it began: most need no reading.
      const [, y, m, d] = /^(\d{4})(\d{2})(\d{2})/.exec(id)!;
      if (id === show?.id || Date.UTC(Number(y), Number(m) - 1, Number(d)) > old) continue;
      const record = read(id);
      if (!record?.sessions || !record.end || (record.endedAt ?? record.startedAt) > old) continue;
      delete record.sessions;
      save(record);
    }
  };

  return {
    begin: (name: string, playlistId: string) => begin(name, playlistId),
    end: (why: ShowEnd, trackEnd?: TrackEnd) => end(why, trackEnd),
    /** Go on with the record of a show that a restart interrupted. False if there is none. */
    resume: (id: string | undefined): boolean => {
      const record = id && dir && ID.test(id) && existsSync(fileOf(id)) ? read(id) : undefined;
      if (!record || record.end) return false;
      show = record;
      on = undefined;
      saved = Date.now();
      safely(() => audience.restore(record, saved));
      return true;
    },
    /** A track is being heard for the first time; the one before it is over, for the reason given. */
    heard: (track: HeardTrack, before: TrackEnd = 'finished') => {
      if (!show) return;
      const now = Date.now();
      const last = show.tracks.at(-1);
      // The same file, gone on with after a restart: one track, heard in two goes.
      if (last && !last.end && !on && last.item === track.item) {
        on = { since: now, before: last.heard };
        return;
      }
      closeTrack(on ? before : 'show-ended', now);
      show.tracks.push({ ...track, at: now, length: 0, heard: 0 });
      on = { since: now, before: 0 };
      const began = show.tracks.at(-1)!;
      safely(() => audience.began(began));
    },
    /** The length of the track on now, once it is known. */
    length: (item: string, seconds: number) => {
      const track = show?.tracks.at(-1);
      if (track?.item === item && !track.end) track.length = Math.round(seconds);
    },
    /** A file that gave no sound. */
    failed: (track: HeardTrack) => {
      if (!show) return;
      const entry: ShowTrack = { ...track, at: Date.now(), length: 0, heard: 0, end: 'failed' };
      // Before the one on now, which stays the last: it may still be heard out of what was sent ahead.
      show.tracks.splice(on ? show.tracks.length - 1 : show.tracks.length, 0, entry);
    },
    /** Something went wrong with the stream. Saved with the next save of the show. */
    trouble: (kind: TroubleKind) => {
      if (!show || (show.trouble?.length ?? 0) >= TROUBLE_KEPT) return;
      (show.trouble ??= []).push({ at: Date.now(), kind });
    },
    /** Every recorded show, the one on as it is now. */
    all: (): ShowRecord[] => {
      const record = show;
      if (record) safely(() => audience.write(record, Date.now()));
      const onDisk = ids()
        .filter((id) => id !== show?.id)
        .map(read);
      return [...onDisk.filter((record) => record !== undefined), ...(show ? [show] : [])];
    },
    /** Called often while a show is on: saves now and then. Gives the id of a new part when a long show is cut. */
    beat: (): string | undefined => {
      if (!show) return undefined;
      const now = Date.now();
      safely(() => audience.beat(now));
      if (now - show.startedAt >= PART_MS) {
        const { name, playlistId } = show;
        const track = show.tracks.at(-1);
        end('split', 'show-ended', now);
        const id = begin(name, playlistId, () => audience.split(now)); // who is listening goes along
        // What is on goes on in the new part.
        if (track) {
          const { item, title, artist, album, label, request, length } = track;
          show!.tracks.push({ item, title, artist, album, label, request, length, at: now, heard: 0 });
          on = { since: now, before: 0 };
        }
        return id;
      }
      if (now - saved >= SAVE_EVERY) {
        const record = show;
        hear(now);
        safely(() => audience.write(record, now));
        save(show);
      }
      return undefined;
    },
    /** The app is closing and the show will go on: keep its record open. */
    suspend: () => {
      if (!show) return;
      const [record, now] = [show, Date.now()];
      hear(now);
      safely(() => {
        audience.write(record, now);
        audience.cutOff(now);
        audience.begin();
      });
      save(record);
      show = undefined;
      on = undefined;
    },
    /**
     * Count what is on disk. `going` is the show that may be resumed: any other that has no end was cut off by a crash,
     * and is closed now.
     */
    load: (going?: string) => {
      plays.clear();
      for (const id of ids()) {
        const record = read(id);
        if (!record) continue;
        if (!record.end && id !== going) {
          const last = record.tracks.at(-1);
          if (last && !last.end) last.end = 'show-ended';
          record.end = 'interrupted';
          record.endedAt = last ? last.at + last.heard * 1000 : record.startedAt;
          for (const session of record.sessions ?? []) delete session.open;
          save(record);
        }
        for (const track of record.tracks) if (track.end) count(track);
      }
      tidy();
    },
    tidy,
    /** Somebody opened the audio. Call the answer when it closes, and say if the app closed it. */
    listen: (arrival: Arrival): ((byUs: boolean) => void) => {
      const left = safely(() => audience.connect(arrival));
      return (byUs) => safely(() => left?.(byUs));
    },
    /** A page tells which person it belongs to, and whether they want to be counted. */
    link: (visit: string, key: string, out: boolean) => void safely(() => audience.link(visit, key, out)),
    /** The link was replaced: everybody is cut off. */
    cutOff: () => void safely(() => audience.cutOff(Date.now())),
    turnedAway: (visit: string | undefined, out: boolean) => void (show && safely(() => audience.turnedAway(visit, out))),
    /** A listener asked for a song, wrote or reacted. Counted, without what it was. */
    did: (key: string, deed: Deed) => void (show && safely(() => audience.did(key, deed))),
    /** A listener liked or disliked a track, or took that back (0). */
    rated: (key: string, item: string, vote: Vote | 0) => {
      const track = show?.tracks.filter((t) => t.item === item && t.end !== 'failed').at(-1);
      if (show) safely(() => audience.rated(key, item, vote, track));
    },
    /** How often each file has been on air, by its path. */
    plays: (): ReadonlyMap<string, Plays> => plays,
  };
};

export type Shows = ReturnType<typeof createShows>;
