import React, { useState } from 'react';
import { getReport } from '../lib/runner';
import CopyButton from './CopyButton';
import Group from './Group';
import Message from './Message';
import { button, CELL } from './ui';

const NEW_ISSUE = 'https://github.com/PhilipLeiva/houseparty/issues/new';

/** Settings section with the report the host may paste into an issue. They read it first; the app sends nothing. */
const ReportPanel: React.FC = () => {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState('');
  const [error, setError] = useState<string | null>(null);

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      setReport(await getReport());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Group title="Report to the creator" footer="HouseParty sends nothing. Issues on GitHub are public: anyone can read what you paste.">
      <div className={CELL}>
        <p className="text-sm text-slate-100">How HouseParty is doing here</p>
        <p className="mt-1 mb-3 text-xs text-slate-400">
          The version, plugins, roughly how large your library is and how much you have been on air, and stream trouble. No names of tracks,
          playlists or people.
        </p>
        {report && (
          <pre className="mb-3 whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-black/20 p-3 font-mono text-xs text-slate-300 select-text">
            {report}
          </pre>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {report ? (
            <>
              <CopyButton
                text={report}
                label="Copy a report"
                done="Report copied"
                failed="Could not copy. Select the report and copy it by hand."
              />
              <a href={NEW_ISSUE} target="_blank" rel="noreferrer" className="text-xs text-slate-300 underline hover:text-white">
                Open a new issue on GitHub
              </a>
            </>
          ) : (
            <button type="button" onClick={() => void make()} disabled={busy} className={button()}>
              {busy ? 'Making the report…' : 'Show the report'}
            </button>
          )}
        </div>
        <Message message={error ? { ok: false, text: error } : null} className="mt-3" />
      </div>
    </Group>
  );
};

export default ReportPanel;
