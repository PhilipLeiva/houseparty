// The page part of the download plugin: its button and panel in the Library, its links on the History tab, its menu in Settings and its page of Help.
import { useCallback, useMemo, useState } from 'react';
import { HiArrowDownTray } from 'react-icons/hi2';
import Group from '../../../components/Group';
import { CELL } from '../../../components/ui';
import type { HistorySource, PageHost, PagePlugin, PluginPage } from '../../../lib/pagePlugin';
import { getOS, type OS, type WindowsTerminal } from '../lib/constants';
import type { HistoryEntry } from '../lib/history';
import { changeTarget, readSettings, resetSettings, writeSettings, type DownloadSettings as Settings } from '../lib/settings';
import type { DownloadPrefs } from '../lib/types';
import { downloadHealth } from './api';
import DownloadHelp from './DownloadHelp';
import DownloadSettings from './DownloadSettings';
import DownloadPanel from './DownloadPanel';
import DownloadStatus from './DownloadStatus';
import { linkSource } from './LinkHistory';
import type { PreviewSite } from './LinkPreview';
import RefreshCookies from './RefreshCookies';
import { useHistory } from './useHistory';
import { useIncomingUrl } from './useIncomingUrl';
import { useRunJob } from './useRunJob';

const ID = 'download';

const useDownloadPage = ({ health, reloadHealth, player, show, showFiles, settings: part, saveSettings }: PageHost): PluginPage => {
  const { config, os, terminal } = useMemo(() => readSettings(part, getOS()), [part]);
  const change = useCallback(
    (next: (s: Settings) => Settings) => saveSettings((stored) => writeSettings(next(readSettings(stored, getOS())))),
    [saveSettings],
  );
  const updateConfig = useCallback(
    <K extends keyof DownloadPrefs>(key: K, value: DownloadPrefs[K]) => change((s) => ({ ...s, config: { ...s.config, [key]: value } })),
    [change],
  );
  const setTarget = useCallback((os: OS, terminal: WindowsTerminal) => change((s) => changeTarget(s, os, terminal)), [change]);
  const reset = useCallback(() => change(resetSettings), [change]);
  // Kept here, as the run below, so that both outlast a visit to another tab.
  const [chosenOpen, setOpen] = useState<boolean | null>(null);
  // Without a container building commands is most of what there is to do, so it starts open.
  const open = chosenOpen ?? health === null;
  /** Opens the panel, from anywhere. */
  const openPanel = useCallback(() => {
    setOpen(true);
    show('library');
  }, [show]);
  useIncomingUrl(
    useCallback(
      (url: string) => {
        updateConfig('url', url);
        openPanel();
      },
      [updateConfig, openPanel],
    ),
  );
  const job = useRunJob();
  // The run whose end has been seen, so that nothing is said about it once the panel is closed.
  const [seen, setSeen] = useState<string | null>(null);
  const ended = () => job.status !== 'running' && setSeen(job.jobId);
  const close = () => {
    ended();
    setOpen(false);
  };
  const showMade = (paths: string[]) => {
    close();
    showFiles(paths);
  };
  // A link the History tab asked to have run; the panel starts it once and clears this.
  const [runRequest, setRunRequest] = useState<string | null>(null);
  // Sites whose own player may be shown for a link. Memory only: a reload asks again.
  const [previewSites, setPreviewSites] = useState<PreviewSite[]>([]);

  const container = Boolean(health);
  const server = Boolean(health?.ok && health.loggedIn);
  const { cookiesFile, cookieRefresh } = downloadHealth(health) ?? {};

  /** Put back a link and the options it was used with. The settings that are not about the link stay as they are. */
  const reuse = (e: HistoryEntry) => {
    updateConfig('url', e.url);
    for (const [key, value] of Object.entries(e.options ?? {})) updateConfig(key as keyof DownloadPrefs, value as never);
    openPanel();
  };
  const run = (e: HistoryEntry) => {
    reuse(e);
    updateConfig('downloadMode', 'run');
    setRunRequest(e.url);
  };
  const useLinks = (): HistorySource => {
    const { history, error, pin, remove, clear } = useHistory(server, config.keepHistory);
    // A link whose last try hit the sign-in wall: the cookies are the usual reason.
    const blocked = history.some((e) => {
      const last = e.attempts?.[0];
      return last?.status === 'failed' && /not a bot|cookies/i.test(last.error ?? '');
    });
    return linkSource({
      history,
      where: server ? 'container' : 'browser',
      keep: config.keepHistory,
      error,
      onUse: reuse,
      onRun: server ? run : undefined,
      onPin: pin,
      onRemove: remove,
      onClear: clear,
      above: server && cookiesFile && cookieRefresh && blocked && (
        <Group title="Sign-in" footer="A download was turned away. Refresh the cookies from Firefox on your PC, then run it again.">
          <div className={CELL}>
            <RefreshCookies />
          </div>
        </Group>
      ),
    });
  };

  return {
    Icon: HiArrowDownTray,
    library: {
      label: 'Download',
      hint: 'or download some',
      open,
      toggle: () => (open ? close() : setOpen(true)),
      changes: job.status,
      content: open ? (
        <DownloadPanel
          config={config}
          updateConfig={updateConfig}
          os={os}
          terminal={terminal}
          setTarget={setTarget}
          health={health}
          reloadHealth={reloadHealth}
          player={player}
          job={job}
          runRequest={runRequest}
          onRunRequestHandled={() => setRunRequest(null)}
          onShowFiles={showMade}
          onClose={close}
          previewSites={previewSites}
          setPreviewSites={setPreviewSites}
        />
      ) : (
        job.status &&
        (job.status === 'running' || job.jobId !== seen) && (
          <DownloadStatus job={job} onOpen={() => setOpen(true)} onDismiss={ended} onShowFiles={showMade} />
        )
      ),
    },
    settings: {
      summary: 'Downloads, sign-in',
      content: (
        <DownloadSettings
          container={container}
          downloadFolder={health?.hostDownloadDir ?? health?.downloadDir ?? null}
          config={config}
          updateConfig={updateConfig}
          onReset={reset}
          cookiesFile={cookiesFile}
          cookieRefresh={cookieRefresh}
        />
      ),
    },
    help: {
      summary: 'Steps, setup, sign-in',
      content: (
        <DownloadHelp
          container={container}
          os={os}
          onConfirmInstall={() => {
            updateConfig('hasConfirmedInstall', true);
            openPanel();
          }}
        />
      ),
    },
    useHistory: useLinks,
    setup: { done: config.hasConfirmedInstall, ready: 'yt-dlp ready' },
  };
};

const downloadPage: PagePlugin = { id: ID, name: 'Download', usePage: useDownloadPage };
export default downloadPage;
