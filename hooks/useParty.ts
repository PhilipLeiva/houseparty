import { useCallback, useEffect, useState } from 'react';
import type { PartyCommand, PartyStatus } from '../lib/party';
import { getParty, sendParty } from '../lib/runner';

const POLL_MS = 3000;

/** The listeners' chat and requests, refreshed while the page is open (not while `active` is false). */
export const useParty = (active = true) => {
  const [status, setStatus] = useState<PartyStatus | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!active) return;
    const load = () => getParty().then(setStatus, () => undefined);
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [active]);

  const send = useCallback(async (command: PartyCommand): Promise<boolean> => {
    try {
      setStatus(await sendParty(command));
      setError('');
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach the server');
      return false;
    }
  }, []);

  return { status, error, send };
};

export type PartyRoom = ReturnType<typeof useParty>;
