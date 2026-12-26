// What the plugin adds to the Playlists section: the button that makes a smart playlist, and the buttons of each.
import { useCallback, useEffect, useState } from 'react';
import { HiArrowPath, HiPencil, HiSparkles } from 'react-icons/hi2';
import { button } from '../../../components/ui';
import type { PlaylistAddon, PlaylistContext } from '../../../lib/pagePlugin';
import type { Playlist } from '../../../lib/playlists';
import { newDraft, toDraft } from '../lib/draft';
import { summarize, type Definition } from '../lib/rules';
import { create, getStatus, message, release, save, shuffle, type Status } from './api';
import RuleForm from './RuleForm';

/** The server fills on its own when the library changes; the page asks now and then while the lists are on view. */
const EVERY_MS = 15_000;
const READING_EVERY_MS = 2000;
/** The server waits this long after a playlist is saved before it fills. */
const FILLED_AFTER_MS = 2600;

const seed = () => Math.floor(Math.random() * 0x1_0000_0000);

/** What the server says about the smart playlists, kept up to date while `active`. */
const useStatus = ({ playlists, reload, active }: PlaylistContext) => {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setStatus(await getStatus());
      setError('');
    } catch (e) {
      setError(message(e));
    }
    // What the server filled meanwhile.
    reload();
  }, [reload]);

  const reading = status?.reading;
  useEffect(() => {
    if (!active) return;
    const first = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void (document.hidden || refresh()), reading ? READING_EVERY_MS : EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active, reading, refresh]);

  // An edit of an ordinary playlist can change what a smart one takes.
  const saved = JSON.stringify(playlists);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => void refresh(), FILLED_AFTER_MS);
    return () => clearTimeout(timer);
  }, [saved, active, refresh]);

  return { status, error, refresh };
};

interface ToolsProps {
  id: string;
  definition: Definition;
  ordinary: readonly Playlist[];
  refresh: () => Promise<void>;
}

/** Under an open smart playlist. */
const Tools = ({ id, definition, ordinary, refresh }: ToolsProps) => {
  const [mode, setMode] = useState<'closed' | 'edit' | 'release'>('closed');
  const [error, setError] = useState('');
  const run = async (what: () => Promise<unknown>) => {
    try {
      await what();
      setError('');
      setMode('closed');
      await refresh();
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          aria-expanded={mode === 'edit'}
          onClick={() => setMode(mode === 'edit' ? 'closed' : 'edit')}
          className={button('quiet')}
        >
          <HiPencil aria-hidden="true" className="w-4 h-4" />
          Edit rules
        </button>
        {definition.order === 'shuffle' && (
          <button type="button" onClick={() => void run(() => shuffle(id))} className={button('quiet')}>
            <HiArrowPath aria-hidden="true" className="w-4 h-4" />
            Shuffle again
          </button>
        )}
        <button
          type="button"
          aria-expanded={mode === 'release'}
          onClick={() => setMode(mode === 'release' ? 'closed' : 'release')}
          className={button('quiet')}
        >
          Make ordinary
        </button>
      </div>
      {mode === 'edit' && (
        <div className="order-last min-w-0 basis-full">
          <RuleForm
            id={id}
            initial={toDraft(definition)}
            playlists={ordinary}
            submit="Save rules"
            onCancel={() => setMode('closed')}
            onSubmit={async (next) => {
              await save(id, next);
              setMode('closed');
              await refresh();
            }}
          />
        </div>
      )}
      {mode === 'release' && (
        <div className="panel-swap order-last flex basis-full flex-wrap items-center gap-2 px-1 py-1 text-xs text-slate-300">
          <span>Keep these files as an ordinary playlist? The rules are deleted.</span>
          <button type="button" onClick={() => void run(() => release(id))} className={button('danger')}>
            Make ordinary
          </button>
          <button type="button" onClick={() => setMode('closed')} className={button('quiet')}>
            Keep rules
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="order-last basis-full px-1 text-xs text-red-400">
          {error}
        </p>
      )}
    </>
  );
};

interface NewProps {
  ordinary: readonly Playlist[];
  refresh: () => Promise<void>;
}

const New = ({ ordinary, refresh }: NewProps) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={button('quiet')}>
        <HiSparkles aria-hidden="true" className="w-4 h-4" />
        New smart playlist
      </button>
      {open && (
        <RuleForm
          initial={newDraft(seed())}
          playlists={ordinary}
          submit="Create smart playlist"
          onCancel={() => setOpen(false)}
          onSubmit={async (definition, name) => {
            await create(name, definition);
            setOpen(false);
            await refresh();
          }}
        />
      )}
    </div>
  );
};

export const useSmartPlaylists = (context: PlaylistContext): PlaylistAddon => {
  const { status, error, refresh } = useStatus(context);
  const smart = status?.playlists ?? {};
  const ordinary = context.playlists.filter((p) => !Object.hasOwn(smart, p.id));
  const names = new Map(context.playlists.map((p) => [p.id, p.name]));

  return {
    filled: (id) => {
      if (!Object.hasOwn(smart, id)) return undefined;
      const { definition, matched, waiting, error: problem } = smart[id];
      return {
        Icon: HiSparkles,
        kind: 'Smart playlist',
        line: summarize(definition, names),
        notice: problem ?? (waiting ? 'Reading tags…' : matched === 0 ? 'Nothing matches' : undefined),
        empty: waiting || status?.reading ? 'Filling as the tags are read.' : 'Nothing matches the rules.',
        onAir: 'The show follows as the list changes. The song playing now always finishes.',
        tools: <Tools key={id} id={id} definition={definition} ordinary={ordinary} refresh={refresh} />,
      };
    },
    create: error ? (
      <p role="alert" className="px-1 text-xs text-red-400">
        Smart playlists: {error}
      </p>
    ) : (
      status && <New ordinary={ordinary} refresh={refresh} />
    ),
  };
};
