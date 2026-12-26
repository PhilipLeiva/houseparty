// The plugin's menu in Settings: how far the reading of tags is.
import { useCallback, useEffect, useState } from 'react';
import Group from '../../../components/Group';
import { ACTION_BUTTON, ACTION_ROW, button, CELL, TEXT } from '../../../components/ui';
import { getStatus, message, reread, type Progress } from './api';
import { progressNote } from './RuleForm';

const EVERY_MS = 2000;

const Settings = ({ server }: { server: boolean }) => {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState('');

  const look = useCallback(async () => {
    try {
      setProgress(await getStatus());
      setError('');
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    if (!server) return;
    const first = setTimeout(() => void look(), 0);
    const timer = setInterval(() => void look(), EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [server, look]);

  if (!server) return <p className="px-1 text-sm text-slate-400">Smart playlists need the container, signed in.</p>;

  const again = async () => {
    try {
      const next = await reread();
      setProgress(next);
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <Group title="Tags" footer="The rules look at each file's tags. A file is read again when it changes.">
      <div className={`${CELL} space-y-1 text-sm text-slate-300`}>
        <p role="status">
          {!progress
            ? 'Looking…'
            : progressNote(progress) ||
              `The tags of ${progress.read.toLocaleString()} of ${(progress.total ?? 0).toLocaleString()} files are read.`}
        </p>
        {progress && progress.unreadable > 0 && (
          <p className={TEXT.warn}>
            {progress.unreadable.toLocaleString()} {progress.unreadable === 1 ? 'file' : 'files'} could not be read.
          </p>
        )}
        {error && (
          <p role="alert" className={TEXT.error}>
            {error}
          </p>
        )}
      </div>
      <div className={`${CELL} ${ACTION_ROW}`}>
        <button
          type="button"
          onClick={() => void again()}
          disabled={progress?.reading}
          className={`${button('secondary', 'md')} ${ACTION_BUTTON}`}
        >
          Read all tags again
        </button>
        <span className="text-xs text-slate-500">For tags changed by another program that kept the file's date.</span>
      </div>
    </Group>
  );
};

export default Settings;
