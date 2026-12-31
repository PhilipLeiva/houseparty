// Look up lyrics for many tracks, one after another, then write the ones that were approved. Held by the app, so a run
// goes on while other tabs are open. The same shape as useBatchLookup (tags), which it paces with.
import { useRef, useState } from 'react';
import { getMediaInfo, getSidecar, lookupLyrics, saveLrc, saveTags } from '../lib/runner';
import { hasLyrics, lyricsOffer, sureLyrics, wordsOf } from '../lib/lyricsBatch';
import type { LyricsCandidate } from '../lib/lyricsLookup';
import type { Tags } from '../lib/tags';
import { pace } from './useBatchLookup';

const BUSY_TRIES = 5;

export interface FoundLyrics {
  path: string;
  /** The file's tags when it was looked up. */
  tags: Tags;
  /** A `.lrc` file was already beside the track. */
  hasLrc: boolean;
  match: LyricsCandidate;
}

export interface LyricsProblem {
  path: string;
  reason: string;
}

interface State {
  phase: 'idle' | 'looking' | 'review' | 'saving' | 'saved';
  total: number;
  done: number;
  found: FoundLyrics[];
  /** No answer that was sure enough, or the lookup failed. */
  unsure: LyricsProblem[];
  /** Left alone because they already have lyrics. */
  skipped: number;
  saved: number;
  failed: LyricsProblem[];
}

const IDLE: State = { phase: 'idle', total: 0, done: 0, found: [], unsure: [], skipped: 0, saved: 0, failed: [] };

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export const useLyricsBatch = () => {
  const [state, setState] = useState<State>(IDLE);
  /** Goes up to end the run in progress: Stop and Close. */
  const run = useRef(0);
  const wake = useRef<() => void>(undefined);
  const sleep = (ms: number) =>
    new Promise<void>((ok) => {
      const timer = setTimeout(ok, ms);
      wake.current = () => {
        clearTimeout(timer);
        ok();
      };
    });

  const start = async (paths: string[], skipWithLyrics: boolean) => {
    const mine = ++run.current;
    const stopped = () => run.current !== mine;
    setState({ ...IDLE, phase: 'looking', total: paths.length });
    let asked = 0;
    for (const path of paths) {
      try {
        const { tags, duration } = await getMediaInfo(path);
        const sidecar = await getSidecar(path);
        if (stopped()) return;
        const hasLrc = sidecar?.kind === 'lrc';
        if (skipWithLyrics && hasLyrics(tags, hasLrc)) {
          setState((s) => ({ ...s, done: s.done + 1, skipped: s.skipped + 1 }));
          continue;
        }
        const title = (tags.title ?? path.replace(/^.*\//, '').replace(/\.[^.]+$/, '')).trim();
        if (asked) await sleep(Math.max(0, asked + pace.gap - Date.now()));
        let result;
        for (let tries = 1; !result; tries++) {
          if (stopped()) return;
          asked = Date.now();
          try {
            result = await lookupLyrics((tags.artist ?? '').trim(), title, duration);
          } catch (e) {
            if (tries >= BUSY_TRIES || !reasonOf(e).startsWith('Too many')) throw e;
            await sleep(pace.busy);
          }
        }
        if (stopped()) return;
        const match = sureLyrics(duration, result.candidates);
        const reason = result.unavailable ? 'LRCLIB did not answer' : 'No sure match';
        setState((s) => ({
          ...s,
          done: s.done + 1,
          found: match ? [...s.found, { path, tags, hasLrc, match }] : s.found,
          unsure: match ? s.unsure : [...s.unsure, { path, reason }],
        }));
      } catch (e) {
        if (stopped()) return;
        setState((s) => ({ ...s, done: s.done + 1, unsure: [...s.unsure, { path, reason: reasonOf(e) }] }));
      }
    }
    setState((s) => ({ ...s, phase: 'review' }));
  };

  /** End the lookups early and review what there is. */
  const stop = () => {
    run.current++;
    wake.current?.();
    setState((s) => ({ ...s, phase: 'review' }));
  };

  const close = () => {
    run.current++;
    wake.current?.();
    setState(IDLE);
  };

  const save = async (paths: string[], replace: boolean) => {
    const chosen = new Set(paths);
    setState((s) => ({ ...s, phase: 'saving', total: paths.length, done: 0, saved: 0, failed: [] }));
    for (const { path, match } of state.found.filter((f) => chosen.has(f.path))) {
      let problems: string[] = [];
      try {
        // Read again: the file may have been edited, or gained a .lrc, since it was looked up.
        const { tags } = await getMediaInfo(path);
        const hasLrc = (await getSidecar(path))?.kind === 'lrc';
        const offer = lyricsOffer(path, tags, hasLrc, match, replace);
        // Each write is tried even if the other fails, as in the Details panel.
        if (offer.lrc && match.synced) {
          try {
            await saveLrc(path, match.synced);
          } catch (e) {
            problems.push(`.lrc file: ${reasonOf(e)}`);
          }
        }
        if (offer.tag) {
          try {
            await saveTags(path, { lyrics: wordsOf(match) });
          } catch (e) {
            problems.push(`lyrics tag: ${reasonOf(e)}`);
          }
        }
      } catch (e) {
        problems = [reasonOf(e)];
      }
      const problem = problems.join(' ');
      setState((s) => ({
        ...s,
        done: s.done + 1,
        saved: s.saved + (problem ? 0 : 1),
        failed: problem ? [...s.failed, { path, reason: problem }] : s.failed,
      }));
    }
    setState((s) => ({ ...s, phase: 'saved' }));
  };

  return { ...state, start, stop, close, save };
};

export type LyricsBatch = ReturnType<typeof useLyricsBatch>;
