// The picture of the show over HTTP, for the listen port, and who is watching it. The caller has checked the secret
// address. A viewer has no lasting connection: a player asks for the list of pieces every few seconds, and counts for
// as long as it does. See docs/VIDEO.md.
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendStream } from './http.ts';
import { VISIT } from './party.ts';
import type { Video } from './video.ts';

/** Their own limit: one picture takes as much upload as twenty listeners. */
export const VIEWERS_MAX = 10;
/** A player that has not asked for the list for this long has gone (ms). It asks about every 2 s. */
export const VIEWER_GONE = 15_000;
/** A viewer who takes no data for this long is let go. */
const STALLED = 30_000;
/** The one name that is not a piece. The names in it are relative, so they are asked for beside it. */
export const VIDEO_LIST = 'video.m3u8';

export const createViewers = (video: Video | undefined) => {
  /** When each one last asked for the list. Never more than `VIEWERS_MAX`: those who come after are turned away. */
  const seen = new Map<string, number>();
  const count = () => {
    const now = performance.now();
    for (const [who, at] of seen) if (now - at > VIEWER_GONE) seen.delete(who);
    return seen.size;
  };

  /** `headers` go out with every answer, refusals too: nothing of it may be kept by a browser or on the way. */
  const serve = async (req: IncomingMessage, res: ServerResponse, name: string, headers: Record<string, string>) => {
    const refuse = (code: number, text: string) => res.writeHead(code, { ...headers, 'Content-Type': 'text/plain' }).end(text);
    const head = req.method === 'HEAD';
    if (!video) return refuse(404, 'No picture');

    if (name === VIDEO_LIST) {
      const list = video.list();
      if (!list) {
        // A player asks again after 503; after 404 there is nothing to wait for.
        const { state } = video.status();
        return state === 'off' || state === 'given-up' ? refuse(404, 'No picture') : refuse(503, 'The picture is starting. Try again.');
      }
      if (!head) {
        // The number the page gave itself, else the address: a player such as VLC has no number.
        const visit = new URL(req.url ?? '/', 'http://x').searchParams.get('v') ?? '';
        const who = VISIT.test(visit) ? visit : `${req.socket.remoteAddress} ${req.headers['user-agent'] ?? ''}`;
        if (count() >= VIEWERS_MAX && !seen.has(who)) return refuse(503, 'No room for more viewers');
        seen.set(who, performance.now());
      }
      res.writeHead(200, { ...headers, 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': Buffer.byteLength(list) });
      return res.end(head ? undefined : list);
    }

    const file = video.path(name);
    const size = file && (await stat(file).catch(() => undefined))?.size;
    if (!file || size === undefined) return refuse(404, 'Not found');
    res.writeHead(200, { ...headers, 'Content-Type': 'video/mp4', 'Content-Length': size });
    if (head) return res.end();
    res.setTimeout(STALLED, () => res.destroy());
    sendStream(res, file);
  };

  return { serve, count, clear: () => seen.clear() };
};
