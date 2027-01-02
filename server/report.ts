// The report the host can copy into an issue: how the app is used, in ranges and counts. It names nothing: no track,
// playlist, show, folder, address or person. The app sends it nowhere. See docs/ANALYTICS.md.
import { mediaType } from '../lib/media.ts';
import type { ShowRecord, TroubleKind } from './shows.ts';

const DAY_MS = 24 * 3600_000;
export const REPORT_DAYS = 30;

const TROUBLE: Record<TroubleKind, string> = {
  'encoder-lost': 'connection to the streaming server lost',
  'encoder-stuck': 'streaming server stopped taking audio',
  'file-hung': 'file that hung',
  'file-unplayable': 'file that could not be played',
  silence: 'silence for a slow file',
  restarted: 'app restarted in mid-show',
};

const range = (n: number): string =>
  n <= 0 ? 'none' : n < 10 ? '1-9' : n < 100 ? '10-99' : n < 1000 ? '100-999' : n < 10_000 ? '1,000-9,999' : '10,000 or more';

export interface ReportFacts {
  version: string;
  /** The ids of the installed plugins. */
  plugins: string[];
  /** The files of the library, by name. */
  files: readonly string[];
  /** Every recorded show. */
  shows: readonly ShowRecord[];
  now: number;
}

/** When the show ended, or was last heard of. */
const endOf = ({ endedAt, startedAt, tracks }: ShowRecord) => {
  const last = tracks.at(-1);
  return endedAt ?? (last ? last.at + last.heard * 1000 : startedAt);
};

export const buildReport = ({ version, plugins, files, shows, now }: ReportFacts): string => {
  const kind = (start: string) => files.filter((path) => mediaType(path)?.startsWith(start)).length;
  const recent = shows.filter((show) => endOf(show) >= now - REPORT_DAYS * DAY_MS);
  const hours = recent.reduce((sum, show) => sum + Math.max(0, endOf(show) - show.startedAt) / 3600_000, 0);
  const tracks = recent.reduce((sum, show) => sum + show.tracks.length, 0);
  const trouble = new Map<TroubleKind, number>();
  for (const show of recent) for (const { kind } of show.trouble ?? []) trouble.set(kind, (trouble.get(kind) ?? 0) + 1);
  const counted = recent.flatMap(({ totals }) => totals ?? []);
  const most = Math.max(0, ...counted.map(({ listeners }) => listeners));
  const turnedAway = counted.reduce((sum, t) => sum + t.turnedAway, 0);
  const cut = (why: ShowRecord['end']) => recent.filter((show) => show.end === why).length;
  return [
    `HouseParty report, ${new Date(now).toISOString().slice(0, 10)}`,
    `Version: ${version}`,
    `Plugins: ${plugins.join(', ') || 'none'}`,
    `Library: audio files ${range(kind('audio/'))}, video files ${range(kind('video/'))}`,
    '',
    `Last ${REPORT_DAYS} days`,
    `Shows: ${range(recent.length)}, hours on air ${range(Math.ceil(hours))}, tracks ${range(tracks)}`,
    `Shows ended by a failure: ${cut('failed')}, by a crash: ${cut('interrupted')}`,
    'Stream trouble:',
    ...(trouble.size ? [...trouble].map(([kind, times]) => `- ${TROUBLE[kind] ?? 'other'}: ${times}`) : ['- none recorded']),
    counted.length ? `Listeners in a show: at most ${range(most)}, turned away ${range(turnedAway)}` : 'Listeners: none recorded',
  ].join('\n');
};
