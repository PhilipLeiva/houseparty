// Playlists that fill themselves from rules, as a plugin. So far only the rules (lib/rules.ts): see docs/SMART_PLAYLISTS.md.
import type { Plugin } from '../../../server/plugin.ts';

export const smartPlaylistsPlugin: Plugin = {
  id: 'smart-playlists',
  name: 'Smart playlists',
  create: () => ({ handle: () => false }),
};

/** For plugins/index.ts. */
export const pluginFromEnv = (): Plugin => smartPlaylistsPlugin;
