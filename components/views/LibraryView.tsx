import React, { Fragment, useEffect, useRef, useState } from 'react';
import { HiMicrophone, HiPlus, HiTag } from 'react-icons/hi2';
import type { BatchLookup } from '../../hooks/useBatchLookup';
import type { Files } from '../../hooks/useFiles';
import type { LocalFiles } from '../../hooks/useLocalFiles';
import type { LyricsBatch } from '../../hooks/useLyricsBatch';
import type { Player } from '../../hooks/usePlayer';
import { usePlaylistAddons, type PlaylistPlugin } from '../../hooks/usePlaylistAddons';
import { usePlaylists } from '../../hooks/usePlaylists';
import type { Uploads } from '../../hooks/useUploads';
import { isVideo, MEDIA_TYPES, mediaType } from '../../lib/media';
import { serverStorage } from '../../lib/playlistStore';
import { deleteFile, type Health } from '../../lib/runner';
import { useTrackSearch } from '../../hooks/useTrackSearch';
import { searchNote } from '../../lib/search';
import BatchLookupPanel from '../BatchLookupPanel';
import FileList from '../FileList';
import LibraryPlaylists from '../LibraryPlaylists';
import LibraryTabs, { type LibraryPlace } from '../LibraryTabs';
import LocalLibrary from '../LocalLibrary';
import LyricsBatchPanel from '../LyricsBatchPanel';
import SearchField from '../SearchField';
import SourceButton, { type ShownSource } from '../SourceButton';
import UploadPanel from '../UploadPanel';
import { button, CARD, SECTION_TITLE } from '../ui';

interface Props {
  /** undefined while checking; null when there is no container server. */
  health: Health | null | undefined;
  player: Player;
  files: Files;
  localFiles: LocalFiles;
  uploads: Uploads;
  batch: BatchLookup;
  lyrics: LyricsBatch;
  /** What plugins offer to put files here. */
  sources?: readonly ShownSource[];
  /** Files asked to be shown: they come first and are marked. */
  shown: string[];
  /** The setting that leaves .lrc files out of the list. */
  hideLrc?: boolean;
  /** What may add to the playlists. */
  plugins?: readonly PlaylistPlugin[];
  /** What of the library is on view. */
  place: LibraryPlace;
  onPlace: (place: LibraryPlace) => void;
}

const TYPES = Object.keys(MEDIA_TYPES).join(',');
/** Files arrive in quick succession; the list is read again once, shortly after the last. */
const SETTLE_MS = 800;

/** The files in the container: play them, queue them, put them in playlists, save them or move them to the trash. */
const Library: React.FC<Omit<Props, 'health' | 'localFiles'>> = ({
  player,
  files: library,
  uploads,
  batch,
  lyrics,
  sources = [],
  shown,
  hideLrc,
  plugins = [],
  place,
  onPlace,
}) => {
  const { files: all, total, ok, reload, forget } = library;
  const files = hideLrc ? all.filter((f) => !/\.lrc$/i.test(f.path)) : all;
  const hidden = all.length - files.length;
  const playlists = usePlaylists(serverStorage);
  const addon = usePlaylistAddons(plugins, { playlists: playlists.playlists, reload: playlists.reload, active: true });
  // A file cannot be put into a playlist that is filled for you.
  const ownPlaylists = { ...playlists, playlists: playlists.playlists.filter((p) => !addon.filled(p.id)) };
  const changes = sources.map((s) => s.changes).join();
  useEffect(reload, [reload, changes]);
  const { arrived, add } = uploads;
  const seen = useRef(arrived);
  useEffect(() => {
    if (seen.current === arrived) return;
    const timer = setTimeout(() => {
      seen.current = arrived;
      reload();
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [arrived, reload]);

  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [folders, setFolders] = useState(false);
  const drop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setOver(false);
    const given = [...e.dataTransfer.items]
      .filter((i) => i.kind === 'file')
      .map((i) => ({ file: i.getAsFile(), folder: i.webkitGetAsEntry?.()?.isDirectory }));
    setFolders(given.some((g) => g.folder));
    add(given.flatMap((g) => (g.file && !g.folder ? [g.file] : [])));
  };

  /** Move a file to the trash, then show it gone: in the list, in playlists and in the queue. */
  const trash = async (path: string): Promise<string | null> => {
    try {
      await deleteFile(path);
    } catch (e) {
      return e instanceof Error ? e.message : 'Could not delete the file';
    }
    const index = player.queue.tracks.findIndex((t) => t.file === path);
    if (index >= 0) player.remove(index);
    forget(path);
    playlists.reload();
    return null;
  };

  // A file that was there before a run keeps its old date, so by date alone it could be far down.
  const first = new Set(shown);
  const ordered = first.size ? [...files.filter((f) => first.has(f.path)), ...files.filter((f) => !first.has(f.path))] : files;
  const [query, setQuery] = useState('');
  const search = useTrackSearch(
    query,
    files.filter((f) => mediaType(f.path)).map((f) => f.path),
  );
  const listed = search.active ? ordered.filter((f) => search.matches(f.path)) : ordered;
  const note = search.active ? searchNote(listed.length, files.length, 'file', search.reading) : '';
  // A run that is under way, or waiting to be reviewed, is shown again on coming back to this tab.
  const [tagging, setTagging] = useState(false);
  const songs = listed.map((f) => f.path).filter((path) => mediaType(path) && !isVideo(path));
  const withPlaylists = playlists.available || playlists.loading;
  const inPlaylists = withPlaylists && place.part === 'playlists';
  const showTagging = tagging || batch.phase !== 'idle';
  const [lyricing, setLyricing] = useState(false);
  const showLyricing = lyricing || lyrics.phase !== 'idle';

  return (
    <section
      aria-labelledby="library-heading"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={drop}
      className={`min-h-80 rounded-3xl text-left transition-shadow ${over ? 'ring-2 ring-emerald-400 ring-offset-8 ring-offset-transparent' : ''}`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-1">
        <h2 id="library-heading" className={SECTION_TITLE}>
          Library {ok !== null && <span className="font-normal text-slate-400">{(total - hidden).toLocaleString()}</span>}
        </h2>
        <div className="ml-auto flex gap-2">
          {!inPlaylists && songs.length > 0 && (
            <button
              type="button"
              // A run that has started is ended from its own panel.
              onClick={() => batch.phase === 'idle' && setTagging(!tagging)}
              aria-expanded={showTagging}
              aria-label="Look up tags"
              title="Look up tags for the tracks listed"
              className={button('secondary', 'md')}
            >
              <HiTag aria-hidden="true" className="w-4 h-4" /> <span className="hidden sm:inline">Tags</span>
            </button>
          )}
          {!inPlaylists && songs.length > 0 && (
            <button
              type="button"
              // As for tags: a run that has started is ended from its own panel.
              onClick={() => lyrics.phase === 'idle' && setLyricing(!lyricing)}
              aria-expanded={showLyricing}
              aria-label="Look up lyrics"
              title="Look up lyrics for the tracks listed"
              className={button('secondary', 'md')}
            >
              <HiMicrophone aria-hidden="true" className="w-4 h-4" /> <span className="hidden sm:inline">Lyrics</span>
            </button>
          )}
          {sources.map((source) => (
            <SourceButton key={source.id} source={source} />
          ))}
          <button type="button" onClick={() => input.current?.click()} className={button('secondary', 'md')}>
            <HiPlus aria-hidden="true" className="w-4 h-4" /> {over ? 'Drop to add' : 'Add files'}
          </button>
        </div>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={TYPES}
          aria-label="Files to add"
          onChange={(e) => {
            setFolders(false);
            add([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
      {withPlaylists && <LibraryTabs place={place} onPlace={onPlace} />}
      {folders && (
        <p role="alert" className="mb-3 px-1 text-sm text-amber-300">
          Folders cannot be added. Open the folder and choose the files in it.
        </p>
      )}
      {sources.map(({ id, content }) => (
        <Fragment key={id}>{content}</Fragment>
      ))}
      {uploads.items.length > 0 && <UploadPanel uploads={uploads} />}
      {ok === false && (
        <p role="alert" className="mb-3 px-1 text-sm text-red-400">
          The files could not be read.{' '}
          <button type="button" onClick={reload} className="underline decoration-dotted cursor-pointer">
            Try again
          </button>
        </p>
      )}
      {!inPlaylists && total > all.length && (
        <p role="status" className="mb-3 px-1 text-sm text-slate-400">
          Showing the newest {files.length.toLocaleString()} of {(total - hidden).toLocaleString()} files.
        </p>
      )}
      {inPlaylists && playlists.loading && <div role="status" aria-label="Loading" className={`h-72 ${CARD} motion-safe:animate-pulse`} />}
      {inPlaylists && playlists.available && (
        <LibraryPlaylists
          files={all}
          partial={ok !== true || total > all.length}
          player={player}
          store={playlists}
          addon={addon}
          opened={place.playlist}
          onOpen={(playlist) => onPlace({ part: 'playlists', playlist })}
        />
      )}
      {!inPlaylists && ok === null && <div role="status" aria-label="Loading" className={`h-72 ${CARD} motion-safe:animate-pulse`} />}
      {!inPlaylists && ok && files.length === 0 && (
        <div className={`${CARD} px-5 sm:px-8 py-10 text-center`}>
          <p className="text-slate-100">Your library is empty</p>
          <p className="mt-1 text-sm text-slate-400">Add music and videos from this computer{sources.map((s) => `, ${s.hint}`)}.</p>
          {hidden > 0 && <p className="mt-1 text-xs text-slate-500">Hidden .lrc files: {hidden.toLocaleString()} (see Settings).</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => input.current?.click()} className={button('primary', 'md')}>
              Choose files
            </button>
            {sources
              .filter((s) => !s.open)
              .map(({ id, label, toggle }) => (
                <button key={id} type="button" onClick={toggle} className={button('secondary', 'md')}>
                  {label}
                </button>
              ))}
          </div>
        </div>
      )}
      {!inPlaylists && files.length > 0 && (
        <>
          <div className="mb-3">
            <SearchField
              label="Search the library"
              value={query}
              onChange={setQuery}
              note={note && listed.length > 1 ? `${note} Playing one plays these.` : note}
            />
          </div>
          {showTagging && <BatchLookupPanel batch={batch} paths={songs} onClose={() => setTagging(false)} />}
          {showLyricing && <LyricsBatchPanel batch={lyrics} paths={songs} onClose={() => setLyricing(false)} />}
          <FileList files={listed} marked={first} player={player} playlists={ownPlaylists} onDelete={trash} />
        </>
      )}
    </section>
  );
};

const LibraryView: React.FC<Props> = ({ health, localFiles, ...rest }) => (
  <div className="view-enter">
    {health === null && (
      <>
        {rest.sources?.map(({ id, content }) => (
          <Fragment key={id}>{content}</Fragment>
        ))}
        <LocalLibrary local={localFiles} player={rest.player} place={rest.place} onPlace={rest.onPlace} sources={rest.sources} />
      </>
    )}
    {health && <Library {...rest} />}
  </div>
);

export default LibraryView;
