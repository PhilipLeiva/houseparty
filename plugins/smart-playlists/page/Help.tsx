// The plugin's page of Help.
import Group from '../../../components/Group';
import { CELL } from '../../../components/ui';
import { TEMPLATE_GROUPS } from '../lib/templates';

const Help = () => (
  <div className="space-y-6">
    <Group title="How it works">
      <div className={`${CELL} space-y-2 text-sm text-slate-300`}>
        <p>
          A smart playlist fills itself from rules. Make one with New smart playlist, under New playlist in the Library. Start from takes a
          template, which you can change before you create the playlist.
        </p>
        <p>
          It changes when your library or tags change, so you cannot add, remove or reorder by hand. Make ordinary keeps the files and drops
          the rules. Play, Go live and Export work as with any playlist.
        </p>
        <p>
          Plays and likes come from live shows, not from your own player. A play is a track heard to the end, or for half of it or 4
          minutes. A playlist sees new numbers when the show ends, so it is not reshuffled under you.
        </p>
        <p>It needs the Docker container, which reads the tags of your files.</p>
      </div>
    </Group>
    {TEMPLATE_GROUPS.map((group) => (
      <Group key={group.name} title={`Templates: ${group.name.charAt(0).toLowerCase()}${group.name.slice(1)}`}>
        {group.templates.map(({ id, name, note }) => (
          <div key={id} className={CELL}>
            <h4 className="text-sm font-medium text-slate-100">{name}</h4>
            <p className="mt-1 text-xs text-slate-400">{note}</p>
          </div>
        ))}
      </Group>
    ))}
  </div>
);

export default Help;
