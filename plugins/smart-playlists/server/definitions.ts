// The rules of each smart playlist, by the id of the playlist they fill, in DATA_DIR/smart-playlists.json. They cannot be
// made again, so a file that cannot be read is left alone.
import { existsSync, readFileSync } from 'node:fs';
import { saveJson } from '../../../server/plugin.ts';
import { parseDefinition, type Definition } from '../lib/rules.ts';

const VERSION = 1;

const load = (file: string): Map<string, Definition> => {
  const out = new Map<string, Definition>();
  if (!existsSync(file)) return out;
  const raw = JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown; playlists?: unknown } | null;
  if (raw?.version !== VERSION || typeof raw.playlists !== 'object' || !raw.playlists) throw new Error('unknown format');
  for (const [id, value] of Object.entries(raw.playlists)) {
    const definition = parseDefinition(value);
    if (typeof definition === 'string') throw new Error(definition);
    out.set(id, definition);
  }
  return out;
};

export const createDefinitions = (file: string) => {
  let all: ReadonlyMap<string, Definition> | undefined;
  try {
    all = load(file);
  } catch (e) {
    console.error('The rules of the smart playlists cannot be read, so none is filled:', (e as Error).message);
  }
  /** Throws if it cannot be saved; then nothing has changed. */
  const change = (edit: (next: Map<string, Definition>) => void) => {
    if (!all) throw new Error('The rules cannot be read');
    const next = new Map(all);
    edit(next);
    saveJson(file, { version: VERSION, playlists: Object.fromEntries(next) });
    all = next;
  };
  return {
    /** Undefined if they cannot be read. */
    all: () => all,
    set: (id: string, definition: Definition) => change((next) => next.set(id, definition)),
    remove: (ids: readonly string[]) => change((next) => ids.forEach((id) => next.delete(id))),
  };
};
