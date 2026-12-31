import { useCallback, useEffect, useState } from 'react';
import Footer from './components/Footer';
import Header from './components/Header';
import type { LibraryPlace } from './components/LibraryTabs';
import MenuPages from './components/MenuPages';
import PlayerBar from './components/PlayerBar';
import SignInForm from './components/SignInForm';
import AppHelpView from './components/views/AppHelpView';
import AppSettingsView from './components/views/AppSettingsView';
import HistoryView from './components/views/HistoryView';
import LibraryView from './components/views/LibraryView';
import PartyView from './components/views/PartyView';
import { useBatchLookup } from './hooks/useBatchLookup';
import { useTabTint } from './hooks/useCoverTint';
import { useFiles } from './hooks/useFiles';
import { useHealth } from './hooks/useHealth';
import { useLocalFiles } from './hooks/useLocalFiles';
import { useLyricsBatch } from './hooks/useLyricsBatch';
import { usePlayer } from './hooks/usePlayer';
import { usePluginPage } from './hooks/usePluginPage';
import { useSettings } from './hooks/useSettings';
import { useUploads } from './hooks/useUploads';
import { useResolvedTheme } from './hooks/useTheme';
import type { MainView, PagePlugin, View } from './lib/pagePlugin';
import { syncStripColor } from './lib/stripColor';
import { TAB_COLORS } from './lib/tabColors';

/** `plugins` is fixed for as long as the page is open: their hooks run on every render, in this order. */
const App = ({ plugins: installed = [] }: { plugins?: readonly PagePlugin[] }) => {
  const [view, setView] = useState<View>('library');
  // The main tab to return to when Help, History and the other screens are closed.
  const [home, setHome] = useState<MainView>('library');
  // The page of Settings or Help that is open: 'app', a plugin's, or none yet.
  const [menuPage, setMenuPage] = useState<string | null>(null);
  // Party stays mounted once opened, hidden on other tabs, so coming back to it does not load it from blank again.
  const [partyOpened, setPartyOpened] = useState(false);
  // Files the Library was asked to show first; until another tab, or a plugin's part of the Library, is opened.
  const [shownFiles, setShownFiles] = useState<string[]>([]);
  // Kept here so the open playlist is still open after a visit to another tab.
  const [libraryPlace, setLibraryPlace] = useState<LibraryPlace>({ part: 'tracks' });
  const show = useCallback((next: View, page?: string) => {
    if (next !== 'settings' && next !== 'history' && next !== 'help') setHome(next);
    if (next !== 'library') setShownFiles([]);
    if (next === 'party') setPartyOpened(true);
    setMenuPage(page ?? null);
    setView(next);
  }, []);
  const showFiles = useCallback(
    (paths: string[]) => {
      show('library');
      setShownFiles(paths);
      setLibraryPlace({ part: 'tracks' });
      window.scrollTo({ top: 0 });
    },
    [show],
  );
  const { app: settings, plugins: pluginSettings, update, updatePlugin, reset, exportText, importFrom } = useSettings();
  const { health, reload: reloadHealth } = useHealth();
  const container = Boolean(health);
  // Settings and Help open without signing in; the other tabs hold what the access key protects.
  const locked = Boolean(health?.authRequired && !health.loggedIn);
  const player = usePlayer();
  // Kept here so files you opened stay open while you switch tabs.
  const localFiles = useLocalFiles();
  const files = useFiles();
  const uploads = useUploads(settings.keepUploads);
  const batch = useBatchLookup();
  const lyrics = useLyricsBatch();
  const host = { health, reloadHealth, player, show, showFiles };
  // eslint-disable-next-line react-hooks/rules-of-hooks -- always the same plugins, in the same order
  const plugins = installed.map((plugin) => usePluginPage(plugin, host, pluginSettings, updatePlugin));
  const sources = plugins.flatMap(({ id, Icon, library }) =>
    library
      ? [
          {
            ...library,
            id,
            Icon,
            toggle: () => {
              setShownFiles([]);
              library.toggle();
            },
          },
        ]
      : [],
  );
  const titleFont = plugins.find((p) => p.titleFont)?.titleFont;
  const resolvedTheme = useResolvedTheme(settings.theme);
  useTabTint(TAB_COLORS[view]);
  useEffect(syncStripColor, [resolvedTheme]); // the Dark theme dims the colors, so the strip changes too

  return (
    // No background of its own: the body draws the colors, so that an iPhone's status bar strip follows them (index.css).
    // `cover-dim` tells the stylesheet that the Dark theme is on.
    <div
      className={`min-h-screen flex flex-col text-violet-100 font-sans selection:bg-blue-500/30 ${resolvedTheme === 'dark' ? 'cover-dim' : ''}`}
    >
      {/* The colors of the open tab, or of the cover on air while the Party tab shows a live show (hooks/useCoverTint.ts). */}
      <div className="relative w-full flex-1 max-w-4xl mx-auto px-4 py-6 sm:py-12 md:py-20">
        <Header
          view={view}
          home={home}
          show={show}
          plugins={plugins}
          standalone={health === null}
          title={settings.title}
          titleFont={titleFont}
        />
        <main className="cover-tint">
          {view === 'help' && (
            <MenuPages
              title="Help"
              app={{
                summary: 'Library, uploads, Party',
                content: <AppHelpView container={container} locked={locked} uploadMax={health?.uploadMaxBytes} />,
              }}
              plugins={plugins.map(({ id, name, Icon, help }) => ({ id, name, Icon, ...help }))}
              open={menuPage}
              onOpen={setMenuPage}
            />
          )}
          {view === 'settings' && (
            <MenuPages
              title="Settings"
              app={{
                summary: container ? 'Appearance, uploads, backup' : 'Appearance, backup',
                content: (
                  <AppSettingsView
                    health={health}
                    onSignedOut={() => {
                      player.close();
                      reloadHealth();
                    }}
                    settings={settings}
                    titleFont={titleFont}
                    update={update}
                    onReset={reset}
                    exportText={exportText}
                    plugins={plugins.map((p) => p.id)}
                    importFrom={importFrom}
                    backup={health?.backup ? { folder: health.hostBackupDir ?? null } : null}
                  />
                ),
              }}
              plugins={plugins.map(({ id, name, Icon, settings: menu }) => ({ id, name, Icon, ...menu }))}
              open={menuPage}
              onOpen={setMenuPage}
            />
          )}
          {locked && view !== 'help' && view !== 'settings' && <SignInForm onSignedIn={reloadHealth} />}
          {!locked && view === 'history' && (
            <HistoryView
              health={health}
              keepUploads={settings.keepUploads}
              arrived={uploads.arrived}
              onShowFiles={showFiles}
              plugins={plugins}
            />
          )}
          {!locked && view === 'library' && (
            <LibraryView
              health={health}
              player={player}
              files={files}
              localFiles={localFiles}
              uploads={uploads}
              batch={batch}
              lyrics={lyrics}
              plugins={plugins}
              sources={sources}
              shown={shownFiles}
              hideLrc={settings.hideLrc}
              place={libraryPlace}
              onPlace={setLibraryPlace}
            />
          )}
          {!locked && (view === 'party' || partyOpened) && (
            <div hidden={view !== 'party'}>
              <PartyView
                health={health}
                onLibrary={(place) => {
                  show('library');
                  if (place) setLibraryPlace(place);
                  window.scrollTo({ top: 0 });
                }}
                active={view === 'party'}
                plugins={plugins}
              />
            </div>
          )}
        </main>
        <Footer />
      </div>
      <PlayerBar player={player} />
    </div>
  );
};

export default App;
