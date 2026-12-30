// The form of a smart playlist: what it takes, in what order, and how many; with what that finds right now.
import { useEffect, useState, type FormEvent } from 'react';
import { HiPlus, HiXMark } from 'react-icons/hi2';
import Segmented from '../../../components/Segmented';
import { button, FIELD, ICON_BUTTON } from '../../../components/ui';
import { PLAYLIST_ITEMS_MAX, PLAYLIST_NAME_MAX, trackName, type Playlist } from '../../../lib/playlists';
import { draftRule, kindOf, newDraft, opsOf, takesValue, toDefinition, type Draft, type DraftRule, type Field } from '../lib/draft';
import { COUNT_FIELDS, DATE_FIELDS, DAYS_MAX, NUMBER_FIELDS, ORDERS, RULES_MAX, TEXT_FIELDS, VALUE_MAX } from '../lib/rules';
import { TEMPLATE_GROUPS, TEMPLATES, templateDraft, templateName } from '../lib/templates';
import { message, preview, type Preview, type Progress } from './api';

const OP_NAMES: Record<string, string> = {
  is: 'is',
  isNot: 'is not',
  contains: 'contains',
  notContains: 'does not contain',
  empty: 'is empty',
  notEmpty: 'is not empty',
  atLeast: 'is at least',
  atMost: 'is at most',
  between: 'is between',
  inLast: 'in the last',
  notInLast: 'not in the last',
  before: 'is before',
  after: 'is after',
  in: 'is in',
  notIn: 'is not in',
};

const ORDER_NAMES: Record<Draft['order'], string> = {
  added: 'Date added',
  title: 'Title',
  artist: 'Artist',
  album: 'Album',
  year: 'Year',
  length: 'Length',
  plays: 'Times played',
  likes: 'Likes',
  played: 'Last played',
  shuffle: 'Shuffled',
};

/** What each direction is called: without `desc`, then with it. */
const DIRECTIONS: Record<Exclude<Draft['order'], 'shuffle'>, [string, string]> = {
  added: ['Oldest first', 'Newest first'],
  title: ['A to Z', 'Z to A'],
  artist: ['A to Z', 'Z to A'],
  album: ['A to Z', 'Z to A'],
  year: ['Oldest first', 'Newest first'],
  length: ['Shortest first', 'Longest first'],
  plays: ['Fewest first', 'Most first'],
  likes: ['Fewest first', 'Most first'],
  played: ['Longest ago first', 'Latest first'],
};

const capital = (text: string) => (text === 'BPM' ? text : text.charAt(0).toUpperCase() + text.slice(1));

const SELECT = `${FIELD} min-w-0 max-w-full px-3 py-2 text-sm`;
const INPUT = `${FIELD} min-w-0 px-3 py-2 text-sm`;

const PreviewLine = ({ path, title, artist }: Preview['files'][number]) => (
  <li dir="auto" className="truncate">
    {title || trackName(path)}
    {artist && <span className="text-slate-500"> · {artist}</span>}
  </li>
);

export const progressNote = ({ read, total, reading, broken }: Progress): string => {
  if (broken) return 'The tags cannot be read: ffprobe does not run.';
  if (total === null) return 'The library is still being looked through.';
  return reading && read < total ? `Read ${read.toLocaleString()} of ${total.toLocaleString()} files.` : '';
};

interface RuleProps {
  rule: DraftRule;
  number: number;
  playlists: readonly Playlist[];
  onChange: (rule: DraftRule) => void;
  onRemove: () => void;
}

const Rule = ({ rule, number, playlists, onChange, onRemove }: RuleProps) => {
  const { field, op, value, to } = rule;
  const kind = kindOf(field);
  const days = op === 'inLast' || op === 'notInLast';
  const name = `Rule ${number}`;
  const set = (change: Partial<DraftRule>) => onChange({ ...rule, ...change });

  const input = (current: string, key: 'value' | 'to', label: string) => (
    <input
      aria-label={label}
      type={kind === 'date' && !days ? 'date' : kind === 'number' && field !== 'length' ? 'number' : days ? 'number' : 'text'}
      min={days ? 1 : kind === 'number' ? 0 : undefined}
      max={days ? DAYS_MAX : undefined}
      step={field === 'bpm' ? 'any' : COUNT_FIELDS.includes(field) ? 1 : undefined}
      maxLength={VALUE_MAX}
      placeholder={field === 'length' ? 'm:ss' : days ? 'days' : field === 'year' ? 'year' : undefined}
      dir={kind === 'text' ? 'auto' : undefined}
      value={current}
      onChange={(e) => set({ [key]: e.target.value })}
      className={`${INPUT} ${kind === 'text' ? 'w-full' : kind === 'date' && !days ? 'w-44' : 'w-24'}`}
    />
  );

  return (
    <li role="group" aria-label={name} className="flex items-start gap-1">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <select
          aria-label={`${name}: field`}
          value={field}
          onChange={(e) => onChange(draftRule(e.target.value as Field, rule))}
          className={SELECT}
        >
          {[TEXT_FIELDS, NUMBER_FIELDS, DATE_FIELDS].map((group, i) => (
            <optgroup key={i} label={['Words', 'Numbers', 'Dates'][i]}>
              {Object.entries(group).map(([key, label]) => (
                <option key={key} value={key}>
                  {capital(label)}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="playlist">Playlist</option>
        </select>
        <select aria-label={`${name}: comparison`} value={op} onChange={(e) => set({ op: e.target.value })} className={SELECT}>
          {opsOf(field).map((one) => (
            <option key={one} value={one}>
              {field === 'played' && one === 'empty' ? 'is never' : OP_NAMES[one]}
            </option>
          ))}
        </select>
        {kind === 'playlist' ? (
          <select aria-label={`${name}: playlist`} value={value} onChange={(e) => set({ value: e.target.value })} className={SELECT}>
            <option value="">Choose a playlist</option>
            {playlists.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : (
          takesValue(op) && (
            <div className={`flex items-center gap-2 text-sm text-slate-400 ${kind === 'text' ? 'min-w-0 grow basis-40' : ''}`}>
              {input(value, 'value', `${name}: value`)}
              {op === 'between' && (
                <>
                  and
                  {input(to, 'to', `${name}: upper value`)}
                </>
              )}
              {days && (value === '1' ? 'day' : 'days')}
            </div>
          )
        )}
      </div>
      <button type="button" aria-label={`Remove rule ${number}`} title="Remove rule" onClick={onRemove} className={ICON_BUTTON}>
        <HiXMark className="w-4 h-4" />
      </button>
    </li>
  );
};

interface Props {
  initial: Draft;
  /** Set when an existing smart playlist is edited; a new one is asked for its name. */
  id?: string;
  /** The ordinary ones, which a rule may name. */
  playlists: readonly Playlist[];
  submit: string;
  onSubmit: (definition: object, name: string) => Promise<void>;
  onCancel: () => void;
}

/** Typing is followed this long after the last key. */
const PREVIEW_AFTER_MS = 350;
/** While tags are being read, the count goes up. */
const READING_EVERY_MS = 2000;

const RuleForm = ({ initial, id, playlists, submit, onSubmit, onCancel }: Props) => {
  const [draft, setDraft] = useState(initial);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('');
  const [found, setFound] = useState<Preview | null>(null);
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const set = (change: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...change }));
    setError('');
  };
  const chosen = TEMPLATES.find((t) => t.id === template);
  const startFrom = (next: string) => {
    const to = TEMPLATES.find((t) => t.id === next);
    // A name the user typed stays; one that a template suggested goes with it.
    if (!name.trim() || name === templateName(chosen)) setName(templateName(to));
    setTemplate(next);
    set(to ? templateDraft(to, draft.seed) : newDraft(draft.seed));
  };
  const sent = JSON.stringify(toDefinition(draft));

  useEffect(() => {
    const abort = new AbortController();
    let next: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(async () => {
      try {
        const answer = await preview(JSON.parse(sent) as object, id, abort.signal);
        if (abort.signal.aborted) return;
        setFound(answer);
        setProblem('');
        if (answer.reading) next = setTimeout(() => setAgain((n) => n + 1), READING_EVERY_MS);
      } catch (e) {
        if (abort.signal.aborted) return;
        setFound(null);
        setProblem(message(e));
      }
    }, PREVIEW_AFTER_MS);
    return () => {
      abort.abort();
      clearTimeout(timer);
      clearTimeout(next);
    };
  }, [sent, id, again]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!id && !name.trim()) return setError('Give the playlist a name');
    setBusy(true);
    try {
      await onSubmit(toDefinition(draft), name);
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
    }
  };

  const rule = (index: number, next?: DraftRule) => set({ rules: draft.rules.flatMap((r, i) => (i !== index ? [r] : next ? [next] : [])) });

  return (
    <form onSubmit={send} noValidate className="panel-swap w-full space-y-3 rounded-2xl bg-white/[0.03] p-3 text-left">
      {!id && (
        <div className="space-y-1">
          <label className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
            Start from
            <select
              value={template}
              onChange={(e) => startFrom(e.target.value)}
              aria-describedby={chosen && 'smart-template-note'}
              className={SELECT}
            >
              <option value="">No template</option>
              {TEMPLATE_GROUPS.map((group) => (
                <optgroup key={group.name} label={group.name}>
                  {group.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {chosen && (
            <p id="smart-template-note" className="text-xs text-slate-400">
              {chosen.note}
            </p>
          )}
        </div>
      )}
      {!id && (
        <input
          aria-label="Smart playlist name"
          placeholder="Smart playlist name"
          value={name}
          maxLength={PLAYLIST_NAME_MAX}
          autoFocus
          dir="auto"
          onChange={(e) => {
            setName(e.target.value);
            setError('');
          }}
          className={`${INPUT} w-full`}
        />
      )}
      <Segmented
        label="Kind of files"
        value={draft.kind}
        onChange={(kind) => set({ kind })}
        options={[
          { value: 'audio', label: 'Music' },
          { value: 'video', label: 'Videos' },
          { value: 'both', label: 'Both' },
        ]}
      />
      {draft.rules.length > 1 && (
        <Segmented
          label="Which rules must match"
          value={draft.match}
          onChange={(match) => set({ match })}
          options={[
            { value: 'all', label: 'Match all rules' },
            { value: 'any', label: 'Match any rule' },
          ]}
        />
      )}
      {draft.rules.length > 0 ? (
        <ul className="space-y-3">
          {draft.rules.map((r, i) => (
            <Rule key={i} rule={r} number={i + 1} playlists={playlists} onChange={(next) => rule(i, next)} onRemove={() => rule(i)} />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-500">No rules: every file of this kind is taken.</p>
      )}
      <button
        type="button"
        disabled={draft.rules.length >= RULES_MAX}
        onClick={() => set({ rules: [...draft.rules, draftRule('artist')] })}
        className={button('quiet')}
      >
        <HiPlus aria-hidden="true" className="w-4 h-4" />
        Add rule
      </button>
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
        <label className="flex items-center gap-2">
          Order by
          <select
            value={draft.order}
            onChange={(e) => {
              const order = e.target.value as Draft['order'];
              // Newest or most first for dates and counts; A to Z and shortest first otherwise.
              set({ order, desc: ['added', 'year', 'plays', 'likes', 'played'].includes(order) });
            }}
            className={SELECT}
          >
            {ORDERS.map((order) => (
              <option key={order} value={order}>
                {ORDER_NAMES[order]}
              </option>
            ))}
          </select>
        </label>
        {draft.order !== 'shuffle' && (
          <select
            aria-label="Direction"
            value={String(draft.desc)}
            onChange={(e) => set({ desc: e.target.value === 'true' })}
            className={SELECT}
          >
            {DIRECTIONS[draft.order].map((label, i) => (
              <option key={label} value={String(i === 1)}>
                {label}
              </option>
            ))}
          </select>
        )}
        <label className="flex items-center gap-2">
          Take at most
          <input
            type="number"
            min={1}
            max={PLAYLIST_ITEMS_MAX}
            value={draft.limit}
            onChange={(e) => set({ limit: e.target.value })}
            className={`${INPUT} w-24`}
          />
        </label>
      </div>
      <div className="space-y-1 text-xs">
        <p role="status" className={problem ? 'text-amber-300' : 'font-semibold text-slate-200'}>
          {problem || (found ? `${found.matched.toLocaleString()} ${found.matched === 1 ? 'file matches' : 'files match'}` : 'Looking…')}
          {found && found.matched > Number(draft.limit) && `, ${Number(draft.limit).toLocaleString()} taken`}
        </p>
        {found && progressNote(found) && <p className="text-amber-300">{progressNote(found)}</p>}
        {found && found.files.length > 0 && (
          <ul aria-label="First files" className="space-y-0.5 text-slate-300">
            {found.files.map((f) => (
              <PreviewLine key={f.path} {...f} />
            ))}
          </ul>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={button('primary')}>
          {submit}
        </button>
        <button type="button" onClick={onCancel} className={button('quiet')}>
          Cancel
        </button>
      </div>
    </form>
  );
};

export default RuleForm;
