import React, { useState } from 'react';
import type { LyricsBatch, LyricsProblem } from '../hooks/useLyricsBatch';
import { lyricsOffer, wordsOf } from '../lib/lyricsBatch';
import { trackName } from '../lib/playlists';
import Toggle from './Toggle';
import { button, CARD, PART_TITLE, TEXT } from './ui';

const tracks = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'track' : 'tracks'}`;

const Problems: React.FC<{ title: string; items: LyricsProblem[] }> = ({ title, items }) => (
  <details>
    <summary className="cursor-pointer rounded py-1 text-slate-400 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-emerald-300">
      {title}
    </summary>
    <ul aria-label={title} className="max-h-48 overflow-y-auto overscroll-contain rounded-xl bg-black/20 py-1">
      {items.map((p) => (
        <li key={p.path} className="px-3 py-1 [overflow-wrap:anywhere]">
          <bdi className="text-slate-300">{trackName(p.path)}</bdi>
          <span className="block text-xs text-slate-500">{p.reason}</span>
        </li>
      ))}
    </ul>
  </details>
);

interface Props {
  batch: LyricsBatch;
  /** The tracks the list shows now: the ones a new run would look up. */
  paths: string[];
  onClose: () => void;
}

/** "Look up lyrics" for a whole list: choose, wait, review what would be saved, save. Nothing is written before "Save". */
const LyricsBatchPanel: React.FC<Props> = ({ batch, paths, onClose }) => {
  const { phase, total, done, found, unsure, skipped, saved, failed } = batch;
  const [skipWithLyrics, setSkipWithLyrics] = useState(true);
  const [replace, setReplace] = useState(false);
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());

  const offered = found
    .map((f) => ({ ...f, offer: lyricsOffer(f.path, f.tags, f.hasLrc, f.match, replace) }))
    .filter((f) => f.offer.lrc || f.offer.tag);
  const chosen = offered.filter((f) => !unticked.has(f.path)).map((f) => f.path);
  const nothingNew = found.length - offered.length;

  const close = () => {
    batch.close();
    onClose();
  };
  const tick = (path: string, on: boolean) => {
    const next = new Set(unticked);
    if (on) next.delete(path);
    else next.add(path);
    setUnticked(next);
  };

  return (
    <section aria-label="Look up lyrics for many tracks" className={`${CARD} panel-swap mb-3 space-y-3 px-4 sm:px-6 py-4 text-sm`}>
      <h3 className={PART_TITLE}>Look up lyrics</h3>

      {phase === 'idle' && (
        <>
          <p className="text-slate-400">
            Sends the artist, title and length of each track to LRCLIB, a lyrics database with no key. You review the lyrics before anything
            is written. It takes about 5 seconds a track.
          </p>
          <Toggle
            label="Skip tracks with lyrics"
            description="Those with a lyrics tag or a .lrc file beside them"
            checked={skipWithLyrics}
            onChange={setSkipWithLyrics}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={close} className={button('quiet')}>
              Cancel
            </button>
            <button
              type="button"
              disabled={paths.length === 0}
              onClick={() => {
                setUnticked(new Set());
                setReplace(false);
                void batch.start(paths, skipWithLyrics);
              }}
              className={button('primary')}
            >
              Look up {tracks(paths.length)}
            </button>
          </div>
        </>
      )}

      {(phase === 'looking' || phase === 'saving') && (
        <>
          <p role="status" className="text-slate-300">
            {phase === 'looking' ? 'Looking up' : 'Saving'} {Math.min(done + 1, total)} of {total}…
            {phase === 'looking' && ' You can use the other tabs meanwhile; closing the page ends it.'}
          </p>
          <progress
            aria-label={phase === 'looking' ? 'Lyrics lookup progress' : 'Saving lyrics progress'}
            value={done}
            max={total}
            className="h-1.5 w-full accent-emerald-500"
          />
          {phase === 'looking' && (
            <div className="flex justify-end">
              <button type="button" onClick={batch.stop} className={button('secondary')}>
                Stop and review
              </button>
            </div>
          )}
        </>
      )}

      {phase === 'review' && (
        <>
          <p role="status" className="text-slate-300">
            {offered.length ? `Lyrics for ${tracks(offered.length)}.` : 'No lyrics to add.'}
            {nothingNew > 0 && ` ${tracks(nothingNew)} matched with nothing to add.`}
            {skipped > 0 && ` ${tracks(skipped)} skipped as having lyrics.`}
          </p>
          {found.length > 0 && (
            <Toggle
              label="Also replace a lyrics tag that differs"
              description="Off: only an empty lyrics tag is filled. An .lrc file that is already there is never replaced."
              checked={replace}
              onChange={setReplace}
            />
          )}
          {offered.length > 0 && (
            <ul aria-label="Lyrics to save" className="max-h-96 overflow-y-auto overscroll-contain rounded-xl bg-black/20 py-1">
              {offered.map((f) => (
                <li key={f.path}>
                  <label className="flex items-start gap-3 px-3 py-2 cursor-pointer hover:bg-white/5">
                    <input
                      type="checkbox"
                      checked={!unticked.has(f.path)}
                      onChange={(e) => tick(f.path, e.target.checked)}
                      className="mt-0.5 w-4 h-4 shrink-0 accent-emerald-500"
                    />
                    <span dir="auto" className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <span className="block text-slate-200">{f.tags.title || trackName(f.path)}</span>
                      <span className="block text-xs text-slate-500">
                        {[f.match.title, f.match.artist, f.match.album, 'LRCLIB'].filter(Boolean).join(' · ')}
                      </span>
                      {f.offer.lrc && <span className="block text-xs text-slate-400">Timed lyrics: a new .lrc file beside the track</span>}
                      {!f.match.synced && !f.hasLrc && (
                        <span className="block text-xs text-slate-400">Words only: no timed lyrics for a recording of this length</span>
                      )}
                      {f.offer.tag && (
                        <span className="block text-xs text-slate-400">
                          Lyrics tag: {f.tags.lyrics?.trim() ? 'replaced' : 'filled in'} ({wordsOf(f.match).split('\n').length} lines)
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {unsure.length > 0 && <Problems title={`${tracks(unsure.length)} without a sure match`} items={unsure} />}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={close} className={button('quiet')}>
              Close without saving
            </button>
            {offered.length > 0 && (
              <button
                type="button"
                disabled={chosen.length === 0}
                onClick={() => batch.save(chosen, replace)}
                className={button('primary')}
              >
                Save {tracks(chosen.length)}
              </button>
            )}
          </div>
        </>
      )}

      {phase === 'saved' && (
        <>
          <p role="status" className={failed.length ? TEXT.warn : TEXT.ok}>
            Saved lyrics for {tracks(saved)}.{failed.length > 0 && ` ${tracks(failed.length)} could not be saved.`}
          </p>
          {failed.length > 0 && <Problems title="Not saved" items={failed} />}
          <div className="flex justify-end">
            <button type="button" onClick={close} className={button('secondary')}>
              Done
            </button>
          </div>
        </>
      )}
    </section>
  );
};

export default LyricsBatchPanel;
