// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppAlone from '../App';
import { newDraft, secondsOf, toDefinition, toDraft } from '../plugins/smart-playlists/lib/draft';
import { parseDefinition, type Definition } from '../plugins/smart-playlists/lib/rules';
import smartPlaylists from '../plugins/smart-playlists/page';

const jazz: Definition = {
  rules: [{ field: 'genre', op: 'is', value: 'Jazz' }],
  match: 'all',
  kind: 'audio',
  order: 'shuffle',
  desc: false,
  limit: 100,
  seed: 1,
};

describe('the rules as the form holds them', () => {
  it('come back from the form as they were', () => {
    const definition: Definition = {
      ...jazz,
      rules: [
        { field: 'genre', op: 'is', value: 'Jazz' },
        { field: 'artist', op: 'empty' },
        { field: 'length', op: 'between', value: [60, 210] },
        { field: 'year', op: 'atLeast', value: 1990 },
        { field: 'added', op: 'inLast', value: 30 },
        { field: 'edited', op: 'before', value: '2026-01-02' },
        { field: 'playlist', op: 'notIn', value: 'abc' },
      ],
    };
    expect(parseDefinition(toDefinition(toDraft(definition)))).toEqual(definition);
    expect(toDraft(definition).rules[2]).toMatchObject({ value: '1:00', to: '3:30' });
  });

  it('take a length as minutes and seconds, or minutes', () => {
    expect([secondsOf('3:30'), secondsOf('4'), secondsOf('1.5'), secondsOf(''), secondsOf('x')]).toEqual([210, 240, 90, -1, -1]);
  });

  it('leave it to the server to refuse what was not filled in', () => {
    expect(parseDefinition(toDefinition(newDraft(1)))).toBe('Give the genre rule a value');
    const year = { ...newDraft(1), rules: [{ field: 'year' as const, op: 'is', value: '', to: '' }] };
    expect(parseDefinition(toDefinition(year))).toBe('Give the year rule a number');
  });
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const posted: Record<string, unknown>[] = [];
let smart: Record<string, unknown>;

beforeEach(() => {
  localStorage.clear();
  posted.length = 0;
  smart = { s1: { definition: jazz, matched: 1 } };
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const { pathname } = new URL(url, 'http://app');
      if (pathname === '/api/health')
        return json({ ok: true, loggedIn: true, authRequired: false, downloadDir: '/downloads', plugins: {} });
      if (pathname === '/api/files') return json([{ path: 'a.mp3', size: 1, modified: 1 }]);
      if (pathname === '/api/playlists')
        return json({
          rev: 1,
          playlists: [
            { id: 's1', name: 'Jazz mix', items: ['a.mp3'] },
            { id: 'p1', name: 'Mine', items: [] },
          ],
        });
      if (pathname === '/api/smart-playlists') {
        const progress = { read: 1, total: 1, unreadable: 0, reading: false, broken: false };
        if (init?.method !== 'POST') return json({ playlists: smart, ...progress });
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        posted.push(body);
        if (body.op === 'preview') return json({ matched: 2, files: [{ path: 'a.mp3', title: 'Blue' }], ...progress });
        if (body.op === 'release') smart = {};
        return json({ id: 's1' });
      }
      return new Response('{}', { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = async (tab: string) => {
  render(<AppAlone plugins={[smartPlaylists]} />);
  await screen.findByRole('button', { name: 'Add files' });
  await userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: tab }));
};
const openPlaylists = async () => {
  await open('Library');
  await userEvent.click(await screen.findByRole('radio', { name: 'Playlists' }));
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('smart playlists in the Library', () => {
  it('are marked, say their rules, and offer no changes of their files', async () => {
    await openPlaylists();
    await screen.findByRole('img', { name: 'Smart playlist' }, { timeout: 3000 });
    await userEvent.click(button(/^Open Jazz mix, Smart playlist/));
    expect(button('Edit rules')).toBeTruthy();
    expect(button('Shuffle again')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add tracks' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove a from/ })).toBeNull();
    // The ordinary one beside it is as it was.
    await userEvent.click(button('All playlists'));
    await userEvent.click(button(/^Open Mine/));
    expect(button('Add tracks')).toBeTruthy();
  });

  it('are made with a form that says what the rules find', async () => {
    await openPlaylists();
    await userEvent.click(await screen.findByRole('button', { name: 'New playlist' }));
    await userEvent.click(await screen.findByRole('button', { name: 'New smart playlist' }, { timeout: 3000 }));
    await userEvent.type(screen.getByLabelText('Rule 1: value'), 'Soul');
    expect(await screen.findByText('2 files match')).toBeTruthy();
    expect(screen.getByText('Blue')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Smart playlist name'), 'Soul');
    await userEvent.click(button('Create smart playlist'));
    await waitFor(() => expect(screen.queryByLabelText('Smart playlist name')).toBeNull());
    expect(posted.find((p) => p.op === 'save')).toMatchObject({
      name: 'Soul',
      definition: { rules: [{ field: 'genre', op: 'contains', value: 'Soul' }], order: 'added', desc: true, limit: 100 },
    });
  });

  it('can start from a template, which fills in the rules and a name', async () => {
    await openPlaylists();
    await userEvent.click(await screen.findByRole('button', { name: 'New playlist' }));
    await userEvent.click(await screen.findByRole('button', { name: 'New smart playlist' }, { timeout: 3000 }));
    const start = screen.getByLabelText('Start from');
    const name = screen.getByLabelText<HTMLInputElement>('Smart playlist name');
    await userEvent.selectOptions(start, 'The 80s');
    expect(name.value).toBe('The 80s');
    expect(screen.getByLabelText<HTMLInputElement>('Rule 1: upper value').value).toBe('1989');
    // A suggested name goes with its template; a typed one stays.
    await userEvent.selectOptions(start, 'One genre');
    expect(name.value).toBe('');
    await userEvent.type(name, 'Evening');
    await userEvent.selectOptions(start, 'Listener favorites');
    expect(name.value).toBe('Evening');
    await userEvent.click(button('Create smart playlist'));
    await waitFor(() => expect(screen.queryByLabelText('Smart playlist name')).toBeNull());
    expect(posted.find((p) => p.op === 'save')).toMatchObject({
      name: 'Evening',
      definition: { rules: [{ field: 'likes', op: 'atLeast', value: 1 }], order: 'likes', desc: true },
    });
  });

  it('offers no template when rules are edited', async () => {
    await openPlaylists();
    await screen.findByRole('img', { name: 'Smart playlist' }, { timeout: 3000 });
    await userEvent.click(button(/^Open Jazz mix, Smart playlist/));
    await userEvent.click(button('Edit rules'));
    expect(screen.getByLabelText('Rule 1: value')).toBeTruthy();
    expect(screen.queryByLabelText('Start from')).toBeNull();
  });

  it('can be made ordinary, after asking', async () => {
    await openPlaylists();
    await screen.findByRole('img', { name: 'Smart playlist' }, { timeout: 3000 });
    await userEvent.click(button(/^Open Jazz mix, Smart playlist/));
    await userEvent.click(button('Make ordinary'));
    expect(posted.some((p) => p.op === 'release')).toBe(false);
    await userEvent.click(within(screen.getByText(/The rules are deleted/).parentElement!).getByRole('button', { name: 'Make ordinary' }));
    expect(await screen.findByRole('button', { name: 'Add tracks' })).toBeTruthy();
  });

  it('are left out of the playlists offered for a file in the Library', async () => {
    await open('Library');
    await userEvent.click(await screen.findByRole('button', { name: /playlist/i }));
    const offered = within(screen.getByRole('group', { name: 'Playlists for this file' }));
    await waitFor(() => expect(offered.queryByRole('button', { name: 'Jazz mix' })).toBeNull());
    expect(offered.getByRole('button', { name: 'Mine' })).toBeTruthy();
  });
});
