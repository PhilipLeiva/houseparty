// The page part of the smart playlists plugin. So far it only says that there is nothing to use yet.
import { HiSparkles } from 'react-icons/hi2';
import type { PagePlugin, PluginPage } from '../../../lib/pagePlugin';

const NOT_YET = <p className="px-1 text-sm text-slate-400">Smart playlists are still being built. There is nothing to set up yet.</p>;

const usePage = (): PluginPage => ({
  Icon: HiSparkles,
  settings: { summary: 'Not ready yet', content: NOT_YET },
  help: { summary: 'Not ready yet', content: NOT_YET },
});

const smartPlaylistsPage: PagePlugin = { id: 'smart-playlists', name: 'Smart playlists', usePage };
export default smartPlaylistsPage;
