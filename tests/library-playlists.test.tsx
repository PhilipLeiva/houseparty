// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppAlone from '../App';
import { EMPTY_QUEUE, startShuffled } from '../lib/queue';
import smartPlaylists from '../plugins/smart-playlists/page';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let saved: { rev: number; playlists: { id: string; name: string; items: string[] }[] };
let withStore: boolean;

beforeEach(() => {
  localStorage.clear();
  withStore = true;
  saved = {
    rev: 1,
    playlists: [
      { id: 'p1', name: 'Mine', items: ['one.mp3', 'two.mp3'] },
      { id: 's1', name: 'Jazz mix', items: ['one.mp3'] },
    ],
  };
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const { pathname } = new URL(url, 'http://app');
      if (pathname === '/api/health')
        return json({ ok: true, loggedIn: true, authRequired: false, downloadDir: '/downloads', plugins: {} });
      if (pathname === '/api/files') return json(['one.mp3', 'two.mp3', 'three.mp3'].map((path) => ({ path, size: 1, modified: 1 })));
      if (pathname === '/api/playlists' && withStore) {
        if (init?.method === 'POST') saved = { ...(JSON.parse(String(init.body)) as typeof saved), rev: saved.rev + 1 };
        return json(saved);
      }
      if (pathname === '/api/smart-playlists') {
        const definition = {
          rules: [{ field: 'genre', op: 'is', value: 'Jazz' }],
          match: 'all',
          kind: 'audio',
          order: 'added',
          desc: true,
        };
        return json({ playlists: { s1: { definition, matched: 1 } }, read: 1, total: 1, unreadable: 0, reading: false, broken: false });
      }
      return new Response('{}', { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const openTab = (name: string) => userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name }));
const openLibrary = async () => {
  render(<AppAlone plugins={[smartPlaylists]} />);
  await screen.findByRole('button', { name: 'Add files' });
  await openTab('Library');
};
const openPlaylists = async () => {
  await openLibrary();
  await userEvent.click(await screen.findByRole('radio', { name: 'Playlists' }));
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('playlists in the Library', () => {
  it('are shown beside the tracks, open on a page, and stay open while another tab is visited', async () => {
    await openPlaylists();
    expect(screen.queryByRole('list', { name: 'Files' })).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Open Mine, 2 tracks' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Mine' }));
    expect(within(screen.getByRole('list', { name: 'Files in Mine' })).getAllByRole('listitem')).toHaveLength(2);

    await openTab('Party');
    await openTab('Library');
    expect(await screen.findByRole('heading', { name: 'Mine' })).toBeTruthy();

    await userEvent.click(button('All playlists'));
    expect(document.activeElement).toBe(button('Open Mine, 2 tracks'));
    await userEvent.click(screen.getByRole('radio', { name: 'Tracks' }));
    expect(screen.getByRole('list', { name: 'Files' })).toBeTruthy();
  });

  it('are made there, and offer the tracks to add at once', async () => {
    await openPlaylists();
    await userEvent.click(await screen.findByRole('button', { name: 'New playlist' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Playlist name' }), 'mine{Enter}');
    expect((await screen.findByRole('alert')).textContent).toMatch(/already exists/);
    await userEvent.clear(screen.getByRole('textbox', { name: 'Playlist name' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Playlist name' }), 'Road trip{Enter}');
    expect(await screen.findByRole('heading', { name: 'Road trip' })).toBeTruthy();
    await userEvent.click(screen.getByRole('checkbox', { name: /three/ }));
    await userEvent.click(button('Add 1 track'));
    await waitFor(() => expect(saved.playlists[2]).toMatchObject({ name: 'Road trip', items: ['three.mp3'] }));
  });

  it('are renamed, edited and deleted there', async () => {
    await openPlaylists();
    await userEvent.click(await screen.findByRole('button', { name: /^Open Mine/ }));
    await userEvent.click(button('Rename Mine'));
    const box = screen.getByRole('textbox', { name: 'New name for Mine' });
    await userEvent.clear(box);
    await userEvent.type(box, 'Ours{Enter}');
    expect(await screen.findByRole('heading', { name: 'Ours' })).toBeTruthy();
    await userEvent.click(button('Move two up in Ours'));
    await waitFor(() => expect(saved.playlists[0].items).toEqual(['two.mp3', 'one.mp3']));
    await userEvent.click(button('Remove one from Ours'));
    await waitFor(() => expect(saved.playlists[0].items).toEqual(['two.mp3']));

    await userEvent.click(button('Delete Ours'));
    expect(saved.playlists).toHaveLength(2);
    await userEvent.click(button('Delete'));
    expect(await screen.findByRole('button', { name: /^Open Jazz mix/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Open Ours/ })).toBeNull();
  });

  it('leave the files of a smart playlist to its rules', async () => {
    await openPlaylists();
    await userEvent.click(await screen.findByRole('button', { name: 'Open Jazz mix, Smart playlist, 1 track' }, { timeout: 3000 }));
    expect(button('Edit rules')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add tracks' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove one from/ })).toBeNull();
  });

  it('are not offered where none can be kept', async () => {
    withStore = false;
    await openLibrary();
    expect(await screen.findByRole('list', { name: 'Files' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('radio', { name: 'Playlists' })).toBeNull());
  });
});

describe('playing shuffled', () => {
  it('starts anywhere, keeps every track once, and can go back to the order', () => {
    const tracks = ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id, src: '', video: false }));
    const queue = startShuffled(EMPTY_QUEUE, tracks, () => 0.6);
    expect(queue.tracks[0].id).toBe('c');
    expect(queue.index).toBe(0);
    expect(queue.tracks.map((t) => t.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(queue.unshuffled).toBe(tracks);
    expect(startShuffled(EMPTY_QUEUE, [])).toBe(EMPTY_QUEUE);
  });
});
