// The page's client for the plugin's part of the container API (../server).
import type { Definition } from '../lib/rules';

export interface Progress {
  /** Files whose tags have been read. */
  read: number;
  /** null while the library is not known. */
  total: number | null;
  unreadable: number;
  reading: boolean;
  /** ffprobe cannot be run. */
  broken: boolean;
}

export interface Filled {
  /** How many files match, also those over the limit. */
  matched?: number;
  waiting?: true;
  error?: string;
}

export interface Status extends Progress {
  playlists: Record<string, Filled & { definition: Definition }>;
}

export interface Preview extends Progress {
  matched: number;
  files: { path: string; title?: string; artist?: string }[];
}

const ADDRESS = '/api/smart-playlists';

const answer = async <T>(res: Response): Promise<T> => {
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? `The server did not answer (${res.status})`);
  return data;
};

export const getStatus = async (): Promise<Status> => answer(await fetch(ADDRESS));

const post = async <T>(body: object, signal?: AbortSignal): Promise<T> =>
  answer(await fetch(ADDRESS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }));

export const preview = (definition: object, id: string | undefined, signal: AbortSignal) =>
  post<Preview>({ op: 'preview', definition, id }, signal);
export const create = (name: string, definition: object) => post<{ id: string }>({ op: 'save', name, definition });
export const save = (id: string, definition: object) => post<{ id: string }>({ op: 'save', id, definition });
export const shuffle = (id: string) => post<{ id: string }>({ op: 'shuffle', id });
export const release = (id: string) => post<{ id: string }>({ op: 'release', id });
export const reread = () => post<Progress>({ op: 'reread' });

export const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not reach the server');
