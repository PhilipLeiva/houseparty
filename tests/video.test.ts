// The picture beside the sound, with real files: one colour and one tone per track, so that the finished pieces show
// which of both belong together.
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createListenServer, createStation, type Station, type StationOptions } from '../server/stream';
import { readArtwork, readPicture } from '../server/tags';
import { createVideo, type Video, type VideoOptions } from '../server/video';
import { VIEWER_GONE, VIEWERS_MAX } from '../server/viewers';
import { fakeIcecast, listen, port, until } from './fixtures/fake-icecast';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const tools = { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' };
const RATE = 8000;
const FPS = 30;

let dir = '';
let ice: ReturnType<typeof fakeIcecast> | undefined;
let station: Station | undefined;
let video: Video | undefined;
let door: Server | undefined;
/** Everything the video started, by what it is for. */
let started: { encoder: boolean; child: ChildProcess }[] = [];

afterEach(async () => {
  station?.stop();
  video?.end(false);
  ice?.close();
  door?.closeAllConnections();
  door?.close();
  [station, video, ice, door, started] = [undefined, undefined, undefined, undefined, []];
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true, maxRetries: 30, retryDelay: 200 });
});

/** A whole show takes a while on a computer with other things to do. */
const soon = (test: () => boolean | Promise<boolean>) => until(test, 40);
const ffmpeg = (...args: string[]) => {
  const { status, stderr } = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir, encoding: 'utf8' });
  if (status) throw new Error(stderr);
};
const folder = () => {
  dir = mkdtempSync(join(tmpdir(), 'dlc-video-'));
};
/** A file of one colour and one tone. */
const clip = (name: string, colour: string, hertz: number, seconds: number, size = '320x180', rate = 25) =>
  ffmpeg(
    ...['-f', 'lavfi', '-i', `color=c=${colour}:s=${size}:r=${rate}:d=${seconds}`, '-f', 'lavfi', '-i', `sine=f=${hertz}:d=${seconds}`],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', name],
  );

const engine = (opts: Partial<VideoOptions> = {}) =>
  createVideo({
    ...{
      ffmpeg: 'ffmpeg',
      folder: join(dir, 'live'),
      look: (file) => readPicture(tools, file),
      artwork: (file) => readArtwork(tools, file),
    },
    spawn: ((bin: string, args: string[], more: object) => {
      const child = spawn(bin, args, more);
      started.push({ encoder: args.includes('libx264'), child });
      return child;
    }) as typeof spawn,
    patience: 20_000, // a busy computer must not change what is seen
    ...opts,
  });

const open = async (withVideo = true, opts: Partial<StationOptions> = {}, more: Partial<VideoOptions> = {}) => {
  ice = fakeIcecast({ fromStart: true });
  await listen(ice.server);
  video = withVideo ? engine(more) : undefined;
  station = createStation({
    ...{ ffmpeg: 'ffmpeg', icecastUrl: `http://127.0.0.1:${port(ice.server)}`, password: 'pw', tokenFile: join(dir, 'stream.json') },
    ...{ resolve: async (item) => join(dir, item), video, ...opts },
  });
};

interface Listed {
  n: number;
  seconds: number;
  first: string;
  breaks: boolean;
}
const listed = (list = video!.list()): Listed[] => {
  const out: Listed[] = [];
  let [breaks, first, seconds] = [false, '', 0];
  for (const line of (list ?? '').split('\n')) {
    if (line === '#EXT-X-DISCONTINUITY') breaks = true;
    else if (line.startsWith('#EXT-X-MAP')) first = /"(.+)"/.exec(line)![1];
    else if (line.startsWith('#EXTINF')) seconds = parseFloat(line.slice(8));
    else if (line.endsWith('.m4s')) {
      out.push({ n: parseInt(line), seconds, first, breaks });
      breaks = false;
    }
  }
  return out;
};
const seconds = () => listed().reduce((sum, p) => sum + p.seconds, 0);

/** What the pieces of one encoder show and sound like. */
const watch = (pieces: Listed[]) => {
  const file = join(dir, 'watched.mp4');
  writeFileSync(file, Buffer.concat([pieces[0].first, ...pieces.map((p) => `${p.n}.m4s`)].map((name) => readFileSync(video!.path(name)!))));
  const read = (...args: string[]) => spawnSync('ffmpeg', ['-v', 'error', '-i', file, ...args, 'pipe:1'], { maxBuffer: 1e9 }).stdout;
  const pictures = read('-map', '0:v', '-vf', 'crop=200:200,scale=1:1,format=rgb24', '-fps_mode', 'passthrough', '-f', 'rawvideo');
  const sound = read('-map', '0:a', '-f', 's16le', '-ar', `${RATE}`, '-ac', '1');
  const colours: string[] = [];
  for (let i = 0; i < pictures.length; i += 3) {
    const rgb = [...pictures.subarray(i, i + 3)];
    const most = rgb.indexOf(Math.max(...rgb));
    colours.push(rgb[most] < 60 ? 'black' : rgb.filter((v) => v > 120).length > 1 ? 'white' : ['red', 'lime', 'blue'][most]);
  }
  /** How loud a tone is during the tenth of a second around there. */
  const loud = (hertz: number, at: number) => {
    let [re, im] = [0, 0];
    const size = RATE / 10;
    const from = Math.round(at * RATE) - size / 2;
    for (let i = Math.max(0, from); i < Math.min(from + size, sound.length / 2); i++) {
      const v = sound.readInt16LE(i * 2);
      re += v * Math.cos((2 * Math.PI * hertz * i) / RATE);
      im += v * Math.sin((2 * Math.PI * hertz * i) / RATE);
    }
    return (2 * Math.hypot(re, im)) / size;
  };
  /** When this tone is first the louder of the two. */
  const turn = (before: number, after: number) => {
    for (let at = 0.1; at < sound.length / 2 / RATE; at += 0.01) if (loud(after, at) > loud(before, at) && loud(after, at) > 300) return at;
    return NaN;
  };
  return { colours, loud, turn, seconds: sound.length / 2 / RATE, appears: (colour: string) => colours.indexOf(colour) / FPS };
};

describe.skipIf(!hasFfmpeg)('the picture of the live show', () => {
  it('changes with the sound, whatever the shape of the files, and shows the cover of a song', async () => {
    folder();
    clip('red.mp4', 'red', 440, 4);
    clip('lime.mkv', 'lime', 1000, 4, '180x320', 50);
    ffmpeg('-f', 'lavfi', '-i', 'color=c=blue:s=300x300', '-frames:v', '1', 'cover.png');
    const song = ['-map', '0', '-map', '1', '-disposition:v', 'attached_pic', '-c:v', 'mjpeg', '-pix_fmt', 'yuvj420p'];
    ffmpeg('-f', 'lavfi', '-i', 'sine=f=1700:d=4', '-i', 'cover.png', ...song, 'blue.mp3');
    ffmpeg('-f', 'lavfi', '-i', 'sine=f=2400:d=40', 'nothing.mp3');
    await open();
    station!.start('Mix', ['red.mp4', 'lime.mkv', 'blue.mp3', 'nothing.mp3']);
    expect([video!.status().state, video!.list()]).toEqual(['starting', undefined]);
    await soon(() => seconds() >= 14);
    expect(video!.status()).toMatchObject({ state: 'good', restarts: 0, repeated: 0 });
    expect(listed().every((p) => p.seconds === 2)).toBe(true);
    const seen = watch(listed());
    for (const [before, after, colour] of [
      [440, 1000, 'lime'],
      [1000, 1700, 'blue'],
      [1700, 2400, 'black'],
    ] as const)
      expect(Math.abs(seen.turn(before, after) - seen.appears(colour))).toBeLessThan(0.1);
    expect(seen.colours[0]).toBe('red');
  }, 60_000);

  it('changes halfway through a crossfade', async () => {
    folder();
    clip('red.mp4', 'red', 440, 10);
    clip('lime.mp4', 'lime', 1000, 40);
    await open();
    station!.setCrossfade(3);
    station!.start('Mix', ['red.mp4', 'lime.mp4']);
    await soon(() => seconds() >= 12);
    const seen = watch(listed());
    expect(seen.appears('lime')).toBeGreaterThan(8.3); // 7 s, and half of 3
    expect(Math.abs(seen.turn(440, 1000) - seen.appears('lime'))).toBeLessThan(0.25);
  }, 60_000);

  it('leaves pictures out when a decoder is late, so that what follows is on time', async () => {
    folder();
    clip('red.mp4', 'red', 440, 12); // past the first 8 s, which are sent at once
    // Lime for 6 s, then blue, each with its tone.
    clip('lime.mp4', 'lime', 1000, 6);
    clip('blue.mp4', 'blue', 1700, 30);
    writeFileSync(join(dir, 'both.txt'), "file 'lime.mp4'\nfile 'blue.mp4'\n");
    ffmpeg('-f', 'concat', '-i', 'both.txt', '-c', 'copy', 'late.mp4');
    const look: VideoOptions['look'] = async (file) => {
      if (file.endsWith('late.mp4')) await new Promise((r) => setTimeout(r, 2000));
      return readPicture(tools, file);
    };
    await open(true, {}, { look, patience: 100 });
    station!.start('Mix', ['red.mp4', 'late.mp4']);
    await soon(() => watchable() && watch(listed()).colours.includes('blue'));
    const seen = watch(listed());
    expect(video!.status().repeated).toBeGreaterThan(0);
    expect(seen.appears('lime')).toBeGreaterThan(seen.turn(440, 1000) + 0.5); // red stood still until then
    const seenSinceRed = seen.colours.slice(seen.colours.indexOf('red'));
    expect(Math.abs(seen.turn(1000, 1700) - seen.appears('blue'))).toBeLessThan(0.15);
    expect(seenSinceRed).not.toContain('black');
  }, 60_000);

  it('follows a skip to the next track', async () => {
    folder();
    clip('red.mp4', 'red', 440, 40);
    clip('lime.mp4', 'lime', 1000, 40);
    await open();
    station!.start('Mix', ['red.mp4', 'lime.mp4']);
    await soon(() => video!.status().frames > 30);
    station!.skip();
    await soon(() => watchable() && watch(listed()).colours.includes('lime'));
    const seen = watch(listed());
    expect(Math.abs(seen.turn(440, 1000) - seen.appears('lime'))).toBeLessThan(0.1);
    expect(video!.status()).toMatchObject({ state: 'good', restarts: 0 });
  }, 60_000);

  it('begins where the sound begins, also in a file where that is later', async () => {
    folder();
    // Red for 2 s without sound, then lime with it.
    ffmpeg(
      ...['-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=25:d=2', '-f', 'lavfi', '-i', 'color=c=lime:s=320x180:r=25:d=20'],
      ...['-filter_complex', '[0][1]concat=n=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'mute.mkv'],
    );
    ffmpeg('-f', 'lavfi', '-i', 'sine=f=440:d=20', 'tone.mka');
    ffmpeg('-i', 'mute.mkv', '-itsoffset', '2', '-i', 'tone.mka', '-map', '0', '-map', '1', '-c', 'copy', 'late.mkv');
    expect((await readPicture(tools, join(dir, 'late.mkv'))).soundAt).toBeCloseTo(2, 1);
    await open();
    station!.start('Late', ['late.mkv']);
    await soon(() => seconds() >= 4);
    expect(new Set(watch(listed()).colours)).toEqual(new Set(['lime']));
  }, 60_000);

  it('goes on after the encoder is lost, with nothing missing and the numbers going up', async () => {
    folder();
    clip('red.mp4', 'red', 440, 9);
    clip('lime.mp4', 'lime', 1000, 40);
    const told = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await open();
    station!.start('Mix', ['red.mp4', 'lime.mp4']);
    await soon(() => listed().length >= 3);
    started.find((s) => s.encoder)!.child.kill('SIGKILL');
    await soon(() => seconds() >= 14);
    const all = listed();
    expect(all.map((p) => p.n)).toEqual(all.map((_, i) => all[0].n + i));
    const second = all.filter((p) => p.first !== all[0].first);
    const first = all.filter((p) => p.first === all[0].first);
    expect([all[0].breaks, all.slice(1).filter((p) => p.breaks)]).toEqual([true, [second[0]]]);
    // The change of track is where it would have been without the fault.
    const before = first.reduce((sum, p) => sum + p.seconds, 0);
    const seen = watch(second);
    expect(Math.abs(before + seen.turn(440, 1000) - 9)).toBeLessThan(0.15);
    expect(Math.abs(seen.turn(440, 1000) - seen.appears('lime'))).toBeLessThan(0.1);
    expect(video!.status()).toMatchObject({ state: 'good', restarts: 1 });
    expect(told.mock.calls.flat().join()).toContain('Stream video: the encoder ended');
    expect(station!.status().health!.problems).toEqual([]); // the sound had none
  }, 60_000);

  it('stands still while the sound waits for a file, and keeps its place after it', async () => {
    folder();
    clip('red.mp4', 'red', 440, 4);
    clip('lime.mp4', 'lime', 1000, 40);
    const late = () => new Promise<undefined>((ok) => setTimeout(() => ok(undefined), 4500));
    await open(true, { resolve: async (item) => (item.startsWith('gone') ? late() : join(dir, item)) });
    station!.start('Mix', ['red.mp4', 'gone1.mp4', 'gone2.mp4', 'lime.mp4']);
    await soon(() => watchable() && watch(listed()).colours.includes('lime'));
    const seen = watch(listed());
    expect(seen.appears('lime')).toBeGreaterThan(5);
    expect(Math.abs(seen.turn(440, 1000) - seen.appears('lime'))).toBeLessThan(0.1);
    expect(seen.colours).not.toContain('black');
  }, 60_000);

  it('leaves the sound exactly as it is', async () => {
    folder();
    clip('red.mp4', 'red', 440, 6);
    clip('lime.mp4', 'lime', 1000, 40);
    const record = async (withVideo: boolean) => {
      await open(withVideo);
      station!.start('Mix', ['red.mp4', 'lime.mp4']);
      let heard = Buffer.alloc(0);
      await soon(async () => {
        heard = ice!.recorded('/live.mp3');
        return heard.length > 13 * 16_000;
      });
      expect(station!.status().health!.problems).toEqual([]);
      station!.stop();
      ice!.close();
      return heard.subarray(0, 13 * 16_000);
    };
    const [without, withVideo] = [await record(false), await record(true)];
    expect(video!.status().frames).toBeGreaterThan(30);
    expect(withVideo.equals(without)).toBe(true);
  }, 60_000);

  it('never throws into the sound, whatever happens to it', async () => {
    folder();
    clip('red.mp4', 'red', 440, 30);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = vi.fn(() => {
      throw new Error('no more processes');
    });
    await open(true, {}, { spawn: broken as unknown as typeof spawn });
    station!.start('Mix', ['red.mp4']);
    await soon(() => station!.status().health?.state === 'good' && ice!.recorded('/live.mp3').length > 16_000);
    await soon(() => broken.mock.calls.length > 2);
    expect(video!.status().state).toBe('down');
    expect(video!.list()).toBeUndefined();
    station!.stop();
    writeFileSync(join(dir, 'file'), '');
    video = engine({ folder: join(dir, 'file', 'live') }); // cannot be made
    video.begin(false);
    video.open('x', 0, 'k');
    video.sound(Buffer.alloc(4), 0);
    video.end(false);
  }, 60_000);
});

describe.skipIf(!hasFfmpeg)('the picture after a restart of the app', () => {
  const LENGTH = 9;
  const RED_TO_LIME = [440, 1000] as const;
  const kept = () => JSON.parse(readFileSync(join(dir, 'onair.json'), 'utf8'));
  const numbers = () => JSON.parse(readFileSync(join(dir, 'live', 'pieces.json'), 'utf8'));
  const air = (opts: Partial<StationOptions> = {}) => open(true, { showFile: join(dir, 'onair.json'), ...opts });
  const begin = async (redSeconds = LENGTH) => {
    folder();
    clip('red.mp4', 'red', 440, redSeconds);
    clip('lime.mp4', 'lime', 1000, 40);
    clip('blue.mp4', 'blue', 1700, 40);
    await air();
    station!.start('Mix', ['red.mp4', 'lime.mp4', 'blue.mp4'], 'p');
  };
  /** The app starts again with what is in the folder. */
  const again = async () => {
    await air();
    station!.resume();
  };
  /** What a crash leaves behind is what is on the disk at that moment. */
  const crash = async () => {
    const then = mkdtempSync(join(tmpdir(), 'dlc-crash-'));
    for (const name of ['live', 'onair.json']) cpSync(join(dir, name), join(then, name), { recursive: true });
    station!.stop();
    ice!.close();
    await until(() => started.every((s) => s.child.exitCode !== null || s.child.signalCode !== null));
    await rm(join(dir, 'live'), { recursive: true, force: true, maxRetries: 30, retryDelay: 200 });
    for (const name of ['live', 'onair.json']) cpSync(join(then, name), join(dir, name), { recursive: true });
    await rm(then, { recursive: true, force: true });
  };
  /** Red and then lime, as long as they would have been without the restart, and no number missing or used twice. */
  const expectNothingMissed = async (before: Listed[], redSeconds = LENGTH) => {
    const last = before.at(-1)!;
    expect(listed().map((p) => p.n)).toEqual(before.map((p) => p.n)); // there at once, for the pages that are still open
    const since = () => listed().filter((p) => p.n > last.n);
    await soon(() => since().length >= 3 && watch(since()).colours.includes('lime'));
    const after = since();
    expect(after.map((p) => p.n)).toEqual(after.map((_, i) => last.n + 1 + i));
    expect([after[0].breaks, after.slice(1).some((p) => p.breaks), after[0].first === last.first]).toEqual([true, false, false]);
    const seen = watch(after);
    expect(seen.colours[0]).toBe('red');
    const turned = before.reduce((sum, p) => sum + p.seconds, 0) + seen.turn(...RED_TO_LIME);
    expect(Math.abs(turned - redSeconds)).toBeLessThan(0.15);
    expect(Math.abs(seen.turn(...RED_TO_LIME) - seen.appears('lime'))).toBeLessThan(0.1);
  };

  it('finishes the last piece when the app closes, and goes on right after it', async () => {
    await begin(20);
    await soon(() => listed().length >= 3);
    await new Promise((r) => setTimeout(r, 700)); // somewhere in a piece
    await station!.suspend();
    const { position, at } = kept();
    expect(Date.now() - at).toBeLessThan(2500);
    const { pieces, left } = numbers();
    const total = pieces.reduce((sum: number, p: Listed) => sum + p.seconds, 0);
    // All that was sent is in the pieces. The saved position comes from the clock, so it is a little off; the place is exact.
    expect(Math.abs(total - position)).toBeLessThan(0.4);
    expect(Math.abs(total - left.at)).toBeLessThan(0.05);
    expect(pieces.at(-1).seconds).toBeLessThan(2);
    ice!.close();
    await again();
    await expectNothingMissed(listed(), 20);
  }, 90_000);

  it('goes on at the end of the last finished piece after a crash, not where the sound was', async () => {
    await begin(13);
    await soon(() => listed().length >= 2);
    await crash();
    const { pieces, left, next } = numbers();
    expect(left.at).toBeCloseTo(pieces.length * 2, 1);
    writeFileSync(join(dir, 'live', `${next}.m4s.tmp`), 'half a piece');
    await again();
    expect(existsSync(join(dir, 'live', `${next}.m4s.tmp`))).toBe(false);
    expect(station!.status()).toMatchObject({ index: 0, item: 'red.mp4' });
    await expectNothingMissed(listed(), 13);
  }, 90_000);

  it('goes back to the file before when the sound was already in the next one', async () => {
    await begin(5);
    // The first 8 s are sent at once, so lime is on long before its pieces are made.
    await until(() => existsSync(join(dir, 'onair.json')) && kept().index === 1 && Boolean(kept().key) && listed().length > 0, 40);
    expect(listed().length).toBeLessThan(3);
    await crash();
    // ffmpeg may have finished a third piece that was not listed yet: a restart would count it and go on in lime.
    // Without ffmpeg's own list the crash leaves only the listed pieces.
    for (const name of readdirSync(join(dir, 'live'))) if (name.endsWith('.m3u8')) unlinkSync(join(dir, 'live', name));
    expect(kept()).toMatchObject({ index: 1, before: { item: 'red.mp4', key: numbers().left.key } });
    await again();
    expect(station!.status()).toMatchObject({ index: 0, item: 'red.mp4' });
    await expectNothingMissed(listed(), 5);
    expect(station!.status()).toMatchObject({ index: 1, item: 'lime.mp4' });
  }, 90_000);

  it('does not go back to a file that the host has left', async () => {
    await begin(40);
    await soon(() => listed().length >= 2);
    station!.jump('blue.mp4');
    await until(() => Boolean(kept().key) && kept().index === 2, 40);
    await crash();
    await again();
    const last = listed().at(-1)!.n; // with what was finished just before the crash
    expect(station!.status()).toMatchObject({ index: 2, item: 'blue.mp4' });
    await soon(() => listed().filter((p) => p.n > last).length >= 2);
    expect(watch(listed().filter((p) => p.n > last)).colours[0]).toBe('blue');
  }, 90_000);

  it('goes on when pieces are missing, and never with a number from before', async () => {
    await begin(40);
    await soon(() => listed().length >= 3);
    await crash();
    const { pieces, next } = numbers();
    await rm(join(dir, 'live', `${pieces.at(-1).n}.m4s`));
    await again();
    expect(video!.list()).toBeUndefined();
    await soon(() => listed().length >= 2);
    expect(listed()[0]).toMatchObject({ n: next, breaks: true });
  }, 90_000);

  it('does not go on after Stop, or after more than 10 minutes', async () => {
    await begin(40);
    await soon(() => listed().length >= 2);
    await crash();
    const { next } = numbers();
    writeFileSync(join(dir, 'onair.json'), JSON.stringify({ ...kept(), at: Date.now() - 11 * 60_000 }));
    await again();
    expect([station!.status().live, video!.list()]).toEqual([false, undefined]);
    // A new show after that: nothing of the old one, and higher numbers.
    station!.start('Mix', ['lime.mp4']);
    expect(video!.list()).toBeUndefined();
    await soon(() => listed().length >= 1);
    expect(listed()[0].n).toBe(next);
    station!.stop();
    ice!.close();
    await again();
    expect([station!.status().live, video!.list(), numbers().left]).toEqual([false, undefined, undefined]);
  }, 90_000);
});

/** Enough to look at without asking ffmpeg again and again. */
const watchable = () => listed().length >= 4;

describe('the list of pieces', () => {
  const quiet = (() => {
    throw new Error('not in this test');
  }) as unknown as typeof spawn;
  const keep = (pieces: { n: number; run: number; breaks?: boolean }[], next: number, breaks = 0) => {
    mkdirSync(join(dir, 'live'), { recursive: true });
    for (const { n, run } of pieces) for (const name of [`${n}.m4s`, `${run}.mp4`]) writeFileSync(join(dir, 'live', name), '');
    const all = pieces.map((p) => ({ seconds: 2, breaks: false, ...p }));
    writeFileSync(join(dir, 'live', 'pieces.json'), JSON.stringify({ next, run: pieces.at(-1)?.run ?? 1, breaks, pieces: all }));
  };

  it('goes on after a restart with the pieces from before, and never gives a number twice', () => {
    folder();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    keep(
      Array.from({ length: 20 }, (_, i) => ({ n: 100 + i, run: i < 10 ? 7 : 8, breaks: i === 2 || i === 10 })),
      120,
      4,
    );
    writeFileSync(join(dir, 'live', '120.m4s.tmp'), 'half');
    writeFileSync(join(dir, 'live', '120.m4s'), 'never listed');
    video = engine({ spawn: quiet });
    expect(video.list()).toBeUndefined();
    video.begin(true);
    expect(video.list()).toMatch(/SEQUENCE:105\n#EXT-X-DISCONTINUITY-SEQUENCE:5\n#EXT-X-MAP:URI="7.mp4"\n/);
    expect(listed().map((p) => p.n)).toEqual(Array.from({ length: 15 }, (_, i) => 105 + i));
    expect(listed().find((p) => p.breaks)).toMatchObject({ n: 110, first: '8.mp4' });
    expect(readdirSync(join(dir, 'live')).filter((name) => name.startsWith('120'))).toEqual([]);
    // Names from the list, and no others.
    expect(video.path('110.m4s')).toBe(join(dir, 'live', '110.m4s'));
    for (const name of ['pieces.json', '120.m4s', '../stream.json', '']) expect(video.path(name)).toBeUndefined();

    // The app closes, and another show begins later: the numbers go on, the pieces do not.
    video.end(true);
    expect(existsSync(join(dir, 'live', '119.m4s'))).toBe(true);
    video = engine({ spawn: quiet });
    video.begin(false);
    expect([video.list(), existsSync(join(dir, 'live', '119.m4s'))]).toEqual([undefined, false]);
    video.end(false);
    expect(JSON.parse(readFileSync(join(dir, 'live', 'pieces.json'), 'utf8'))).toMatchObject({ next: 120, breaks: 6, pieces: [] });
  });

  /** What an encoder says it has finished. */
  const finished = (run: number, ...pieces: number[]) => {
    for (const n of pieces) writeFileSync(join(dir, 'live', `${n}.m4s`), '');
    writeFileSync(join(dir, 'live', `${run}.m3u8`), pieces.map((n) => `#EXTINF:2.000000,\n${n}.m4s\n`).join(''));
  };

  it('keeps a piece that was finished just before a crash, and not in another show', () => {
    folder();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    keep([{ n: 10, run: 3, breaks: true }], 11);
    finished(3, 10, 11);
    video = engine({ spawn: quiet });
    video.begin(true);
    expect(listed()).toMatchObject([
      { n: 10, breaks: true },
      { n: 11, breaks: false, first: '3.mp4' },
    ]);
    video.end(true);
    keep([{ n: 10, run: 3, breaks: true }], 11);
    finished(3, 10, 11);
    video = engine({ spawn: quiet });
    video.begin(false);
    expect(video.list()).toBeUndefined();
    expect(JSON.parse(readFileSync(join(dir, 'live', 'pieces.json'), 'utf8')).next).toBe(12);
  });

  it('knows where the pieces end, also of one that was finished just before a crash', () => {
    folder();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    keep([{ n: 10, run: 3, breaks: true }], 11);
    const file = join(dir, 'live', 'pieces.json');
    const withPlace = (left: unknown) => writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), left }));
    withPlace({ key: 'a', at: 50.5 });
    finished(3, 10, 11);
    video = engine({ spawn: quiet });
    expect(video.left()).toEqual({ key: 'a', at: 52.5 });
    expect(video.left()).toEqual({ key: 'a', at: 52.5 });
    video.begin(true);
    expect(listed().map((p) => p.n)).toEqual([10, 11]);
    for (const bad of [null, 5, { key: 'a' }, { key: 1, at: 2 }, { key: 'a', at: -1 }]) {
      withPlace(bad);
      expect(engine({ spawn: quiet }).left()).toBeUndefined();
    }
  });

  it('forgets where the pieces end once the sound is far ahead of them', () => {
    folder();
    vi.useFakeTimers();
    try {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      video = engine({ spawn: quiet, look: async () => ({ video: false, soundAt: 0 }) });
      video.begin(false);
      expect(video.left()).toBeUndefined();
      video.open('x', 7, 'k');
      const second = Buffer.alloc(44100 * 4);
      video.sound(second, 0);
      expect(video.left()).toEqual({ key: 'k', at: 7 }); // no piece yet: where it began
      for (let i = 1; i < 12; i++) video.sound(second);
      vi.advanceTimersByTime(300);
      expect(video.left()).toEqual({ key: 'k', at: 7 });
      video.sound(second);
      vi.advanceTimersByTime(300);
      expect(video.left()).toBeUndefined();
      expect(JSON.parse(readFileSync(join(dir, 'live', 'pieces.json'), 'utf8')).left).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lists only what follows a piece that is missing', async () => {
    folder();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    keep(
      [20, 21, 22, 23].map((n) => ({ n, run: 5, breaks: n === 20 })),
      24,
    );
    await rm(join(dir, 'live', '21.m4s'));
    video = engine({ spawn: quiet });
    video.begin(true);
    expect(listed().map((p) => p.n)).toEqual([22, 23]);
    expect(video.list()).toContain('#EXT-X-DISCONTINUITY-SEQUENCE:1\n');
  });

  it('gives up after 12 tries in a row, and lists nothing from then on', () => {
    folder();
    vi.useFakeTimers();
    try {
      const told = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const broken = vi.fn(quiet);
      keep([{ n: 10, run: 3 }], 11);
      video = engine({ spawn: broken as unknown as typeof spawn });
      video.begin(true);
      vi.advanceTimersByTime(60_000);
      expect([video.status().state, listed().length]).toEqual(['down', 1]);
      vi.advanceTimersByTime(600_000);
      expect(broken).toHaveBeenCalledTimes(13);
      expect(video.status().state).toBe('given-up');
      expect(video.list()).toBeUndefined();
      expect(told.mock.calls.flat().filter((text) => String(text).includes('given up'))).toHaveLength(1);
      video.sound(Buffer.alloc(4), 0); // and the show goes on
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes numbers above all earlier ones when it has lost count', () => {
    folder();
    mkdirSync(join(dir, 'live'));
    writeFileSync(join(dir, 'live', 'pieces.json'), '{"next":');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    video = engine({ spawn: quiet });
    video.begin(false);
    video.end(false);
    const { next } = JSON.parse(readFileSync(join(dir, 'live', 'pieces.json'), 'utf8'));
    expect(Math.abs(next - Date.now() / 2000)).toBeLessThan(5);
  });
});

describe.skipIf(!hasFfmpeg)('the picture on the listen port', () => {
  /** The station behind its door; the address of the listener page. */
  const enter = async () => {
    door = createListenServer(station!);
    await listen(door);
    return () => `http://127.0.0.1:${port(door!)}${station!.status().pagePath}`;
  };

  it('plays from the secret address, and from no other', async () => {
    folder();
    clip('red.mp4', 'red', 440, 30);
    await open();
    const page = await enter();
    expect((await fetch(`${page()}/video.m3u8`)).status).toBe(503); // no show
    station!.start('Mix', ['red.mp4']);
    const early = await fetch(`${page()}/video.m3u8`);
    expect([early.status, await early.text()]).toEqual([503, 'The picture is starting. Try again.']);
    await soon(() => seconds() >= 4);

    const list = await fetch(`${page()}/video.m3u8`);
    expect([list.status, list.headers.get('content-type'), list.headers.get('cache-control'), list.headers.get('x-robots-tag')]).toEqual([
      200,
      'application/vnd.apple.mpegurl',
      'no-store',
      'noindex',
    ]);
    const [{ first, n }] = listed(await list.text());
    for (const name of [first, `${n}.m4s`]) {
      const answer = await fetch(`${page()}/${name}`);
      const body = Buffer.from(await answer.arrayBuffer());
      expect([answer.status, answer.headers.get('content-type'), answer.headers.get('cache-control')]).toEqual([
        200,
        'video/mp4',
        'no-store',
      ]);
      expect(body.equals(readFileSync(join(dir, 'live', name)))).toBe(true);
      expect(Number(answer.headers.get('content-length'))).toBe(body.length);
      const head = await fetch(`${page()}/${name}`, { method: 'HEAD' });
      expect([head.status, head.headers.get('content-length')]).toEqual([200, String(body.length)]);
    }

    // A player follows the list by itself: picture and sound. Not waited for in one piece, or the station would stand still.
    const probe = ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', `${page()}/video.m3u8`];
    const { stdout } = await promisify(execFile)('ffprobe', probe, { timeout: 30_000 });
    expect(new Set(stdout.split(/\s+/).filter(Boolean))).toEqual(new Set(['h264', 'aac']));

    const wrong = `http://127.0.0.1:${port(door!)}/listen/wrong`;
    for (const url of [
      `${wrong}/video.m3u8`,
      `${wrong}/${n}.m4s`,
      `${page()}/pieces.json`,
      `${page()}/..%2Fstream.json`,
      `${page()}/%2E%2E%2Fstream.json`,
      `${page()}/`,
    ])
      expect([url, (await fetch(url)).status]).toEqual([url, 404]);
    expect((await fetch(`${page()}/video.m3u8`, { method: 'POST' })).status).toBe(404);
  }, 60_000);

  /** Serving and counting need no real picture. */
  const pretend = () => {
    const state = { list: '#EXTM3U\n' as string | undefined, as: 'good' as ReturnType<Video['status']>['state'] };
    writeFileSync(join(dir, '1.m4s'), 'piece');
    const stub: Video = {
      ...{ begin: () => undefined, open: () => undefined, sound: () => undefined, silence: () => undefined },
      ...{ left: () => undefined, end: async () => undefined },
      list: () => state.list,
      path: (name) => (name === '1.m4s' ? join(dir, name) : undefined),
      status: () => ({ state: state.as, frames: 0, repeated: 0, restarts: 0 }),
    };
    return { state, stub };
  };
  const visit = (i: number) => i.toString(16).padStart(16, '0');

  it('counts viewers by what they ask for, up to their own limit, and lets them go', async () => {
    folder();
    clip('red.mp4', 'red', 440, 30);
    const { stub } = pretend();
    await open(false, { video: stub });
    const page = await enter();
    station!.start('Mix', ['red.mp4']);
    const ask = async (v: string, agent = 'test') =>
      (await fetch(`${page()}/video.m3u8?v=${v}`, { headers: { 'User-Agent': agent } })).status;

    await fetch(`${page()}/video.m3u8?v=${visit(0)}`, { method: 'HEAD' }); // watches nothing
    await fetch(`${page()}/1.m4s`); // a piece alone does not count either
    expect(station!.status().viewers).toBe(0);
    for (let i = 0; i < VIEWERS_MAX - 1; i++) expect(await ask(visit(i))).toBe(200);
    // Without a number the address and the kind of player stand for one.
    expect([await ask(''), await ask('not a number')]).toEqual([200, 200]);
    expect(station!.status()).toMatchObject({ viewers: VIEWERS_MAX, listeners: 0 });
    expect([await ask(visit(99)), await ask('', 'another')]).toEqual([503, 503]);
    expect([await ask(visit(0)), await ask('')]).toEqual([200, 200]); // those who are in stay in

    const now = performance.now();
    const clock = vi.spyOn(performance, 'now').mockReturnValue(now + VIEWER_GONE - 1000);
    expect(await ask(visit(0))).toBe(200);
    clock.mockReturnValue(now + VIEWER_GONE + 1000);
    expect(station!.status().viewers).toBe(1);
    expect(await ask(visit(99))).toBe(200);
    clock.mockRestore();
    station!.stop();
    expect(station!.status().viewers).toBe(0);
    expect(await ask(visit(0))).toBe(503);
  }, 60_000);

  it('cuts viewers off with a new link, and says whether waiting is of any use', async () => {
    folder();
    clip('red.mp4', 'red', 440, 30);
    const { state, stub } = pretend();
    await open(false, { video: stub });
    const page = await enter();
    station!.start('Mix', ['red.mp4']);
    const status = async (url: string) => (await fetch(url)).status;
    const old = page();
    expect([await status(`${old}/video.m3u8`), await status(`${old}/1.m4s`)]).toEqual([200, 200]);
    station!.newLink();
    expect(station!.status().viewers).toBe(0);
    expect([await status(`${old}/video.m3u8`), await status(`${old}/1.m4s`)]).toEqual([404, 404]);
    expect(await status(`${page()}/video.m3u8`)).toBe(200);
    state.list = undefined;
    for (const [as, code] of [
      ['starting', 503],
      ['down', 503],
      ['given-up', 404],
    ] as const) {
      state.as = as;
      expect(await status(`${page()}/video.m3u8`)).toBe(code);
    }
  }, 60_000);

  it('has nothing to show when the picture is not switched on', async () => {
    folder();
    clip('red.mp4', 'red', 440, 30);
    await open(false);
    const page = await enter();
    station!.start('Mix', ['red.mp4']);
    expect((await fetch(`${page()}/video.m3u8`)).status).toBe(404);
  }, 60_000);
});
