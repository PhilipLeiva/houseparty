// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './fixtures/page';
import { pace } from '../hooks/useBatchLookup';
import { hasLyrics, lyricsOffer, sureLyrics, wordsOf } from '../lib/lyricsBatch';
import type { LyricsCandidate } from '../lib/lyricsLookup';
import type { Tags } from '../lib/tags';

// Invented words only.
const candidate = (over: Partial<LyricsCandidate> = {}): LyricsCandidate => ({
  source: 'LRCLIB',
  title: 'New',
  artist: 'Band',
  album: 'LP',
  duration: 200,
  synced: '[00:01.00] Hello\n[00:05.00] World',
  titleMatches: true,
  artistMatches: true,
  durationMatches: false,
  ...over,
});

describe('which lyrics a batch would write', () => {
  it('takes words from the plain text, else from the timed lines', () => {
    expect(wordsOf(candidate({ plain: 'Plain words' }))).toBe('Plain words');
    expect(wordsOf(candidate())).toBe('Hello\nWorld');
  });

  it('offers only a title and artist match, and prefers the timed answer', () => {
    const plain = candidate({ plain: 'Only words', synced: undefined });
    const wrong = candidate({ artistMatches: false, plain: 'Wrong' });
    expect(sureLyrics(undefined, [wrong, plain, candidate()])?.synced).toBe(candidate().synced);
    expect(sureLyrics(undefined, [wrong, plain])?.plain).toBe('Only words');
    expect(sureLyrics(undefined, [wrong])).toBeUndefined();
  });

  it('takes timed lines only from a recording of the same length', () => {
    const other = candidate();
    const fits = candidate({ durationMatches: true, synced: '[00:02.00] Fits' });
    expect(sureLyrics(200, [other, fits])?.synced).toBe(fits.synced);
    expect(sureLyrics(90, [other])).toMatchObject({ synced: undefined, plain: 'Hello\nWorld' });
  });

  it('adds an .lrc only beside a track that has none, and fills an empty tag only', () => {
    const match = candidate({ plain: 'Hello\nWorld' });
    expect(lyricsOffer('a.mp3', {}, false, match, false)).toEqual({ lrc: true, tag: true });
    expect(lyricsOffer('a.mp3', {}, true, match, false)).toEqual({ lrc: false, tag: true });
    expect(lyricsOffer('a.mp3', { lyrics: 'Other' }, false, match, false)).toEqual({ lrc: true, tag: false });
    expect(lyricsOffer('a.mp3', { lyrics: 'Other' }, false, match, true)).toEqual({ lrc: true, tag: true });
    expect(lyricsOffer('a.mp3', { lyrics: 'Hello\nWorld' }, false, match, true)).toEqual({ lrc: true, tag: false });
  });

  it('never puts words too long for the lyrics tag into it', () => {
    const long = candidate({ synced: undefined, plain: 'x'.repeat(20_001) });
    expect(lyricsOffer('a.mp3', {}, false, long, false).tag).toBe(false);
  });

  it('counts a track with a lyrics tag or a .lrc file as having lyrics', () => {
    expect(hasLyrics({ lyrics: 'Words' } as Tags, false)).toBe(true);
    expect(hasLyrics({}, true)).toBe(true);
    expect(hasLyrics({ lyrics: '  ' }, false)).toBe(false);
  });
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Look up lyrics on the Library tab', () => {
  const tags: Record<string, Tags> = {
    'done.mp3': { title: 'Done', artist: 'Band', lyrics: 'Already here' },
    'new.mp3': { title: 'New', artist: 'Band' },
    'odd.mp3': { title: 'Odd', artist: 'Band' },
  };
  const written: { lrc: [string, string][]; tags: [string, Tags][] } = { lrc: [], tags: [] };

  beforeEach(() => {
    localStorage.clear();
    Object.assign(pace, { gap: 0, busy: 0 });
    written.lrc.length = 0;
    written.tags.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const parsed = new URL(url, 'http://app');
        const path = parsed.searchParams.get('path');
        if (url === '/api/health') return json({ ok: true, loggedIn: true, authRequired: false, downloadDir: '/downloads' });
        if (url === '/api/files') return json(Object.keys(tags).map((p) => ({ path: p, size: 1, modified: 1 })));
        if (url === '/api/playlists') return json({ playlists: [], rev: 0 });
        if (parsed.pathname === '/api/tags') {
          if (init?.method === 'POST') {
            const body = JSON.parse(String(init.body)).tags;
            written.tags.push([path!, body]);
            return json({ tags: { ...tags[path!], ...body }, hasArtwork: false });
          }
          return json({ tags: tags[path!], hasArtwork: false, duration: 200 });
        }
        if (parsed.pathname === '/api/lyrics' && init?.method === 'POST') {
          written.lrc.push([path!, JSON.parse(String(init.body)).lrc]);
          return json({}, 201);
        }
        if (parsed.pathname === '/api/lyrics') return new Response('{}', { status: 404 });
        if (url === '/api/lyrics-lookup') {
          const { title, duration } = JSON.parse(String(init!.body));
          const found = candidate({ durationMatches: duration === 200 });
          return json({ candidates: title === 'New' ? [found] : [], unavailable: false });
        }
        return new Response('{}', { status: 404 });
      }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('skips tracks with lyrics, saves an .lrc and the lyrics tag only after Save', async () => {
    render(<App />);
    await screen.findByRole('button', { name: 'Add files' });
    await userEvent.click(screen.getByRole('button', { name: 'Library' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Look up lyrics' }));
    await userEvent.click(screen.getByRole('button', { name: 'Look up 3 tracks' }));
    const lyricsList = await screen.findByRole('list', { name: 'Lyrics to save' });
    expect(within(lyricsList).getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByText(/Lyrics for 1 track\. 1 track skipped as having lyrics\./)).toBeTruthy();
    expect(screen.getByText('1 track without a sure match')).toBeTruthy();
    expect(written.lrc).toEqual([]);
    expect(written.tags).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 track' }));
    expect(await screen.findByText('Saved lyrics for 1 track.')).toBeTruthy();
    expect(written.lrc).toEqual([['new.mp3', '[00:01.00] Hello\n[00:05.00] World']]);
    expect(written.tags).toEqual([['new.mp3', { lyrics: 'Hello\nWorld' }]]);
  });
});
