// Playlists that fill themselves from rules, as a plugin. The rules are in lib/rules.ts, the design in
// docs/SMART_PLAYLISTS.md. The result is an ordinary playlist: the rest of the app does not know the difference.
import { randomInt } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readJson, send, type Plugin } from '../../../server/plugin.ts';
import { parseDefinition, type Definition } from '../lib/rules.ts';
import { createFiller, type Filler, type Timing } from './filler.ts';

const ADDRESS = '/api/smart-playlists';
/** Room for the most rules with every character escaped. */
const BODY_MAX = 64 * 1024;
const PREVIEW_FILES = 10;
const TIMING: Timing = { settleMs: 2000, everyMs: 3600_000, stepMs: 15_000 };

interface Body {
  op?: unknown;
  id?: unknown;
  name?: unknown;
  definition?: unknown;
}

/** What can be asked, once the files of rules and playlists are known to be readable. */
const answer = (body: Body | null, filler: Filler, host: Parameters<Plugin['create']>[0], res: ServerResponse) => {
  const wrong = (error: string, code = 400) => send(res, code, { error });
  const { definitions } = filler;
  const lists = host.playlists.read();
  const smart = definitions.all()!;
  const id = typeof body?.id === 'string' ? body.id : undefined;
  const known = id !== undefined && lists.some((p) => p.id === id) ? smart.get(id) : undefined;
  const reply = (of: string) => send(res, 200, { id: of, ...filler.status(of) });

  if (body?.op === 'reread') {
    filler.reread();
    return send(res, 200, filler.progress());
  }
  if (body?.op === 'preview' || body?.op === 'save') {
    if (body.id !== undefined && !known) return wrong('That smart playlist no longer exists', 404);
    const definition = parseDefinition(body.definition, (other) => lists.some((p) => p.id === other) && !smart.has(other));
    if (typeof definition === 'string') return wrong(definition);
    if (body.op === 'save' && known) {
      definitions.set(id!, definition);
      filler.fill(id);
      return reply(id!);
    }
    const { matched, paths, about } = filler.preview(definition);
    if (body.op === 'preview') {
      const files = paths.slice(0, PREVIEW_FILES).map((path) => ({ path, title: about(path)?.title, artist: about(path)?.artist }));
      return send(res, 200, { matched, files, ...filler.progress() });
    }
    const made = host.playlists.create(typeof body.name === 'string' ? body.name : '', paths);
    if ('error' in made) return wrong(made.error);
    // At once, so that nothing sees the playlist without its rules. If this fails it stays, as an ordinary one.
    definitions.set(made.id, definition);
    filler.note(made.id, { matched });
    return reply(made.id);
  }
  if (body?.op !== 'shuffle' && body?.op !== 'release') return wrong('Unknown action');
  if (!known) return wrong('That smart playlist no longer exists', 404);
  if (body.op === 'release') {
    definitions.remove([id!]);
    filler.forget(id!);
    return send(res, 200, { id });
  }
  if (known.order !== 'shuffle') return wrong('That playlist is not shuffled');
  const next: Definition = { ...known, seed: randomInt(0x1_0000_0000) };
  definitions.set(id!, next);
  filler.fill(id);
  return reply(id!);
};

export const smartPlaylistsPlugin = (timing: Partial<Timing> = {}): Plugin => ({
  id: 'smart-playlists',
  name: 'Smart playlists',
  create: (host) => {
    const filler = host.folders.dataDir ? createFiller(host, { ...TIMING, ...timing }) : undefined;

    const handle = async (req: IncomingMessage, res: ServerResponse) => {
      if (!filler) return send(res, 404, { error: 'No data folder to keep rules in' });
      let body: Body | null = null;
      if (req.method === 'POST') {
        if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
          return send(res, 415, { error: 'Content-Type must be application/json' });
        try {
          body = (await readJson(req, BODY_MAX)) as Body | null;
        } catch (e) {
          return send(res, 400, { error: (e as Error).message });
        }
      }
      // No await from here on: nothing else is saved in between.
      const smart = filler.definitions.all();
      if (!smart) return send(res, 500, { error: 'The rules of the smart playlists cannot be read' });
      try {
        if (req.method === 'POST') return answer(body, filler, host, res);
        const there = host.playlists.read().filter((p) => smart.has(p.id));
        const all = there.map(({ id }) => [id, { definition: smart.get(id), ...filler.status(id) }]);
        return send(res, 200, { playlists: Object.fromEntries(all), ...filler.progress() });
      } catch (e) {
        console.error('Smart playlists:', (e as Error).message);
        return send(res, 500, { error: 'The playlists or their rules could not be read or saved' });
      }
    };

    return {
      handle: async (req, res, path) => {
        if (path !== ADDRESS || (req.method !== 'GET' && req.method !== 'POST')) return false;
        await handle(req, res);
        return true;
      },
      close: filler?.close,
    };
  },
});

/** For plugins/index.ts. */
export const pluginFromEnv = (): Plugin => smartPlaylistsPlugin();
