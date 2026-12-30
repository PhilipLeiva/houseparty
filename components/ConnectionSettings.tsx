import React, { useState } from 'react';
import { logout, type Health } from '../lib/runner';
import Group from './Group';
import Message from './Message';
import { button, CELL } from './ui';

interface Props {
  /** undefined while checking; null when there is no container server. */
  health: Health | null | undefined;
  onSignedOut: () => void;
}

/** What this page is served by, and the way out for who had to sign in. */
const ConnectionSettings: React.FC<Props> = ({ health, onSignedOut }) => {
  const [error, setError] = useState<string | null>(null);
  if (health === undefined) return null;
  const locked = health !== null && !health.loggedIn;
  const folder = health?.hostDownloadDir ?? health?.downloadDir;

  const signOut = async () => {
    setError(null);
    const ok = await logout().then(
      (res) => res.ok,
      () => false,
    );
    if (ok) onSignedOut();
    else setError('Could not sign out. Check that HouseParty is running, then try again.');
  };

  return (
    <Group title="Connection" footer={health ? undefined : 'Without the container this page plays only files you open on this computer.'}>
      <div className={`${CELL} flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm`}>
        <span className="text-slate-100">Container</span>
        <span className="text-slate-400">{!health ? 'Not connected' : locked ? 'Waiting for you to sign in' : 'Connected'}</span>
      </div>
      {folder && (
        <div className={`${CELL} flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm`}>
          <span className="text-slate-100">Library folder</span>
          <span className="min-w-0 break-all font-mono text-xs text-slate-400">{folder}</span>
        </div>
      )}
      {health?.authRequired && !locked && (
        <div className={CELL}>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <span className="text-sm text-slate-100">Signed in on this browser</span>
            <button type="button" onClick={() => void signOut()} className={button()}>
              Sign out
            </button>
          </div>
          <Message message={error ? { text: error, ok: false } : null} className="mt-2" />
        </div>
      )}
    </Group>
  );
};

export default ConnectionSettings;
