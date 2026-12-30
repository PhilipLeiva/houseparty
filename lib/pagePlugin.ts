// The page side of the contract between the app and its plugins (the server side is server/plugin.ts). A plugin's page part
// may use the app's components, hooks and lib; the app knows a plugin only by what is described here (a lint rule holds it to that).
import type { ComponentType, ReactNode, SVGProps } from 'react';
import type { Player } from '../hooks/usePlayer';
import type { Playlist } from './playlists';
import type { Health } from './runner';

/** The screens. All are the app's own: a plugin adds to them where its part belongs, and has none for itself. */
export type MainView = 'library' | 'party';
export type View = MainView | 'settings' | 'history' | 'help';

/** What the app gives a plugin. */
export interface PageHost {
  /** undefined while checking; null when there is no container. */
  health: Health | null | undefined;
  reloadHealth: () => void;
  player: Player;
  /** Opens a screen; in Settings and Help, `page` is the id of the plugin whose menu to open. Always the same function. */
  show: (view: View, page?: string) => void;
  /** Opens the Library with these files first. */
  showFiles: (paths: string[]) => void;
  /** The plugin's part of the settings as it was stored or imported, so not to be trusted. Undefined at first. */
  settings: unknown;
  /** Changes that part. What is under `local` in it stays in this browser. Always the same function. */
  saveSettings: (change: (settings: unknown) => unknown) => void;
}

/** One row of the History tab. */
export interface HistoryRow {
  key: string;
  at: number;
  pinned?: boolean;
  /** What the search looks in; the row is found when any of these matches. */
  texts: string[];
  /** How many entries it stands for, if not one. */
  size?: number;
  content: ReactNode;
}

/** One kind of entries on the History tab, such as uploads. */
export interface HistorySource {
  id: string;
  label: string;
  /** In the order to show them where there is no other kind. */
  rows: HistoryRow[];
  /** The rows under "Failed". */
  failed: HistoryRow[];
  onClear: () => void;
  /** Said while there is nothing. */
  empty: string;
  /** Said while nothing new is recorded. */
  off?: string;
  error?: string;
  /** For the small print under the list. */
  note?: string;
  /** Shown above the list. */
  above?: ReactNode;
}

/** A menu of Settings or a page of Help. */
export interface MenuPage {
  /** One line under its name in the list. */
  summary: string;
  content: ReactNode;
}

/** What a plugin is told where the user's playlists are shown. */
export interface PlaylistContext {
  playlists: readonly Playlist[];
  /** Reads the playlists again, after the server changed them. Always the same function. */
  reload: () => void;
  /** False while the screen is kept but not shown. */
  active: boolean;
}

/** A playlist whose files a plugin decides: the app offers no adding, removing or reordering. */
export interface FilledPlaylist {
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** What the Icon stands for, for screen readers. */
  kind: string;
  /** One line under the name, such as the rules that fill it. */
  line: string;
  /** Something to look at, said beside the number of files. */
  notice?: string;
  /** Said when it holds nothing. */
  empty: string;
  /** Said while it is on air. */
  onAir: string;
  /** Buttons for the open playlist. What needs a row of its own takes `basis-full`. */
  tools: ReactNode;
}

export interface PlaylistAddon {
  /** undefined: an ordinary playlist. */
  filled: (id: string) => FilledPlaylist | undefined;
  /** Shown under Create playlist. */
  create?: ReactNode;
}

/** Another way to put files in the library: one button beside Add files, and what it opens. */
export interface LibrarySource {
  /** On the button. */
  label: string;
  /** Ends the sentence "Add music and videos from this computer, ..." of an empty library. */
  hint: string;
  open: boolean;
  toggle: () => void;
  /** Shown above the files: what the button opened. While closed nothing, or a line about work that is going on. */
  content: ReactNode;
  /** Changes when it may have put files in the library. */
  changes: string | null;
}

/** Another font, size or spacing for the app's name at the top. What is left out stays as it is. */
export interface TitleFont {
  /** For CSS, so with its quotes. Loaded already. */
  family?: string;
  weight?: number;
  /** Times the usual size. */
  size?: number;
  /** Added between the letters, in em; less than 0 brings them closer. */
  spacing?: number;
}

/** What a plugin shows. */
export interface PluginPage {
  /** Stands for the plugin in the lists of Settings and Help, and on its button in the Library. */
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  settings: MenuPage;
  help: MenuPage;
  /** A hook, run while the History tab is open. */
  useHistory?: () => HistorySource;
  /** A hook, run where playlists are shown, with the container. */
  usePlaylistAddon?: (context: PlaylistContext) => PlaylistAddon;
  /** Only without a container: the header says whether this computer is set up; `ready` is what it then says. Leads to the help page. */
  setup?: { done: boolean; ready: string };
  library?: LibrarySource;
  /** Always the same object while nothing in it changes. The first plugin that gives one decides. */
  titleFont?: TitleFont;
}

export interface PagePlugin {
  /** The same as that of its server part. */
  id: string;
  name: string;
  /** A hook, run on every render of the app: it holds what must outlast a visit to another tab. */
  usePage: (host: PageHost) => PluginPage;
}
