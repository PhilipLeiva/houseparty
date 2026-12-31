// Why did a file not play? The media element says the same for a server that is restarting as for a file the browser
// cannot read, so ask the server for the first byte of it.

/** `gone`: the server answers, but has no such file. */
export type Reach = 'ok' | 'away' | 'signedOut' | 'gone';

const TIMEOUT_MS = 8000;
/** A proxy or tunnel in front of a server that is down answers with these. */
const AWAY = [502, 503, 504];

/** Whether this failure to reach the server is worth waiting out. */
export const isAway = (status: number) => AWAY.includes(status) || (status >= 520 && status <= 530);

export const reach = async (url: string): Promise<Reach> => {
  // A file opened from this computer is in the page itself.
  if (url.startsWith('blob:')) return 'ok';
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store', signal: stop.signal });
    void res.body?.cancel().catch(() => undefined);
    if (isAway(res.status)) return 'away';
    if (res.status === 401) return 'signedOut';
    return res.status === 404 ? 'gone' : 'ok';
  } catch {
    return 'away';
  } finally {
    clearTimeout(timer);
  }
};
