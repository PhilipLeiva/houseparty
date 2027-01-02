// The picture of the live show. The sound leads: stream.ts says what sound went out, and the picture that belongs to it
// is sent to a second long-running ffmpeg, together with the same sound. That one writes pieces of 2 s (HLS, fMP4) into
// a folder; the list of them is kept here, so that the numbering goes on over encoders, shows and restarts.
// Nothing here is waited for by the sound, and nothing here throws into it. See docs/VIDEO.md.
import { spawn as spawnProcess, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Writable } from 'node:stream';
import { saveJson } from './json.ts';
import { yieldToStream } from './priority.ts';
import { MAX_PIXELS, pictureKind } from './thumb.ts';

const [WIDTH, HEIGHT, FPS] = [1280, 720, 30];
/** One raw picture, yuv420p. */
const FRAME_BYTES = (WIDTH * HEIGHT * 3) / 2;
/** The sound: 16-bit stereo, as stream.ts sends it. */
const RATE = 44100;
const SAMPLE = 4;
const BYTES_PER_SECOND = RATE * SAMPLE;
const PIECE_SECONDS = 2;
/** In the data folder. Not in the backups: what is in it comes and goes every 2 s. */
export const LIVE_DIR = 'live';
/** What the list promises at most. With 3 players stay 9 s behind the newest piece, which is how it was measured. */
const TARGET_SECONDS = 3;

/** Pieces in the list, and on disk: whoever has an older list may still ask for one that has just left it. */
const LISTED = 15;
const KEPT = 30;
/** Seconds of sound that are kept, to give a new encoder what the lost one had not finished. */
const SOUND_KEPT = 15;
/** An encoder that is this many seconds behind is no use. More than `SOUND_KEPT`, or each new one would be too late at once. */
const BEHIND_MAX = 25;
/** Pictures read ahead of a file: 1.4 MB each. */
const READ_AHEAD = 20;

// Times in ms.
const BEAT = 250;
/** How long a picture that is late is waited for. The sound is some 8 s ahead, so viewers do not notice. */
const PATIENCE = 1500;
/** An encoder that takes no picture for this long is stuck; a new one gets longer for its first. */
const STUCK = 3000;
const STUCK_AT_START = 10_000;
/** Tries in a row to get the encoder going again, waiting 0.5, 1, 2, 4, 8, 10, 10 ... s. */
const RESTARTS_MAX = 12;
const STEADY = 30_000;
/** How long the app waits for the last piece when it closes. Less than what index.ts gives the whole app. */
const FINISH = 2000;
/** With finished pieces this many seconds behind the sound, a restart goes on where the sound was: so much is not heard twice. */
const BACK_MAX = 12;

/** The parts in which a picture was read: joining them would cost a copy of 41 MB a second. */
type Frame = Buffer[];
const BLACK: Frame = [Buffer.concat([Buffer.alloc(WIDTH * HEIGHT, 16), Buffer.alloc((WIDTH * HEIGHT) / 2, 128)])];

/** Every shape is brought to one size, with bars, or the encoder would stop at a change of file. */
const FIT = [
  `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
  `pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2`,
  'setsar=1',
  'format=yuv420p',
].join(',');

export interface VideoOptions {
  ffmpeg: string;
  /** Where the pieces go. Everything in it belongs to this file, and is deleted when it is no longer needed. */
  folder: string;
  /** Whether a file has a moving picture, and how many seconds after its beginning its sound begins. */
  look: (file: string) => Promise<{ video: boolean; soundAt: number }>;
  /** The cover of a file without one. */
  artwork?: (file: string) => Promise<{ data: Buffer } | undefined>;
  /** For tests. */
  spawn?: typeof spawnProcess;
  /** How long a picture that is late is waited for, in ms. For tests. */
  patience?: number;
}

interface Piece {
  n: number;
  seconds: number;
  /** The encoder that made it: each has its own first file. */
  run: number;
  /** Does not join on to the one before. */
  breaks: boolean;
}

/** What outlives the app: numbers never go back, or a page that is still open gets lost for minutes. */
interface Kept {
  next: number;
  run: number;
  /** Breaks that have left the list. */
  breaks: number;
  pieces: Piece[];
  /** Where the last of them ends: after a restart the show goes on there. */
  left?: Place;
}

/** A place in a file of the show. */
export interface Place {
  /** Which play of which file, as named by the station. */
  key: string;
  /** Seconds into the file. */
  at: number;
}

/** The pictures of one file, by number, counted from its first sound. */
interface Picture {
  /** `ready` is false while the one asked for may still come; `frame` is then the best there is, if any. */
  at: (i: number) => { frame?: Frame; ready: boolean };
  /** The place in the file, so many bytes after its first sound. */
  place: (bytes: number) => Place;
  stop: () => void;
}

/** From byte `at` of the show on, `picture` belongs to the sound: there it is `offset` bytes after the file's first sound, or stands still at that. */
interface Mark {
  at: number;
  picture: Picture;
  offset: number;
  still?: boolean;
}

const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const isPlace = (p: Partial<Place> | undefined): p is Place => typeof p?.key === 'string' && Number.isFinite(p.at) && p.at! >= 0;

const readKept = (file: string): Kept => {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<Kept> | null;
    if (raw && whole(raw.next) && whole(raw.run) && whole(raw.breaks) && Array.isArray(raw.pieces)) {
      const pieces = raw.pieces.filter((p) => whole(p?.n) && whole(p.run) && p.n < raw.next! && typeof p.seconds === 'number');
      return { next: raw.next, run: raw.run, breaks: raw.breaks, pieces, ...(isPlace(raw.left) && { left: raw.left }) };
    }
  } catch {
    /* the first time, or not readable */
  }
  // One piece is made every 2 s, so a number taken from the clock is never below one that was used before.
  const next = Math.floor(Date.now() / 1000 / PIECE_SECONDS);
  return { next, run: next, breaks: 0, pieces: [] };
};

export const createVideo = (opts: VideoOptions) => {
  const { folder } = opts;
  const spawn = opts.spawn ?? spawnProcess;
  const patience = opts.patience ?? PATIENCE;
  const keptFile = join(folder, 'pieces.json');
  const kept = readKept(keptFile);

  let on = false;
  /** The app closes: the encoder gets what is still due, and then the end of it. */
  let closing = false;
  let beat: ReturnType<typeof setInterval> | undefined;
  /** Bytes of sound since the show began: the only clock. */
  let sent = 0;
  let marks: Mark[] = [];
  /** The file that was opened and has not been heard yet. */
  let coming: Picture | undefined;
  let recentSound: { at: number; data: Buffer }[] = [];
  /** What viewers saw last, for when there is nothing better. */
  let shown: Frame = BLACK;

  let encoder: ChildProcess | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let lost = 0;
  /** Its first picture belongs to this byte of the show, and its finished pieces reach to `done`. */
  let base = 0;
  let done = 0;
  let firstPiece = 0;
  /** Whether its next piece is its first. After a restart of the app the last encoder may have left one that is not. */
  let breaks = !kept.pieces.some((p) => p.run === kept.run);
  let startedAt = 0;
  /** Pictures given to it. */
  let n = 0;
  let full = false;
  let movedAt = 0;
  let waitingSince = 0;
  let later: ReturnType<typeof setTimeout> | undefined;
  /** This one was waited for in vain: not again until it has caught up. */
  let late: Picture | undefined;
  const counts = { frames: 0, repeated: 0, restarts: 0 };

  const report = (text: string) => console.error(`Stream video: ${text}`);
  let warned = 0;
  /** The sound must not hear of anything that goes wrong here. */
  const safely =
    <A extends unknown[]>(work: (...args: A) => void) =>
    (...args: A): void => {
      try {
        work(...args);
      } catch (e) {
        if (warned && performance.now() - warned < 30_000) return;
        warned = performance.now();
        report((e as Error).message);
      }
    };

  /** What belongs to this byte of the show. */
  const markAt = (byte: number) => marks.filter((m) => m.at <= byte).at(-1);
  /** A file that cannot be deleted now (Windows, while it is open) goes the next time. */
  const remove = (name: string) => {
    try {
      rmSync(join(folder, name), { force: true, recursive: true });
    } catch {
      /* the next time */
    }
  };
  /** A full disk must not keep the encoder from being started again: it is told by what the encoder says. */
  const remember = safely(() => saveJson(keptFile, kept));
  /** Nothing of the last show is listed any more. Only the numbers stay. */
  const dropPieces = () => {
    kept.breaks += kept.pieces.filter((p) => p.breaks).length;
    kept.pieces = [];
    kept.left = undefined;
  };
  /** Note where the finished pieces end. Before the first file is heard that is where it will begin. */
  const settle = () => {
    const mark = markAt(done) ?? marks[0];
    if (!mark) return;
    const since = mark.still ? 0 : Math.max(0, Math.min(done, sent) - mark.at);
    kept.left = mark.picture.place(mark.offset + since);
  };

  // ---- the picture of a file ----

  const openPicture = (file: string, from: number, key: string): Picture => {
    /** Raw sound has no times: its first byte is heard at `from`, or where the sound begins if that is later. */
    let start = from;
    let decoder: ChildProcess | undefined;
    let queue: { i: number; frame: Frame }[] = [];
    let last: { i: number; frame: Frame } | undefined;
    let [stopped, over, still] = [false, false, false];
    let parts: Frame = [];
    let missing = FRAME_BYTES;
    let count = 0;

    const read = (args: string[], input?: Buffer) => {
      const child = yieldToStream(
        spawn(opts.ffmpeg, ['-v', 'error', '-filter_threads', '1', '-threads', '4', ...args, '-f', 'rawvideo', 'pipe:1'], {
          stdio: [input ? 'pipe' : 'ignore', 'pipe', 'ignore'],
          shell: false,
        }),
      );
      decoder = child;
      child.on('error', () => {
        over = true;
      });
      child.on('close', () => {
        over = true;
      });
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(input);
      child.stdout!.on('data', (data: Buffer) => {
        for (let rest = data; rest.length;) {
          const part = rest.subarray(0, missing);
          parts.push(part);
          missing -= part.length;
          rest = rest.subarray(part.length);
          if (missing) continue;
          queue.push({ i: count++, frame: parts });
          parts = [];
          missing = FRAME_BYTES;
        }
        if (queue.length > READ_AHEAD) child.stdout!.pause();
      });
    };

    const begin = async () => {
      const { video, soundAt } = await opts.look(file);
      if (stopped) return;
      start = Math.max(from, soundAt);
      if (video) {
        const where = start ? ['-ss', start.toFixed(3)] : [];
        read([
          '-nostdin',
          '-protocol_whitelist',
          'file,pipe',
          ...where,
          '-i',
          file,
          '-map',
          '0:V:0',
          '-vf',
          `fps=${FPS}:start_time=0,${FIT}`,
        ]);
        return;
      }
      still = true;
      const art = await opts.artwork?.(file).catch(() => undefined);
      if (stopped) return;
      const kind = art && pictureKind(art.data);
      const limits = ['-protocol_whitelist', 'pipe', '-max_pixels', String(MAX_PIXELS)];
      if (kind) read([...limits, '-f', kind, '-i', 'pipe:0', '-vf', FIT, '-frames:v', '1'], art.data);
      else over = true;
    };
    begin().catch(() => {
      over = true;
    });

    return {
      at: (i) => {
        while (queue.length && queue[0].i <= i) last = queue.shift();
        if (queue.length <= READ_AHEAD / 2) decoder?.stdout?.resume();
        const ready = over || queue.length > 0 || (last !== undefined && (still || last.i >= i));
        // A file without any picture is black; one whose picture is only late is not.
        return { frame: last?.frame ?? (ready ? (queue[0]?.frame ?? BLACK) : undefined), ready };
      },
      place: (bytes) => ({ key, at: start + bytes / BYTES_PER_SECOND }),
      stop: () => {
        stopped = over = true;
        queue = [];
        decoder?.kill('SIGKILL');
        decoder?.stdout?.destroy();
      },
    };
  };

  /** Let go of what no encoder will ask for again. */
  const forget = () => {
    const oldest = sent - SOUND_KEPT * BYTES_PER_SECOND;
    while (recentSound.length && recentSound[0].at + recentSound[0].data.length <= oldest) recentSound.shift();
    const needed = encoder ? Math.min(oldest, done, base + (n / FPS) * BYTES_PER_SECOND) : oldest;
    while (marks.length > 1 && marks[1].at <= needed) {
      const { picture } = marks.shift()!;
      if (!marks.some((m) => m.picture === picture)) picture.stop();
    }
  };

  const dropPictures = () => {
    for (const { picture } of marks) picture.stop();
    coming?.stop();
    [marks, coming, late, shown] = [[], undefined, undefined, BLACK];
  };

  // ---- the encoder ----

  const filesOf = (pieces: Piece[]) => new Set(pieces.flatMap((p) => [`${p.n}.m4s`, `${p.run}.mp4`]));
  /** Delete everything that is not in use: old pieces, and what an encoder left half done. */
  const clean = () => {
    const used = filesOf(kept.pieces).add('pieces.json').add(`${kept.run}.mp4`).add(`${kept.run}.m3u8`);
    for (const name of readdirSync(folder)) if (!used.has(name)) remove(name);
  };

  /** Put the pieces that are finished into the list. */
  const collect = () => {
    const file = join(folder, `${kept.run}.m3u8`);
    if (!existsSync(file)) return;
    let found = 0;
    for (const [, seconds, name] of readFileSync(file, 'utf8').matchAll(/#EXTINF:([\d.]+),[^\n]*\n(\d+)\.m4s/g)) {
      if (Number(name) !== kept.next || kept.next < firstPiece) continue;
      kept.pieces.push({ n: kept.next, seconds: Number(seconds), run: kept.run, breaks });
      kept.next++;
      breaks = false;
      found += Number(seconds);
      done += Math.round(Number(seconds) * RATE) * SAMPLE;
    }
    if (!found) return;
    if (marks.length) settle();
    else if (kept.left) kept.left.at += found; // finished just before a crash, in the same file as far as is known
    const gone = kept.pieces.splice(0, Math.max(0, kept.pieces.length - KEPT));
    kept.breaks += gone.filter((p) => p.breaks).length;
    remember();
    const used = filesOf(kept.pieces);
    for (const name of filesOf(gone)) if (!used.has(name)) remove(name);
  };

  /** The encoder ended, or could not be started: try again, each time a little later. */
  const again = (why: string) => {
    counts.restarts++;
    lost = performance.now() - startedAt > STEADY ? 1 : lost + 1;
    if (lost > RESTARTS_MAX) {
      dropPictures();
      return report(`given up, the show goes on with sound only. ${why}`);
    }
    report(`the encoder ended, starting it again. ${why}`);
    retry = setTimeout(startEncoder, Math.min(500 * 2 ** (lost - 1), 10_000));
  };

  const startEncoder = () => {
    try {
      launch();
    } catch (e) {
      encoder = undefined;
      again((e as Error).message);
    }
  };

  const launch = () => {
    startedAt = performance.now();
    collect();
    kept.run++;
    remember();
    clean();
    // What the last one had not finished goes in again, or viewers would lose it from what they have in hand.
    base = done = Math.min(sent, Math.max(done, recentSound[0]?.at ?? sent));
    firstPiece = kept.next;
    breaks = true;
    n = 0;
    full = false;
    waitingSince = 0;
    movedAt = startedAt;
    const child = yieldToStream(
      spawn(
        opts.ffmpeg,
        [
          ...['-v', 'error', '-nostdin'],
          ...[
            '-thread_queue_size',
            '8',
            '-f',
            'rawvideo',
            '-pix_fmt',
            'yuv420p',
            '-s',
            `${WIDTH}x${HEIGHT}`,
            '-r',
            `${FPS}`,
            '-i',
            'pipe:3',
          ],
          ...['-thread_queue_size', '64', '-f', 's16le', '-ar', `${RATE}`, '-ac', '2', '-i', 'pipe:0'],
          // Without a limit it takes a thread, and holds back a picture, for every core.
          ...['-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '4'],
          ...['-b:v', '2500k', '-maxrate', '2500k', '-bufsize', '5000k'],
          // Key frames only where a piece begins, so that each has the same length.
          ...['-g', `${FPS * PIECE_SECONDS}`, '-keyint_min', `${FPS * PIECE_SECONDS}`, '-sc_threshold', '0'],
          ...['-c:a', 'aac', '-b:a', '128k'],
          ...['-f', 'hls', '-hls_time', `${PIECE_SECONDS}`, '-hls_list_size', '10', '-hls_flags', 'temp_file+independent_segments'],
          ...['-start_number', `${kept.next}`, '-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', `${kept.run}.mp4`],
          ...['-hls_segment_filename', '%d.m4s', `${kept.run}.m3u8`],
        ],
        { cwd: folder, stdio: ['pipe', 'ignore', 'pipe', 'pipe'], shell: false },
      ),
    );
    encoder = child;
    let log = '';
    child.stderr?.on('data', (d: Buffer) => (log = (log + d.toString()).slice(-2000)));
    for (const pipe of [child.stdin, child.stdio[3]]) pipe?.on('error', () => undefined); // reported by 'close'
    const gone = () => {
      if (encoder !== child || closing) return;
      encoder = undefined;
      clearTimeout(later);
      again(log.trim());
    };
    child.on('error', gone);
    child.on('close', gone);
    for (const { at, data } of recentSound) if (at + data.length > base) child.stdin?.write(data.subarray(Math.max(0, base - at)));
    feed();
  };

  /** Give the encoder the pictures that are due: as many as belong to the sound so far. */
  const feed = () => {
    const pipe = encoder?.stdio[3] as Writable | undefined;
    while (pipe && !full) {
      const due = ((sent - base) / BYTES_PER_SECOND) * FPS;
      // At the end a last picture for the rest of the sound, unless that is only a rounding error.
      if (n >= (closing ? Math.ceil(due - 0.01) : Math.floor(due))) {
        if (closing) pipe.end();
        return;
      }
      const at = base + (n / FPS) * BYTES_PER_SECOND;
      const mark = markAt(at + 1);
      let frame = shown;
      if (mark && !mark.still) {
        const { picture } = mark;
        const answer = picture.at(Math.round(((at - mark.at + mark.offset) / BYTES_PER_SECOND) * FPS));
        if (answer.ready) {
          if (late === picture) late = undefined;
        } else if (late !== picture && !closing) {
          waitingSince ||= performance.now();
          if (performance.now() - waitingSince > patience) late = picture;
          clearTimeout(later);
          later = setTimeout(safely(feed), 20);
          return;
        } else counts.repeated++;
        frame = answer.frame ?? shown;
      }
      waitingSince = 0;
      shown = frame;
      movedAt = performance.now();
      n++;
      counts.frames++;
      pipe.cork();
      for (const part of frame) pipe.write(part);
      pipe.uncork();
      if (!pipe.writableNeedDrain) continue;
      full = true;
      const child = encoder;
      pipe.once(
        'drain',
        safely(() => {
          if (child !== encoder) return;
          full = false;
          feed();
        }),
      );
    }
  };

  const lookAfter = () => {
    collect();
    feed();
    if (kept.left && sent - done > BACK_MAX * BYTES_PER_SECOND) {
      kept.left = undefined;
      remember();
    }
    if (!encoder) return;
    const first = n <= 1;
    const stuck = full && performance.now() - movedAt > (first ? STUCK_AT_START : STUCK);
    const behind = (sent - base) / BYTES_PER_SECOND - n / FPS > BEHIND_MAX;
    if (!stuck && !behind) return;
    report(stuck ? 'the encoder takes no more pictures' : 'the encoder is too slow');
    movedAt = performance.now();
    encoder.kill('SIGKILL');
  };

  const take = (data: Buffer) => {
    recentSound.push({ at: sent, data });
    sent += data.length;
    encoder?.stdin?.write(data);
    forget();
    feed();
  };

  /** Let the encoder finish its last piece, so that viewers miss nothing of what was sent. */
  const finish = (child: ChildProcess) =>
    new Promise<void>((ok) => {
      closing = true;
      const limit = setTimeout(ok, FINISH);
      child.once('close', () => {
        clearTimeout(limit);
        ok();
      });
      child.stdin?.end();
      feed();
    });

  /** Done at once, unless there is a last piece to wait for. */
  const end = async (keep: boolean) => {
    if (!on) return;
    on = false;
    clearInterval(beat);
    clearTimeout(retry);
    clearTimeout(later);
    if (keep && encoder) await finish(encoder);
    const child = encoder;
    encoder = undefined;
    closing = false;
    child?.kill('SIGKILL');
    collect();
    dropPictures();
    recentSound = [];
    if (keep) return;
    dropPieces();
    remember();
    clean();
  };

  const state = (): 'off' | 'starting' | 'good' | 'down' | 'given-up' => {
    if (!on) return 'off';
    if (!encoder) return lost > RESTARTS_MAX ? 'given-up' : 'down';
    return kept.pieces.at(-1)?.run === kept.run ? 'good' : 'starting';
  };

  const failed = safely((e: unknown) => {
    throw e;
  });

  return {
    /** After a restart: where the pieces from before end, if the show can go on there. To be asked before `begin`. */
    left: (): Place | undefined => {
      if (!on) safely(collect)();
      return kept.left;
    },
    /** A show begins. `goesOn`: after a restart of the app, so the pieces from before stay in the list. */
    begin: safely((goesOn: boolean) => {
      if (closing) return; // the app is on its way out
      end(false).catch(failed);
      mkdirSync(folder, { recursive: true });
      collect(); // what was finished just before a crash, or after the last show: now, or it would be taken for a piece of this one
      if (!goesOn) dropPieces();
      // The numbers in the list have no gaps, so only what follows the last missing piece can stay.
      const there = (p: Piece) => existsSync(join(folder, `${p.n}.m4s`)) && existsSync(join(folder, `${p.run}.mp4`));
      const gone = kept.pieces.splice(0, kept.pieces.map(there).lastIndexOf(false) + 1);
      kept.breaks += gone.filter((p) => p.breaks).length;
      on = true;
      [sent, done, lost] = [0, 0, 0];
      beat = setInterval(safely(lookAfter), BEAT);
      startEncoder();
    }),
    /** This file is next, played from `from` seconds on. It is seen once its first sound is sent. `key` names this play of it, for `left`. */
    open: safely((file: string, from: number, key: string) => {
      if (!on || lost > RESTARTS_MAX) return;
      coming?.stop(); // that one never sounded
      coming = openPicture(file, from, key);
    }),
    /** Sound that was sent. `begins`: the first of the file opened last, and for how many bytes it is blended with the one before. */
    sound: safely((data: Buffer, begins?: number) => {
      if (!on) return;
      if (begins !== undefined && coming) {
        // As on the page: the change is halfway through the fade.
        const half = Math.floor(begins / 2 / SAMPLE) * SAMPLE;
        marks.push({ at: sent + half, picture: coming, offset: half });
        coming = undefined;
        if (marks.length === 1) {
          settle();
          remember();
        }
      }
      take(data);
    }),
    /** Silence that was sent because there was no sound: the picture stands still, or it would run ahead. */
    silence: safely((data: Buffer) => {
      if (!on) return;
      const now = markAt(sent);
      for (const m of marks) if (m.at > sent) m.at += data.length;
      if (now && !now.still) {
        const here = { picture: now.picture, offset: now.offset + sent - now.at };
        const stands = [
          { ...here, at: sent, still: true },
          { ...here, at: sent + data.length },
        ];
        marks.splice(marks.indexOf(now) + 1, 0, ...stands);
      }
      take(data);
    }),
    /** The show is over. `keep`: only because the app closes, so the pieces are needed again, and the last one is waited for. */
    end: (keep: boolean): Promise<void> => end(keep).catch(failed),
    /** The playlist for the player (m3u8), or undefined while there is nothing to see. */
    list: (): string | undefined => {
      const before = kept.pieces.slice(0, -LISTED);
      const pieces = kept.pieces.slice(-LISTED);
      if (!on || !pieces.length || state() === 'given-up') return undefined;
      const lines = pieces.flatMap((p, i) => [
        ...(p.breaks ? ['#EXT-X-DISCONTINUITY'] : []),
        ...(p.run !== pieces[i - 1]?.run ? [`#EXT-X-MAP:URI="${p.run}.mp4"`] : []),
        ...[`#EXTINF:${p.seconds.toFixed(3)},`, `${p.n}.m4s`],
      ]);
      return [
        ...['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${TARGET_SECONDS}`, '#EXT-X-INDEPENDENT-SEGMENTS'],
        ...[`#EXT-X-MEDIA-SEQUENCE:${pieces[0].n}`],
        ...[`#EXT-X-DISCONTINUITY-SEQUENCE:${kept.breaks + before.filter((p) => p.breaks).length}`],
        ...[...lines, ''],
      ].join('\n');
    },
    /** Where a file named in the list is, or undefined for any other name. */
    path: (name: string): string | undefined => (on && filesOf(kept.pieces).has(name) ? join(folder, name) : undefined),
    status: () => ({ state: state(), ...counts }),
  };
};

export type Video = ReturnType<typeof createVideo>;
