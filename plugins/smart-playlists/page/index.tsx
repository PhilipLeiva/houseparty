// The page part of the smart playlists plugin: its part of the Playlists section, its menu in Settings and its Help.
import { HiSparkles } from 'react-icons/hi2';
import type { PageHost, PagePlugin, PluginPage } from '../../../lib/pagePlugin';
import Help from './Help';
import { useSmartPlaylists } from './Playlists';
import Settings from './Settings';

const usePage = ({ health }: PageHost): PluginPage => ({
  Icon: HiSparkles,
  settings: { summary: 'Reading tags', content: <Settings server={Boolean(health?.ok && health.loggedIn)} /> },
  help: { summary: 'Rules and templates', content: <Help /> },
  usePlaylistAddon: useSmartPlaylists,
});

const smartPlaylistsPage: PagePlugin = { id: 'smart-playlists', name: 'Smart playlists', usePage };
export default smartPlaylistsPage;
