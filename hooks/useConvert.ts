import { useCallback, useEffect, useRef, useState } from 'react';
import { loadConverting, saveConverting } from '../lib/queueStore';
import { isAway } from '../lib/reach';
import { cancelConvert, convertStatus, startConvert, type ConvertStatus } from '../lib/runner';

const POLL_MS = 1000;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

interface Job extends ConvertStatus {
  file: string;
  /** The server cannot be reached; it is asked again. */
  waiting?: boolean;
}

/** `fetch` throws a TypeError when nothing answers; a proxy in front of a stopped server answers for it. */
const unreachable = (e: unknown) => e instanceof TypeError || isAway((e as { status?: number }).status ?? 0);
const forget = (file: string) => {
  if (loadConverting() === file) saveConverting(null);
};

/** "Play anyway" for one file: start the conversion, follow its progress, and say when the converted copy can be played. */
export const useConvert = (file: string | undefined) => {
  const [job, setJob] = useState<Job | null>(null);
  const run = useRef(0);
  // Leaving the file (or the page) ends the watching; the conversion itself carries on in the container.
  useEffect(() => {
    const mine = run;
    return () => {
      mine.current += 1;
    };
  }, [file]);

  const start = useCallback(async () => {
    if (!file) return;
    const token = ++run.current;
    // Kept until it ends, so that a reload or a restart of the server does not lose it.
    saveConverting(file);
    let percent = 0;
    let ask = startConvert;
    let checked = false;
    while (token === run.current) {
      try {
        const status = await ask(file);
        if (token !== run.current) return;
        if (status.state === 'none') {
          // The server restarted and dropped the conversion: ask for it again.
          ask = startConvert;
          continue;
        }
        // Stopped, but not from here: a server does that as it goes down. Look once more before saying so.
        if (status.state === 'failed' && status.error === 'Cancelled' && !checked && loadConverting() === file) {
          checked = true;
        } else {
          percent = status.percent;
          setJob({ file, ...status });
          if (status.state !== 'running') return forget(file);
          checked = false;
        }
        ask = convertStatus;
      } catch (e) {
        if (token !== run.current) return;
        if (!unreachable(e)) {
          setJob({ file, state: 'failed', percent: 0, error: e instanceof Error ? e.message : 'Could not convert this file' });
          return forget(file);
        }
        setJob({ file, state: 'running', percent, waiting: true });
        ask = convertStatus;
      }
      await sleep(POLL_MS);
    }
  }, [file]);

  const cancel = useCallback(() => {
    if (!file) return;
    forget(file);
    // With the server away there is nothing to stop, only the waiting.
    if (job?.waiting) {
      run.current += 1;
      setJob(null);
    } else void cancelConvert(file).catch(() => undefined);
  }, [file, job?.waiting]);

  const mine = job?.file === file ? job : null;
  return { status: mine, ready: mine?.state === 'done', start, cancel };
};
