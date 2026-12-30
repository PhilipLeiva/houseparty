import React, { useEffect, useState } from 'react';
import { HiForward, HiStop } from 'react-icons/hi2';
import type { Station } from '../hooks/useStation';
import { clock } from '../lib/clock';
import { artworkUrl, type StreamStatus } from '../lib/runner';
import StreamHealth from './StreamHealth';
import Thumb from './Thumb';
import { button, CARD } from './ui';

/** How far the track is, counted on between two answers of the server. */
const TrackTime: React.FC<{ status: StreamStatus }> = ({ status }) => {
  const { elapsed = 0, length = 0 } = status;
  const [passed, setPassed] = useState(0);
  useEffect(() => {
    const from = performance.now();
    const count = () => setPassed((performance.now() - from) / 1000);
    count();
    const timer = setInterval(count, 500);
    return () => clearInterval(timer);
  }, [status]);
  const heard = elapsed + passed;
  const time = Math.max(0, length ? Math.min(heard, length) : heard);
  return (
    <div>
      <div
        role="progressbar"
        aria-label="Time in the track"
        aria-valuemin={0}
        aria-valuemax={Math.round(length) || undefined}
        aria-valuenow={Math.round(time)}
        aria-valuetext={length ? `${clock(time)} of ${clock(length)}` : clock(time)}
        className="h-1.5 overflow-hidden rounded-full bg-white/20"
      >
        <div
          className="h-full rounded-full bg-white transition-transform duration-500 ease-linear"
          style={{ transform: `translateX(${length ? (time / length) * 100 - 100 : -100}%)` }}
        />
      </div>
      <p className="mt-2 flex justify-between gap-3 text-xs text-slate-400 tabular-nums">
        <span aria-hidden="true">{clock(time)}</span>
        {/* The music is sent some seconds ahead, so the track before is still heard for a moment. */}
        {heard < 0 && <span className="text-slate-200">{`Listeners hear it in ${Math.ceil(-heard)} s`}</span>}
        <span aria-hidden="true">{length > 0 && `-${clock(length - time)}`}</span>
      </p>
    </div>
  );
};

/** The stage while a show is on: the track, how far it is, Skip and Stop, and how the stream is doing. */
const OnAir: React.FC<{ status: StreamStatus; problem: string; send: Station['send'] }> = ({ status, problem, send }) => {
  const show = status.name && status.name.toLowerCase() !== 'radio' ? status.name : '';
  return (
    <section aria-label="Live stream" className={`overflow-hidden ${CARD} text-left`}>
      {/* Stop ends the show for everyone, so it stays away from the buttons used all the time. */}
      <div className="flex items-center gap-3 border-b border-white/10 py-3 pl-5 pr-2 sm:pl-8 sm:pr-5">
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-400">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[13px] font-medium text-white">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-red-400 animate-pulse" />
            On air
          </span>
          <span className="tabular-nums">{status.listeners} listening</span>
        </p>
        <button type="button" onClick={() => send({ action: 'stop' })} className={`${button('quietDanger', 'md')} shrink-0`}>
          <HiStop aria-hidden="true" className="w-4 h-4" /> Stop stream
        </button>
      </div>

      {/* The cover stands beside the title on a phone, and beside everything on a wider screen. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-5 px-5 py-5 sm:gap-x-8 sm:px-8 sm:py-8">
        <span className="grid aspect-square w-24 place-items-center self-start overflow-hidden rounded-2xl bg-white/10 shadow-[0_6px_24px_#0008] sm:row-span-2 sm:w-56">
          <Thumb src={status.item && artworkUrl(status.item)} iconSize="w-10 h-10 sm:w-14 sm:h-14" />
        </span>
        <div className="min-w-0 self-center">
          <p className="flex text-xs font-semibold text-slate-400">
            {show && (
              <span dir="auto" className="truncate">
                {show}
              </span>
            )}
            <span className="shrink-0 whitespace-pre">
              {show && ' · '}
              {status.index + 1} of {status.count}
            </span>
          </p>
          <h3
            dir="auto"
            title={status.title}
            className="mt-1 line-clamp-3 pb-0.5 text-left text-xl leading-tight font-semibold tracking-tight text-white wrap-anywhere sm:text-3xl"
          >
            {status.title || 'Starting…'}
          </h3>
          {status.artist && (
            <p dir="auto" title={status.artist} className="mt-0.5 line-clamp-2 text-left text-slate-400 wrap-anywhere sm:text-lg">
              {status.artist}
            </p>
          )}
        </div>
        <div className="col-span-2 min-w-0 self-end sm:col-span-1 sm:col-start-2">
          <TrackTime status={status} />
          <div className="mt-3 flex items-start gap-4">
            <button
              type="button"
              title="Skip to the next track"
              onClick={() => void send({ action: 'skip' })}
              className={button('primary', 'md')}
            >
              <HiForward aria-hidden="true" className="w-4 h-4" /> Skip
            </button>
            <div className="min-w-0 flex-1 pt-2.5">
              <StreamHealth health={status.health} />
            </div>
          </div>
          {problem && (
            <p role="alert" className="mt-4 text-sm text-red-400 wrap-anywhere">
              {problem}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

export default OnAir;
