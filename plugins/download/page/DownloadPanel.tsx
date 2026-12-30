import React, { useEffect, useState } from 'react';
import { HiMusicalNote, HiVideoCamera, HiXMark } from 'react-icons/hi2';
import type { OS, WindowsTerminal } from '../lib/constants';
import type { DownloadMode, DownloadPrefs } from '../lib/types';
import CommandPaths from './CommandPaths';
import DownloadOptions from './DownloadOptions';
import LinkCheck from './LinkCheck';
import LinkPreview, { type PreviewSite } from './LinkPreview';
import { useHistory } from './useHistory';
import type { Player } from '../../../hooks/usePlayer';
import type { RunJob } from './useRunJob';
import { isMusicLink } from '../lib/args';
import { buildYtDlpCommand } from '../lib/commands';
import { snapshotOf, type LinkInfo } from '../lib/history';
import NoContainer from './NoContainer';
import Notice from './Notice';
import RunPanel from './RunPanel';
import Toggle from '../../../components/Toggle';
import { loadUseCookies, saveUseCookies } from '../lib/cookiesPref';
import RefreshCookies from './RefreshCookies';
import Segmented from '../../../components/Segmented';
import type { Health } from '../../../lib/runner';
import { downloadHealth } from './api';
import TargetEnvironment from './TargetEnvironment';
import TerminalOutput from './TerminalOutput';
import { button, CARD, CARD_TITLE, ICON_BUTTON, iconButton } from '../../../components/ui';

const PLACEHOLDER_EXAMPLES = ['video', 'song', 'lecture', 'podcast', 'talk', 'playlist'];
const FORMATS = [
  { value: 'video', label: 'Video', icon: <HiVideoCamera aria-hidden="true" className="w-5 h-5" /> },
  { value: 'audio', label: 'Audio', icon: <HiMusicalNote aria-hidden="true" className="w-5 h-5" /> },
] as const;
const MODES: readonly { value: DownloadMode; label: string }[] = [
  { value: 'run', label: 'Run here' },
  { value: 'copy', label: 'Copy to my terminal' },
];

interface Props {
  config: DownloadPrefs;
  updateConfig: <K extends keyof DownloadPrefs>(key: K, value: DownloadPrefs[K]) => void;
  os: OS;
  terminal: WindowsTerminal;
  setTarget: (os: OS, terminal: WindowsTerminal) => void;
  health: Health | null | undefined;
  reloadHealth: () => void;
  player: Player;
  job: RunJob;
  runRequest?: string | null;
  onRunRequestHandled?: () => void;
  onShowFiles: (paths: string[]) => void;
  onClose: () => void;
  previewSites: PreviewSite[];
  setPreviewSites: React.Dispatch<React.SetStateAction<PreviewSite[]>>;
}

/** What Download in the Library opens: the link, video or audio, and one button. The rest is under Options. */
const DownloadPanel: React.FC<Props> = ({
  config,
  updateConfig,
  os,
  terminal,
  setTarget,
  health,
  reloadHealth,
  player,
  job,
  runRequest,
  onRunRequestHandled,
  onShowFiles,
  onClose,
  previewSites,
  setPreviewSites,
}) => {
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const server = Boolean(health?.ok && health.loggedIn);
  // Without a container there is only the command. While that is still being checked, show nothing for a user who chose Run here.
  const showRun = Boolean(health) && config.downloadMode === 'run';
  const showCommand = health ? config.downloadMode === 'copy' : health === null || config.downloadMode === 'copy';
  const { history, record, setInfo } = useHistory(server, config.keepHistory);
  const [useCookies, setUseCookies] = useState(loadUseCookies);
  const { cookiesFile = false, cookieRefresh } = downloadHealth(health) ?? {};
  /** What a check just found, until the link changes. History supplies what was found before. */
  const [checked, setChecked] = useState<{ url: string; info: LinkInfo } | null>(null);
  const url = config.url.trim();
  const known = checked?.url === url ? checked.info : history.find((e) => e.url === url && e.info)?.info;
  const options = () => snapshotOf(config as unknown as Record<string, unknown>);
  const saveCopy = (command: string) => record(config.url, command, 'copy', { info: known, options: options() });

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) updateConfig('url', text);
    } catch (err) {
      console.error('Failed to read clipboard:', err);
    }
  };

  // "/" focuses the URL box unless the user is already typing somewhere.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        document.getElementById('url-input')?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setPlaceholderIndex((i) => (i + 1) % PLACEHOLDER_EXAMPLES.length), 2500);
    return () => clearInterval(id);
  }, []);

  const format = config.isAudioOnly
    ? 'MP3, best quality'
    : [
        config.videoQuality === 'best' ? 'Best quality' : `Up to ${config.videoQuality}p`,
        config.videoContainer === 'auto' ? '' : config.videoContainer.toUpperCase(),
      ]
        .filter(Boolean)
        .join(' · ');

  const more = (
    <DownloadOptions
      config={config}
      updateConfig={updateConfig}
      os={os}
      container={Boolean(health)}
      cookies={showRun && Boolean(cookiesFile) && useCookies}
    >
      {health && (
        <div className="space-y-2">
          <Segmented
            label="How to download"
            options={MODES}
            value={config.downloadMode}
            onChange={(mode) => updateConfig('downloadMode', mode)}
          />
          <p className="text-xs text-slate-400">
            {showRun ? 'Your container downloads it, with nothing to install.' : 'A command for the yt-dlp and FFmpeg on your computer.'}
          </p>
        </div>
      )}
      {showRun && cookiesFile && (
        <div>
          <Toggle
            checked={useCookies}
            onChange={(on) => {
              setUseCookies(on);
              saveUseCookies(on);
            }}
            label="Use cookies.txt"
            description="For videos that need a login"
          />
          {cookieRefresh && <RefreshCookies />}
        </div>
      )}
    </DownloadOptions>
  );

  return (
    <section aria-labelledby="download-heading" className={`view-enter mb-4 overflow-hidden text-left ${CARD}`}>
      <div className="space-y-3 px-5 sm:px-8 pt-5 sm:pt-6">
        <div className="flex items-center justify-between gap-3">
          <h3 id="download-heading" className={CARD_TITLE}>
            Download
          </h3>
          <button type="button" onClick={onClose} aria-label="Close download" title="Close" className={ICON_BUTTON}>
            <HiXMark aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>
        <div className="relative flex items-center rounded-2xl border border-white/10 bg-white/5 transition focus-within:border-white/25 focus-within:bg-white/10 focus-within:ring-2 focus-within:ring-emerald-500/40">
          <input
            id="url-input"
            type="text"
            inputMode="url"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            value={config.url}
            onChange={(e) => updateConfig('url', e.target.value)}
            placeholder=""
            aria-label="Media URL"
            aria-keyshortcuts="/"
            className="relative z-10 w-full bg-transparent py-4 pl-5 pr-24 text-lg text-white focus:outline-none"
            autoFocus
          />
          {!config.url && (
            <div
              className="pointer-events-none absolute inset-y-0 left-5 flex items-center text-base sm:text-lg text-slate-400"
              aria-hidden="true"
            >
              <span>Paste a&nbsp;</span>
              <span className="relative">
                {/* Invisible: sets the width for the word that fades in. */}
                <span className="invisible">{PLACEHOLDER_EXAMPLES[placeholderIndex]}</span>
                {PLACEHOLDER_EXAMPLES.map((example, index) => (
                  <span
                    key={example}
                    className={`absolute left-0 top-0 transition-opacity duration-500 ${index === placeholderIndex ? 'opacity-100' : 'opacity-0'}`}
                  >
                    {example}
                  </span>
                ))}
              </span>
              <span>&nbsp;link</span>
            </div>
          )}
          <div className="absolute right-2 z-20 flex items-center">
            {config.url ? (
              <button onClick={() => updateConfig('url', '')} aria-label="Clear URL" title="Clear" className={iconButton()}>
                <HiXMark className="w-5 h-5" />
              </button>
            ) : (
              <button onClick={handlePaste} aria-label="Paste from clipboard" className={button('secondary', 'md')}>
                Paste
              </button>
            )}
          </div>
        </div>

        <LinkCheck
          url={config.url}
          enabled={server}
          cookies={Boolean(cookiesFile)}
          picture={config.keepHistory}
          userAgent={config.userAgent}
          known={known}
          onInfo={(u, info) => {
            setChecked({ url: u, info });
            setInfo(u, info);
          }}
        />

        <LinkPreview
          url={config.url}
          allowed={previewSites}
          onAllow={(site) => setPreviewSites((s) => [...s, site])}
          onStop={(site) => setPreviewSites((s) => s.filter((x) => x !== site))}
        />
      </div>

      <div className="px-5 sm:px-8 pt-5 text-center">
        <Segmented
          label="What to download"
          options={FORMATS}
          value={config.isAudioOnly ? 'audio' : 'video'}
          onChange={(v) => updateConfig('isAudioOnly', v === 'audio')}
          disabled={config.listFormats}
        />
        <p className="mt-2 text-xs text-slate-400">{config.listFormats ? 'Lists the formats, downloads nothing' : format}</p>
        {!config.isAudioOnly && !config.listFormats && isMusicLink(config.url) && (
          <p role="status" className="mx-auto mt-3 max-w-md text-sm text-amber-300">
            This is a YouTube Music link, so you probably want the song, not its video.{' '}
            <button
              onClick={() => updateConfig('isAudioOnly', true)}
              className="underline decoration-dotted hover:text-amber-200 cursor-pointer"
            >
              Switch to Audio
            </button>
          </p>
        )}
      </div>

      {showCommand && (
        <>
          <div className="px-5 sm:px-8 pt-5">
            <TargetEnvironment os={os} terminal={terminal} setTarget={setTarget} />
          </div>
          <TerminalOutput config={config} os={os} winTerminal={terminal} onCopy={saveCopy} />
          {health === null && <NoContainer />}
          {more}
          <CommandPaths config={config} updateConfig={updateConfig} />
        </>
      )}
      {showRun && (
        <RunPanel
          config={config}
          health={health}
          reload={reloadHealth}
          player={player}
          job={job}
          useCookies={useCookies}
          runRequest={runRequest}
          onRunRequestHandled={onRunRequestHandled}
          onShowFiles={onShowFiles}
          record={() => ({ command: buildYtDlpCommand(config, os, terminal), info: known, options: options() })}
        >
          {more}
        </RunPanel>
      )}
      <Notice />
    </section>
  );
};

export default DownloadPanel;
