import { Fragment, createElement } from 'react';
import type { PlaylistAddon, PlaylistContext, PluginPage } from '../lib/pagePlugin';

export type PlaylistPlugin = Pick<PluginPage, 'usePlaylistAddon'> & { id: string };

/** What the plugins add to the playlists, as one. `plugins` is the same list for as long as the page is open. */
export const usePlaylistAddons = (plugins: readonly PlaylistPlugin[], context: PlaylistContext): PlaylistAddon => {
  const addons = plugins.flatMap(({ id, usePlaylistAddon }) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks -- always the same plugins, in the same order
    usePlaylistAddon ? [{ id, ...usePlaylistAddon(context) }] : [],
  );
  return {
    filled: (playlist) => {
      for (const addon of addons) {
        const found = addon.filled(playlist);
        if (found) return found;
      }
      return undefined;
    },
    create: addons.map(({ id, create }) => createElement(Fragment, { key: id }, create)),
  };
};
