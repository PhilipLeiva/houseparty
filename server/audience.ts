// Who listened to the show on air, as numbers: how many came, stayed and left, and during which track. shows.ts writes
// them into the record of the show. What tells people apart (the key and the visit number of a page) stays in memory and
// is never written down; neither are names or addresses. Whoever asks to be left out is not kept at all.
// Definitions and reasons in docs/ANALYTICS.md.
import type { ShowRecord, ShowTrack } from './shows.ts';
import type { Vote } from './ratings.ts';

/** A gap shorter than this is a reconnect, not a departure. */
const REJOIN = 120_000;
/** Less than this in total is not a session. */
const SESSION_MIN = 10_000;
/** A gap this short is not heard: the player has that much in hand. */
const BRIDGE = 10_000;
/** Took data this recently: still listening. */
const STEADY = 3000;
/** Whoever waited for the show needs a moment to connect: they were there when its first track began. */
const ARRIVING = 10_000;
/** A link that is being abused must not fill the memory or the file. */
const PEOPLE_MAX = 1000;
const PRUNE_EVERY = 30_000;
const PIECES_MAX = 500;
const LINKS_MAX = 1000;

/** A listener's stretch of listening, as it is kept for 30 days. */
export interface Session {
  /** Counted anew in every show: it says nothing about who it is. */
  who: number;
  from: number;
  to: number;
  /** The quality levels heard, in kbps. */
  levels: number[];
  /** False for another player, such as VLC. Its reconnects cannot be told from new listeners. */
  page: boolean;
  /** The listener's own page says that it has listened to an earlier show. */
  returning: boolean;
  /** Gaps within it that were too short to be a departure. */
  away?: [number, number][];
  /** Ended by the app (a restart, a new link, a lost stream), not by the listener. */
  cut?: true;
  /** Still listening when this was saved. */
  open?: true;
}

/** Listeners of one track. Always `start + joined - left` = those there at its end and those the app cut off. */
export interface TrackAudience {
  start: number;
  stayed: number;
  joined: number;
  left: number;
  peak: number;
  /** Listening time of everybody together. */
  seconds: number;
  /** Likes and dislikes given during this show. */
  up: number;
  down: number;
}

/** Everything but the first and the last two is about listeners with a page. */
export interface AudienceTotals {
  listeners: number;
  peak: number;
  seconds: number;
  requests: number;
  messages: number;
  reactions: number;
  /** Listeners refused because the stream was full, each counted once. */
  turnedAway: number;
  /** Connections of other players, and their listening time. */
  others: number;
  otherSeconds: number;
}

export type Deed = 'requests' | 'messages' | 'reactions';

/** What an audio connection says about itself. */
export interface Arrival {
  /** The visit number of the page; missing for other players. */
  visit?: string;
  /** Asked to be left out. */
  out: boolean;
  returning: boolean;
  /** kbps */
  level: number;
  /** Bytes the listener has taken so far. */
  taken: () => number;
}

interface Connection extends Arrival {
  id: string;
  before: number;
}

/** A stretch without gaps worth mentioning. */
interface Piece {
  from: number;
  to: number;
  cut?: true;
}

interface Person {
  page: boolean;
  returning?: boolean;
  levels: Set<number>;
  pieces: Piece[];
  did: Record<Deed, number>;
  /** By file, with the play of it that the choice counts for once there is one. */
  votes: Map<string, { vote: Vote; track?: ShowTrack }>;
}

interface Stretch extends Piece {
  away: [number, number][];
}

const newPerson = (page: boolean): Person => ({
  ...{ page, levels: new Set(), pieces: [] },
  ...{ did: { requests: 0, messages: 0, reactions: 0 }, votes: new Map() },
});

const length = ({ from, to, away }: Stretch) => away.reduce((ms, [a, b]) => ms - (b - a), to - from);
const overlap = (from: number, to: number, a: number, b: number) => Math.max(0, Math.min(to, b) - Math.max(from, a));

/** The pieces joined into sessions, without those too short to count. */
const sessionsOf = ({ pieces }: Person): Stretch[] => {
  const out: Stretch[] = [];
  for (const { from, to, cut } of pieces) {
    const last = out.at(-1);
    if (last && from - last.to < REJOIN) {
      last.away.push([last.to, from]);
      last.to = to;
      last.cut = cut;
    } else out.push({ from, to, cut, away: [] });
  }
  return out.filter((s) => length(s) >= SESSION_MIN);
};

/** The pieces of one person seen as two until now. */
const union = (pieces: Piece[]): Piece[] => {
  const out: Piece[] = [];
  for (const piece of [...pieces].sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (!last || piece.from - last.to > BRIDGE) out.push({ ...piece });
    else if (piece.to >= last.to) Object.assign(last, { to: piece.to, cut: piece.cut });
  }
  return out;
};

/** The most at the same time. */
const peakOf = (stretches: { from: number; to: number }[]): number => {
  const steps = stretches.flatMap(({ from, to }) => [[from, 1] as const, [to, -1] as const]);
  steps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let [now, most] = [0, 0];
  for (const [, step] of steps) most = Math.max(most, (now += step));
  return most;
};

const secondsIn = (people: Stretch[][], a = -Infinity, b = Infinity) => {
  const ms = people.flat().reduce((sum, s) => {
    const gaps = s.away.reduce((gone, [from, to]) => gone + overlap(from, to, a, b), 0);
    return sum + overlap(s.from, s.to, a, b) - gaps;
  }, 0);
  return Math.round(ms / 1000);
};

/** What happened to the audience between `a` and `b`. */
const during = (people: Stretch[][], a: number, b: number, arriving: number): Omit<TrackAudience, 'up' | 'down'> => {
  const out = { start: 0, stayed: 0, joined: 0, left: 0, peak: 0, seconds: secondsIn(people, a, b) };
  const there = people.map((sessions) => sessions.filter((s) => s.from < b && s.to > a)).filter((sessions) => sessions.length);
  for (const sessions of there) {
    const atStart = sessions[0].from <= a + arriving;
    const last = sessions.at(-1)!;
    const atEnd = last.to >= b;
    if (atStart) out.start++;
    else out.joined++;
    if (atStart && atEnd) out.stayed++;
    if (!atEnd && !last.cut) out.left++;
  }
  out.peak = peakOf(there.flat().map((s) => ({ from: Math.max(s.from, a), to: Math.min(s.to, b) })));
  return out;
};

const shuffle = <T>(list: T[]): T[] =>
  list
    .map((value) => ({ value, at: Math.random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ value }) => value);

const trim = (map: Map<string, unknown>, most: number) => {
  while (map.size > most) map.delete(map.keys().next().value!);
};

export const createAudience = () => {
  /** Which person a page belongs to. Two tabs are two visits of one person. */
  const links = new Map<string, { key: string; out: boolean }>();
  const connections = new Set<Connection>();
  let counter = 0;
  let pruned = 0;

  // ---- of the show on air ----
  let people = new Map<string, Person>();
  /** Visits refused because the stream was full. */
  let refused = new Map<string, true>();
  /** People from before a restart. Nothing on disk says who they were, so whoever comes back first is taken for one of them. */
  let waiting: Person[] = [];
  let waitUntil = 0;
  /** Numbers from before a restart that cannot be worked out again. */
  let base = { requests: 0, messages: 0, reactions: 0, turnedAway: 0 };
  let baseVotes = new Map<ShowTrack, { up: number; down: number }>();

  const begin = () => {
    people = new Map();
    refused = new Map();
    waiting = [];
    base = { requests: 0, messages: 0, reactions: 0, turnedAway: 0 };
    baseVotes = new Map();
  };

  const byKey = (key: string) => `key ${key}`;
  const idOf = ({ visit, id }: Pick<Connection, 'visit' | 'id'>) => {
    const key = visit && links.get(visit)?.key;
    return key ? byKey(key) : visit ? `visit ${visit}` : id;
  };

  const personAt = (id: string, page: boolean): Person | undefined => {
    const known = people.get(id);
    if (known) return known;
    if (people.size >= PEOPLE_MAX) {
      // Passing visitors make room for the next. Not looked for at every beat: with a full house there may be none.
      const now = Date.now();
      if (now - pruned < PRUNE_EVERY) return undefined;
      pruned = now;
      const live = new Set([...connections].map(idOf));
      for (const [other, p] of people)
        if (!live.has(other) && !p.votes.size && !Object.values(p.did).some(Boolean) && !sessionsOf(p).length) people.delete(other);
      if (people.size >= PEOPLE_MAX) return undefined;
    }
    const fresh = newPerson(page);
    people.set(id, fresh);
    return fresh;
  };

  /** This person is taking audio now. */
  const hear = (c: Connection, now: number) => {
    const person = personAt(idOf(c), Boolean(c.visit));
    if (!person) return;
    if (!person.pieces.length && now < waitUntil) {
      const i = waiting.findIndex((p) => p.page === person.page);
      if (i >= 0) {
        const [back] = waiting.splice(i, 1);
        for (const [id, p] of people) if (p === back) people.delete(id);
        Object.assign(person, { pieces: back.pieces, returning: back.returning, levels: back.levels });
      }
    }
    person.returning ??= c.returning;
    person.levels.add(c.level);
    const last = person.pieces.at(-1);
    if (last && (now - last.to <= BRIDGE || person.pieces.length >= PIECES_MAX)) {
      last.to = Math.max(last.to, now);
      last.cut = undefined;
    } else person.pieces.push({ from: now, to: now });
  };

  const lastPiece = (c: Connection) => (c.out ? undefined : people.get(idOf(c))?.pieces.at(-1));
  /** Data comes in lumps: whoever took some a moment ago is listening until now. */
  const settle = (now: number) => {
    for (const c of connections) {
      const last = lastPiece(c);
      if (last && now > last.to && now - last.to <= STEADY) last.to = now;
    }
  };

  const disconnect = (c: Connection, byUs: boolean) => {
    if (!connections.delete(c) || !byUs) return;
    const last = lastPiece(c);
    if (last) last.cut = true;
  };

  /** Called often while a show is on. */
  const beat = (now: number) => {
    for (const c of connections) {
      const taken = c.taken();
      if (taken > c.before && !c.out) hear(c, now);
      c.before = Math.max(c.before, taken);
    }
  };

  return {
    begin,
    beat,
    /** An audio connection was opened. Call the answer when it closes, and say if the app closed it. */
    connect: (arrival: Arrival): ((byUs: boolean) => void) => {
      const known = arrival.visit ? links.get(arrival.visit) : undefined;
      const c: Connection = { ...arrival, out: arrival.out || Boolean(known?.out), id: `other ${++counter}`, before: arrival.taken() };
      if (c.out && c.visit) {
        people.delete(idOf(c));
        for (const other of connections) if (idOf(other) === idOf(c)) other.out = true;
      }
      connections.add(c);
      return (byUs) => disconnect(c, byUs);
    },
    /** Everybody is cut off, by a new link or the end of the show. */
    cutOff: (now: number) => {
      beat(now);
      settle(now);
      for (const c of [...connections]) disconnect(c, true);
    },
    /** This page belongs to this person, who wants to be counted or left out: then all that is known of them goes. */
    link: (visit: string, key: string, out: boolean) => {
      links.delete(visit);
      links.set(visit, { key, out });
      trim(links, LINKS_MAX);
      for (const l of links.values()) if (l.key === key) l.out = out;
      for (const c of connections) if (c.visit && links.get(c.visit)?.key === key) c.out = out;
      const early = people.get(`visit ${visit}`); // the audio was faster
      people.delete(`visit ${visit}`);
      if (out) return void people.delete(byKey(key));
      if (!early) return;
      const person = personAt(byKey(key), true);
      if (!person) return;
      person.pieces = union([...person.pieces, ...early.pieces]);
      person.returning ??= early.returning;
      for (const level of early.levels) person.levels.add(level);
    },
    turnedAway: (visit: string | undefined, out: boolean) => {
      if (visit && !out && refused.size < PEOPLE_MAX) refused.set(visit, true);
    },
    did: (key: string, deed: Deed) => {
      const person = personAt(byKey(key), true);
      if (person) person.did[deed]++;
    },
    /** `track` is the last play of the file in this show, if there was one. */
    rated: (key: string, item: string, vote: Vote | 0, track: ShowTrack | undefined) => {
      const person = personAt(byKey(key), true);
      if (!person) return;
      if (vote) person.votes.set(item, { vote, track: person.votes.get(item)?.track ?? track });
      else person.votes.delete(item);
    },
    /** A track began: choices made while it was still coming up are for this play. */
    began: (track: ShowTrack) => {
      for (const { votes } of people.values()) {
        const choice = votes.get(track.item);
        if (choice) choice.track ??= track;
      }
    },
    /** A long show goes on in a new part: who is listening now goes along, in an order that tells nothing. */
    split: (now: number) => {
      const on = [...connections].flatMap((c) => {
        const person = c.out ? undefined : people.get(idOf(c));
        return person && person.pieces.at(-1)?.to === now ? [[idOf(c), person] as const] : [];
      });
      begin();
      for (const [id, { page, returning, levels }] of shuffle([...new Map(on)]))
        people.set(id, { ...newPerson(page), returning, levels: new Set(levels), pieces: [{ from: now, to: now }] });
    },
    /** Go on after a restart with what the record of the show says. */
    restore: ({ sessions, totals, tracks }: ShowRecord, now: number) => {
      begin();
      if (totals) {
        const { requests, messages, reactions, turnedAway } = totals;
        base = { requests, messages, reactions, turnedAway };
      }
      for (const track of tracks) if (track.up || track.down) baseVotes.set(track, { up: track.up ?? 0, down: track.down ?? 0 });
      waitUntil = now + REJOIN;
      for (const s of sessions ?? []) {
        const id = `before ${s.who}`;
        const person = people.get(id) ?? { ...newPerson(s.page), returning: s.returning };
        people.set(id, person);
        for (const level of s.levels) person.levels.add(level);
        let { from } = s;
        for (const [gone, back] of s.away ?? []) {
          person.pieces.push({ from, to: gone });
          from = back;
        }
        person.pieces.push({ from, to: s.to, ...((s.cut || s.open) && { cut: true }) });
        if (s.open) waiting.push(person);
      }
    },
    /** Put the numbers as they are now into the record. */
    write: (record: ShowRecord, now: number) => {
      beat(now);
      settle(now);
      const all = [...people.values()]
        .map((person) => ({ person, sessions: sessionsOf(person) }))
        .filter(({ sessions }) => sessions.length)
        .sort((a, b) => a.sessions[0].from - b.sessions[0].from);
      const listening = new Set([...connections].map((c) => lastPiece(c)?.to === now && people.get(idOf(c))));
      const pages = all.filter(({ person }) => person.page).map(({ sessions }) => sessions);
      const others = all.filter(({ person }) => !person.page).map(({ sessions }) => sessions);

      const votes = new Map<ShowTrack, { up: number; down: number }>([...baseVotes].map(([track, v]) => [track, { ...v }]));
      const did = { requests: base.requests, messages: base.messages, reactions: base.reactions };
      for (const person of people.values()) {
        for (const deed of Object.keys(did) as Deed[]) did[deed] += person.did[deed];
        for (const { vote, track } of person.votes.values()) {
          if (!track) continue;
          const sum = votes.get(track) ?? { up: 0, down: 0 };
          sum[vote === 1 ? 'up' : 'down']++;
          votes.set(track, sum);
        }
      }

      const heard = record.tracks.filter((t) => t.end !== 'failed' || t.heard > 0);
      heard.forEach((track, i) => {
        const to = heard[i + 1]?.at ?? record.endedAt ?? now;
        Object.assign(track, during(pages, track.at, to, i ? 0 : ARRIVING), votes.get(track) ?? { up: 0, down: 0 });
      });

      const turned = [...refused.keys()].filter((visit) => !links.get(visit)?.out).map((visit) => links.get(visit)?.key ?? visit);
      record.totals = {
        ...{ listeners: pages.length, peak: peakOf(pages.flat()), seconds: secondsIn(pages) },
        ...did,
        turnedAway: base.turnedAway + new Set(turned).size,
        ...{ others: others.length, otherSeconds: secondsIn(others) },
      };
      record.sessions = all.flatMap(({ person, sessions }, i) =>
        sessions.map((s, n): Session => ({
          ...{ who: i + 1, from: s.from, to: s.to, levels: [...person.levels].sort((a, b) => b - a) },
          ...{ page: person.page, returning: person.returning ?? false },
          ...(s.away.length && { away: s.away }),
          ...(s.cut && { cut: true }),
          ...(!record.end && n === sessions.length - 1 && listening.has(person) && { open: true }),
        })),
      );
    },
  };
};

export type Audience = ReturnType<typeof createAudience>;
