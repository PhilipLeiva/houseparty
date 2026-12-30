import { describe, expect, it } from 'vitest';
import { PLAYLIST_NAME_MAX } from '../lib/playlists';
import { toDefinition } from '../plugins/smart-playlists/lib/draft';
import { parseDefinition, select, type Context, type Track } from '../plugins/smart-playlists/lib/rules';
import { TEMPLATES, templateDraft, templateName } from '../plugins/smart-playlists/lib/templates';

const NOW = Date.parse('2026-12-30T12:00:00Z');
const DAY = 86_400_000;
const context: Context = { now: NOW, playlists: new Map() };

const track = (path: string, over: Partial<Track> = {}, addedDaysAgo = 400): Track => ({
  path,
  tags: { title: path, artist: 'Ana', genre: 'Soul', date: '2005' },
  duration: 300,
  record: { firstSeenAt: new Date(NOW - addedDaysAgo * DAY).toISOString(), size: 1, modified: 1 },
  ...over,
});
const counts = (likes: number, plays: number, playedDaysAgo: number) => ({
  counts: { likes, dislikes: 0, plays, playedAt: NOW - playedDaysAgo * DAY },
});

const library: Track[] = [
  track('new.mp3', {}, 2),
  track('hit.mp3', counts(5, 9, 1)),
  track('liked.mp3', counts(1, 2, 40)),
  track('eighties.mp3', { tags: { title: 'E', artist: 'Ana', genre: 'Pop', date: '1984-03-01', bpm: '128' } }),
  track('slow.mp3', { tags: { title: 'S', artist: 'Ana', genre: 'Pop', date: '2001', bpm: '70' } }),
  track('mix.mp3', { duration: 3600 }),
  track('untagged.mp3', { tags: {} }),
  track('clip.mp4'),
];

/** What a playlist made from the template would hold. */
const take = (id: string) => {
  const definition = parseDefinition(
    toDefinition(
      templateDraft(
        TEMPLATES.find((t) => t.id === id)!,
        1,
      ),
    ),
  );
  if (typeof definition === 'string') throw new Error(definition);
  return select(definition, library, context).paths;
};

describe('templates of smart playlists', () => {
  it('have ids and names of their own', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    expect(new Set(TEMPLATES.map((t) => t.name)).size).toBe(TEMPLATES.length);
    expect(TEMPLATES.every((t) => t.name.length <= PLAYLIST_NAME_MAX)).toBe(true);
  });

  it.each(TEMPLATES.map((t) => [t.id, t] as const))('%s is accepted as it is, or says what to fill in', (_, template) => {
    const parsed = parseDefinition(toDefinition(templateDraft(template, 7)));
    if (template.fill) {
      expect(['Give the genre rule a value', 'Choose an ordinary playlist']).toContain(parsed);
      expect(templateName(template)).toBe('');
    } else {
      expect(parsed).toEqual({ ...template.definition, seed: 7 });
      expect(templateName(template)).toBe(template.name);
    }
  });

  it('take the files their names promise', () => {
    expect(take('new-this-month')).toEqual(['new.mp3']);
    expect(take('latest-50')[0]).toBe('new.mp3');
    expect(take('listener-favorites')).toEqual(['hit.mp3', 'liked.mp3']);
    expect(take('most-played')).toEqual(['hit.mp3', 'liked.mp3']);
    expect(take('rested')).not.toContain('hit.mp3');
    expect(take('rested').at(-1)).toBe('liked.mp3');
    expect(take('never-played')).toHaveLength(5);
    expect(take('eighties')).toEqual(['eighties.mp3']);
    expect(take('upbeat')).toEqual(['eighties.mp3']);
    expect(take('slow')).toEqual(['slow.mp3']);
    expect(take('long')).toEqual(['mix.mp3']);
    expect(take('videos')).toEqual(['clip.mp4']);
    expect(take('no-artist-or-title')).toEqual(['untagged.mp3']);
    expect(take('no-genre-or-year')).toEqual(['untagged.mp3']);
  });
});
