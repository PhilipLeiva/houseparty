import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { reach, type Reach } from '../lib/reach';

/** `cannot`: the server has the file, and this browser still will not play it. */
export type Trouble = Exclude<Reach, 'ok'> | 'cannot';

const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 5000;
/** A second failure this close to the last one is the same failure. */
const SAME_SPOT_SECONDS = 5;
/** A browser can wait half a minute before it says that the connection is gone. */
const STALL_MS = 5000;

/**
 * What to do when the media element gives up: wait for a server that is away, load the file again and go on where it
 * was, and only say that the file cannot play once it has failed twice with the server there.
 */
export const useRecovery = (
  mediaRef: RefObject<HTMLMediaElement | null>,
  src: string | undefined,
  {
    onReload,
    onBack,
  }: {
    /** Just before the element loads again: where to carry on. */
    onReload: (at: number) => void;
    /** The server was away and answers again. */
    onBack: () => void;
  },
) => {
  const [found, setFound] = useState<{ src: string; trouble: Trouble } | null>(null);
  const run = useRef(0);
  const busy = useRef(false);
  const stall = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tried = useRef<{ src: string; at: number } | null>(null);
  /** Whether it should be playing once it can. */
  const wanted = useRef(false);
  const want = useCallback((value: boolean) => {
    wanted.current = value;
  }, []);
  const callbacks = useRef({ onReload, onBack });
  useEffect(() => {
    callbacks.current = { onReload, onBack };
  });

  // Another file, or none: whatever was being waited for is over.
  useEffect(() => {
    const mine = run;
    return () => {
      mine.current += 1;
      busy.current = false;
      clearTimeout(stall.current);
      stall.current = undefined;
    };
  }, [src]);

  const failed = useCallback(async () => {
    const el = mediaRef.current;
    if (!el || !src || busy.current) return;
    busy.current = true;
    const token = ++run.current;
    const at = el.currentTime || 0;
    let wait = FIRST_WAIT_MS;
    let wasAway = false;
    for (;;) {
      const answer = await reach(src);
      if (token !== run.current) return;
      if (answer === 'ok') break;
      setFound({ src, trouble: answer });
      if (answer === 'gone') {
        busy.current = false;
        return;
      }
      wasAway = true;
      await new Promise((ok) => setTimeout(ok, wait));
      if (token !== run.current) return;
      wait = Math.min(wait * 2, LONGEST_WAIT_MS);
    }
    busy.current = false;
    const last = tried.current;
    if (!wasAway && last?.src === src && Math.abs(at - last.at) < SAME_SPOT_SECONDS) {
      setFound({ src, trouble: 'cannot' });
      return;
    }
    tried.current = { src, at };
    setFound(null);
    if (wasAway) callbacks.current.onBack();
    callbacks.current.onReload(at);
    el.autoplay = wanted.current;
    el.load();
  }, [mediaRef, src]);

  /** Playback is waiting for data: if that lasts and the server is away, do not wait for the browser to notice. */
  const stalled = useCallback(() => {
    if (!src || busy.current || stall.current !== undefined) return;
    const token = run.current;
    stall.current = setTimeout(async () => {
      const el = mediaRef.current;
      const waiting = el && el.readyState < 3 && (await reach(src)) !== 'ok';
      if (token !== run.current) return;
      stall.current = undefined;
      if (waiting) void failed();
    }, STALL_MS);
  }, [mediaRef, src, failed]);

  return { trouble: found && found.src === src ? found.trouble : null, failed, stalled, want };
};
