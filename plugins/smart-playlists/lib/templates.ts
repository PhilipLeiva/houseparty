// Rules to start from, offered in the form of a new smart playlist and listed in Help. They only fill in the form: the
// playlist made from one keeps no link to it, so a template can change or go without touching anyone's playlists.
import { toDraft, type Draft } from './draft.ts';
import { LIMIT_DEFAULT, type Definition } from './rules.ts';

export interface Template {
  id: string;
  /** Also the name suggested for the playlist, unless something is left to fill in. */
  name: string;
  note: string;
  /** One rule is left empty, for the user to say which genre or playlist. */
  fill?: true;
  definition: Omit<Definition, 'seed'>;
}

/** Music that matches every rule, shuffled, unless a template says otherwise. */
const from = (definition: Partial<Definition>): Template['definition'] => ({
  rules: [],
  match: 'all',
  kind: 'audio',
  order: 'shuffle',
  desc: false,
  limit: LIMIT_DEFAULT,
  ...definition,
});

export const TEMPLATE_GROUPS: readonly { name: string; templates: readonly Template[] }[] = [
  {
    name: 'New in the library',
    templates: [
      {
        id: 'new-this-month',
        name: 'New this month',
        note: 'Added in the last 30 days, newest first.',
        definition: from({ rules: [{ field: 'added', op: 'inLast', value: 30 }], order: 'added', desc: true }),
      },
      {
        id: 'latest-50',
        name: 'Latest 50',
        note: 'The 50 tracks added last.',
        definition: from({ order: 'added', desc: true, limit: 50 }),
      },
    ],
  },
  {
    name: 'From your live shows',
    templates: [
      {
        id: 'listener-favorites',
        name: 'Listener favorites',
        note: 'Liked at least once, most likes first.',
        definition: from({ rules: [{ field: 'likes', op: 'atLeast', value: 1 }], order: 'likes', desc: true }),
      },
      {
        id: 'most-played',
        name: 'Most played',
        note: 'The 50 tracks played most on air.',
        definition: from({ rules: [{ field: 'plays', op: 'atLeast', value: 1 }], order: 'plays', desc: true, limit: 50 }),
      },
      {
        id: 'rested',
        name: 'Not played lately',
        note: 'Not on air in the last 14 days, least played first.',
        definition: from({ rules: [{ field: 'played', op: 'notInLast', value: 14 }], order: 'plays' }),
      },
      {
        id: 'never-played',
        name: 'Never played',
        note: 'Not on air yet, shuffled.',
        definition: from({ rules: [{ field: 'played', op: 'empty' }] }),
      },
    ],
  },
  {
    name: 'For a mood or a show',
    templates: [
      {
        id: 'genre',
        name: 'One genre',
        note: 'Type the genre. Shuffled.',
        fill: true,
        definition: from({ rules: [{ field: 'genre', op: 'contains', value: '' }] }),
      },
      {
        id: 'eighties',
        name: 'The 80s',
        note: 'From 1980 to 1989, shuffled. Change the years for another decade.',
        definition: from({ rules: [{ field: 'year', op: 'between', value: [1980, 1989] }] }),
      },
      {
        id: 'upbeat',
        name: 'Upbeat',
        note: 'At least 120 BPM, shuffled. Needs the BPM tag.',
        definition: from({ rules: [{ field: 'bpm', op: 'atLeast', value: 120 }] }),
      },
      {
        id: 'slow',
        name: 'Slow',
        note: 'At most 90 BPM, shuffled. Needs the BPM tag.',
        definition: from({ rules: [{ field: 'bpm', op: 'atMost', value: 90 }] }),
      },
      {
        id: 'short-songs',
        name: 'Short songs',
        note: 'Choose the playlist. Tracks of at most 4:00, shuffled.',
        fill: true,
        definition: from({
          rules: [
            { field: 'playlist', op: 'in', value: '' },
            { field: 'length', op: 'atMost', value: 240 },
          ],
        }),
      },
      {
        id: 'long',
        name: 'Long mixes',
        note: 'At least 20 minutes, longest first.',
        definition: from({ rules: [{ field: 'length', op: 'atLeast', value: 1200 }], order: 'length', desc: true }),
      },
      {
        id: 'videos',
        name: 'Videos on shuffle',
        note: 'Every video, up to 100.',
        definition: from({ kind: 'video' }),
      },
    ],
  },
  {
    name: 'To tidy up',
    templates: [
      {
        id: 'no-artist-or-title',
        name: 'No artist or title',
        note: 'The artist or the title is missing.',
        definition: from({
          rules: [
            { field: 'artist', op: 'empty' },
            { field: 'title', op: 'empty' },
          ],
          match: 'any',
          order: 'title',
        }),
      },
      {
        id: 'no-genre-or-year',
        name: 'No genre or year',
        note: 'The genre or the year is missing.',
        definition: from({
          rules: [
            { field: 'genre', op: 'empty' },
            { field: 'year', op: 'empty' },
          ],
          match: 'any',
          order: 'artist',
        }),
      },
    ],
  },
];

export const TEMPLATES: readonly Template[] = TEMPLATE_GROUPS.flatMap((group) => group.templates);

/** The form filled in from a template. */
export const templateDraft = ({ definition }: Template, seed: number): Draft => toDraft({ ...definition, seed });

/** What to call the playlist: nothing while a template leaves the genre or playlist open. */
export const templateName = (template: Template | undefined): string => (!template || template.fill ? '' : template.name);
