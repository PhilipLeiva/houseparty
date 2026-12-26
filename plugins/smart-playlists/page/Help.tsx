// The plugin's page of Help.
import Group from '../../../components/Group';
import { CELL } from '../../../components/ui';

const EXAMPLES = [
  ['New this month', 'Added: in the last 30 days. Ordered by date added, newest first.'],
  ['A genre on shuffle', 'Genre is Jazz. Ordered: shuffled.'],
  ['Short songs for the radio', 'Length is at most 4:00, and Playlist is in the one you pick from.'],
  ['What still needs tags', 'Artist is empty, or Title is empty (match any rule).'],
];

const Help = () => (
  <div className="space-y-6">
    <Group title="How it works">
      <div className={`${CELL} space-y-2 text-sm text-slate-300`}>
        <p>A smart playlist fills itself from rules. Make one under Playlists on the Party tab with New smart playlist.</p>
        <p>
          It changes when your library or tags change, so you cannot add, remove or reorder by hand. Make ordinary keeps the files and drops
          the rules. Play, Go live and Export work as with any playlist.
        </p>
        <p>It needs the Docker container, which reads the tags of your files.</p>
      </div>
    </Group>
    <Group title="Examples">
      {EXAMPLES.map(([name, rules]) => (
        <div key={name} className={CELL}>
          <h4 className="text-sm font-medium text-slate-100">{name}</h4>
          <p className="mt-1 text-xs text-slate-400">{rules}</p>
        </div>
      ))}
    </Group>
  </div>
);

export default Help;
