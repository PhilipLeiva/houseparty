// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

const KEY = 'correct horse';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let signedIn = false;
/** What POST /api/login does instead of answering. */
let loginFails = false;
const asked: string[] = [];

beforeEach(() => {
  localStorage.clear();
  signedIn = false;
  loginFails = false;
  asked.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const { pathname } = new URL(url, 'http://app');
      asked.push(pathname);
      if (pathname === '/api/health')
        return json(
          signedIn
            ? { ok: true, authRequired: true, loggedIn: true, hostDownloadDir: 'D:/Music', plugins: {} }
            : { ok: true, authRequired: true, loggedIn: false },
        );
      if (pathname === '/api/login') {
        if (loginFails) throw new TypeError('Failed to fetch');
        signedIn = JSON.parse(String(init?.body)).token === KEY;
        return signedIn ? json({ ok: true }) : json({ error: 'That access key is not right.' }, 401);
      }
      if (pathname === '/api/logout') {
        signedIn = false;
        return json({ ok: true });
      }
      if (pathname === '/api/files') return json([]);
      if (pathname === '/api/playlists') return json({ playlists: [], rev: 0 });
      if (pathname === '/api/uploads') return json({ entries: [] });
      return new Response('{}', { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const field = () => screen.getByLabelText<HTMLInputElement>('Access key');

describe('signing in', () => {
  it('is asked for on every tab with protected content, but not in Settings and Help', async () => {
    render(<App />);
    await screen.findByLabelText('Access key');
    for (const tab of ['Party', 'History', 'Library']) {
      await press(tab);
      expect(field()).toBeTruthy();
    }
    await press('Settings');
    expect(screen.queryByLabelText('Access key')).toBeNull();
    expect(screen.getByText('Waiting for you to sign in')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    await press('Help');
    expect(screen.getByText(/Sign in on the Library tab/)).toBeTruthy();
    expect(asked.filter((path) => path !== '/api/health')).toEqual([]);
  });

  it('says what went wrong, clears that on typing, and opens the library with the right key', async () => {
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Access key'), 'wrong');
    await press('Sign in');
    expect((await screen.findByRole('alert')).textContent).toBe('That access key is not right.');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(field().value).toBe('wrong');

    await userEvent.clear(field());
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.type(field(), `${KEY}{Enter}`);
    expect(await screen.findByRole('button', { name: 'Add files' })).toBeTruthy();
    expect(screen.queryByLabelText('Access key')).toBeNull();
  });

  it('can be tried again when the server does not answer', async () => {
    loginFails = true;
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Access key'), KEY);
    await press('Sign in');
    expect((await screen.findByRole('alert')).textContent).toContain('did not answer');
    loginFails = false;
    await press('Sign in');
    expect(await screen.findByRole('button', { name: 'Add files' })).toBeTruthy();
  });

  it('shows and hides the key', async () => {
    render(<App />);
    expect((await screen.findByLabelText<HTMLInputElement>('Access key')).type).toBe('password');
    await press('Show access key');
    expect(field().type).toBe('text');
    await press('Hide access key');
    expect(field().type).toBe('password');
  });

  it('is undone in Settings, which also says what the page is connected to', async () => {
    signedIn = true;
    render(<App />);
    await screen.findByRole('button', { name: 'Add files' });
    await press('Settings');
    const connection = within(screen.getByRole('region', { name: 'Connection' }));
    expect(connection.getByText('Connected')).toBeTruthy();
    expect(connection.getByText('D:/Music')).toBeTruthy();
    await press('Sign out');
    expect(await screen.findByText('Waiting for you to sign in')).toBeTruthy();
    await press('Library');
    expect(field()).toBeTruthy();
  });
});
