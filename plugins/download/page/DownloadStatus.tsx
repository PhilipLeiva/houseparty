import React from 'react';
import { HiXMark } from 'react-icons/hi2';
import { button, CARD, ICON_BUTTON, TEXT } from '../../../components/ui';
import { keptFiles, runStage, stageLine } from '../lib/progress';
import RunProgress from './RunProgress';
import type { RunJob } from './useRunJob';

interface Props {
  job: RunJob;
  onOpen: () => void;
  onDismiss: () => void;
  onShowFiles: (paths: string[]) => void;
}

const said = ({ status, lines, made }: RunJob) => {
  if (status === 'running') return 'Downloading';
  if (status === 'failed') return <span className={TEXT.error}>The download failed</span>;
  if (status === 'cancelled') return 'Download cancelled';
  if (made.length && keptFiles(lines, made).length === made.length) return 'Already downloaded';
  return made.length ? `${made.length.toLocaleString()} ${made.length === 1 ? 'file' : 'files'} downloaded` : 'Download finished';
};

/** In place of the panel while that is closed: the run that is going on, or how it ended. */
const DownloadStatus: React.FC<Props> = ({ job, onOpen, onDismiss, onShowFiles }) => {
  const running = job.status === 'running';
  const stage = running ? runStage(job.lines) : null;
  return (
    <section aria-label="Download status" className={`mb-4 ${CARD} px-4 sm:px-6 py-4 text-left`}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-sm text-slate-100">
          {/* Read out when it starts and ends, not at every percent. */}
          <p role="status" className={running ? 'sr-only' : undefined}>
            {said(job)}
          </p>
          {running && <p className="tabular-nums">{stageLine(stage, true)}</p>}
        </div>
        {job.status === 'done' && job.made.length > 0 ? (
          <button type="button" onClick={() => onShowFiles(job.made)} className={button()}>
            Show files
          </button>
        ) : (
          <button type="button" onClick={onOpen} className={button()}>
            Details
          </button>
        )}
        {!running && (
          <button type="button" onClick={onDismiss} aria-label="Close download status" title="Close" className={ICON_BUTTON}>
            <HiXMark aria-hidden="true" className="w-5 h-5" />
          </button>
        )}
      </div>
      {running && (
        <div className="mt-3">
          <RunProgress percent={stage?.percent} />
        </div>
      )}
    </section>
  );
};

export default DownloadStatus;
