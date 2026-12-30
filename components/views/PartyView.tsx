import React, { useEffect, useState } from 'react';
import { useParty } from '../../hooks/useParty';
import { usePlaylistAddons, type PlaylistPlugin } from '../../hooks/usePlaylistAddons';
import { usePlaylists } from '../../hooks/usePlaylists';
import { useCoverTint } from '../../hooks/useCoverTint';
import { useStation } from '../../hooks/useStation';
import { serverStorage } from '../../lib/playlistStore';
import { artworkUrl, type Health } from '../../lib/runner';
import type { LibraryPlace } from '../LibraryTabs';
import LiveStation from '../LiveStation';
import SignInForm from '../SignInForm';
import { button, CARD } from '../ui';

interface Props {
  /** undefined while checking; null when there is no container server. */
  health: Health | null | undefined;
  reloadHealth: () => void;
  /** To the Library, or a place in it. */
  onLibrary: (place?: LibraryPlace) => void;
  /** False while another tab is shown: the view stays mounted, hidden, and stops polling. */
  active?: boolean;
  /** What may fill playlists. */
  plugins?: readonly PlaylistPlugin[];
}

/** The longest the view waits to show everything at once; after it, what has arrived is shown. */
const SETTLE_MS = 1500;

type PartyProps = { active: boolean; plugins: readonly PlaylistPlugin[]; onLibrary: Props['onLibrary'] };

/** The live radio and everything around a show, once its data is there. */
const Party: React.FC<PartyProps> = ({ active, plugins, onLibrary }) => {
  const playlists = usePlaylists(serverStorage);
  const station = useStation(true, active);
  const on = station.status?.live ? station.status.item : '';
  useCoverTint(active && on ? artworkUrl(on) : undefined);
  const { reload } = playlists;
  // Asked again on coming back to the tab: playlists are changed in the Library.
  useEffect(() => {
    if (active) reload();
  }, [active, reload]);
  const addon = usePlaylistAddons(plugins, { playlists: playlists.playlists, reload, active });
  const room = useParty(active);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);

  // Each part answers at its own pace; showing them as they come makes the page jump. One placeholder until all are in.
  const loading = !station.status || (!waited && (playlists.loading || !room.status));
  if (loading) return <div role="status" aria-label="Loading" className={`h-72 ${CARD} motion-safe:animate-pulse`} />;

  return (
    <LiveStation
      station={station}
      room={room}
      playlists={playlists.playlists}
      addon={addon}
      onPlaylists={(playlist) => onLibrary({ part: 'playlists', playlist })}
    />
  );
};

/** Why there is no radio here, and where the rest of the app is. */
const NoRadio: React.FC<{ title: string; onLibrary: () => void; children: React.ReactNode }> = ({ title, onLibrary, children }) => (
  <div className={`${CARD} px-5 sm:px-8 py-10 text-center`}>
    <p className="text-slate-100">{title}</p>
    <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">{children}</p>
    <button type="button" onClick={onLibrary} className={`mt-5 ${button('primary', 'md')}`}>
      Go to Library
    </button>
  </div>
);

const PartyView: React.FC<Props> = ({ health, reloadHealth, onLibrary, active = true, plugins = [] }) => (
  <div className="view-enter">
    {health === null && (
      <NoRadio title="Live radio needs the Docker container" onLibrary={() => onLibrary()}>
        So do listen links. Without it you can play files from this computer and keep playlists, on the Library tab.
      </NoRadio>
    )}
    {health &&
      (health.authRequired && !health.loggedIn ? (
        <SignInForm title="Sign in to use live radio" reload={reloadHealth} />
      ) : health.stream ? (
        <Party active={active} plugins={plugins} onLibrary={onLibrary} />
      ) : (
        <NoRadio title="Live radio is not set up on this server" onLibrary={() => onLibrary()}>
          The README has the steps. Your files and playlists are on the Library tab.
        </NoRadio>
      ))}
  </div>
);

export default PartyView;
