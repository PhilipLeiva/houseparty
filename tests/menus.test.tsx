// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppAlone from '../App';
import type { PagePlugin } from '../lib/pagePlugin';
import { pagePlugins } from '../plugins/page';
import App from './fixtures/page';

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
const serve = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const { pathname } = new URL(url, 'http://app');
      if (pathname === '/api/health') return json({ ok: true, loggedIn: true, authRequired: false, downloadDir: '/music', plugins: {} });
      if (pathname === '/api/files') return json([]);
      if (pathname === '/api/uploads')
        return json({ entries: [{ id: '1', batch: 'b', at: 2, name: 'up.mp3', size: 5, status: 'added', path: 'up.mp3' }] });
      if (pathname === '/api/playlists') return json({ playlists: [], rev: 0 });
      return new Response('{}', { status: 404 });
    }),
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const menu = (tab: string) => within(screen.getByRole('navigation', { name: `${tab} menu` }));
/** Whether the window is a phone's: jsdom does no layout, so it has to be told. */
const width = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: !phone && query.includes('min-width'),
    addEventListener() {},
    removeEventListener() {},
  }));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  serve();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the menus of Settings and Help', () => {
  it('open on the page of the app, with a row for each plugin', async () => {
    width(false);
    render(<App />);
    await screen.findByRole('button', { name: 'Add files' });
    await userEvent.click(button('Settings'));
    expect(
      menu('Settings')
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-current')),
    ).toEqual(['page', ...pagePlugins.map(() => null)]);
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeTruthy();
    expect(screen.queryByLabelText('File names')).toBeNull();
    await userEvent.click(menu('Settings').getByRole('button', { name: /^Download/ }));
    expect(screen.getByRole('heading', { name: 'Download' })).toBeTruthy();
    for (const title of ['Downloads', 'Sign-in']) expect(screen.getByRole('region', { name: title })).toBeTruthy();
    expect(screen.queryByRole('radiogroup', { name: 'Theme' })).toBeNull();

    // Another screen starts at its own list, and so does coming back.
    await userEvent.click(button('Help'));
    expect(screen.getByRole('region', { name: 'How HouseParty works' })).toBeTruthy();
  });

  it('move the focus into the page on a phone, and back to its row', async () => {
    width(true);
    render(<App />);
    await userEvent.click(button('Help'));
    await userEvent.click(menu('Help').getByRole('button', { name: /^Download/ }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Download' }));
    await userEvent.click(button('All of Help'));
    expect(document.activeElement).toBe(menu('Help').getByRole('button', { name: /^Download/ }));
  });

  it('lead from "Setup required" straight to the help of the plugin', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Setup required' }));
    expect(screen.getByRole('region', { name: 'Set up your computer' })).toBeTruthy();
  });

  it('reset only their own settings', async () => {
    render(<App />);
    const stored = () => JSON.parse(localStorage.getItem('houseparty-settings')!);
    await userEvent.click(button('Settings'));
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    await userEvent.click(menu('Settings').getByRole('button', { name: /^Download/ }));
    await userEvent.type(screen.getByLabelText('Browser identity (user agent)'), 'Me/1');
    await userEvent.click(menu('Settings').getByRole('button', { name: /^HouseParty/ }));
    await userEvent.click(button('Reset HouseParty settings'));
    await userEvent.click(button(/confirm/));
    await waitFor(() => expect(stored().app.theme).toBe('system'));
    expect(stored().plugins.download.config.userAgent).toBe('Me/1');
  });
});

describe('the page without a plugin', () => {
  it('opens on the Library, and names nothing about downloading', async () => {
    const { container } = render(<AppAlone />);
    await screen.findByText('Your library is empty');
    expect(
      within(screen.getByRole('navigation', { name: 'Main' }))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Library', 'Party']);
    const seen = [container.textContent];
    for (const tab of ['Settings', 'Help', 'Party']) {
      await userEvent.click(button(tab));
      expect(screen.queryByRole('navigation', { name: `${tab} menu` })).toBeNull();
      if (tab === 'Help') expect(screen.getByText(/No plugins are installed/)).toBeTruthy();
      // Only the offer to add it names it.
      if (tab === 'Settings') screen.getByRole('region', { name: 'Plugins' }).remove();
      seen.push(container.textContent);
    }
    expect(seen.join(' ')).not.toMatch(/yt-dlp|download|youtube|setup required/i);
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).not.toContainEqual(expect.stringMatching(/api\/(jobs|history|cookies)/));
  });

  it('says in Settings how to add it, and no longer once it is there', async () => {
    const { unmount } = render(<AppAlone />);
    await userEvent.click(button('Settings'));
    const offer = within(screen.getByRole('region', { name: 'Plugins' }));
    expect(offer.getByRole('heading', { name: /Download.*not installed/ })).toBeTruthy();
    expect(offer.getByText('PLUGINS=download')).toBeTruthy();
    expect(offer.getByRole('heading', { name: /Smart playlists.*not installed/ })).toBeTruthy();
    expect(offer.getByText('PLUGINS=smart-playlists')).toBeTruthy();
    expect(offer.getAllByText('docker compose up --build -d')).toHaveLength(2);
    unmount();
    render(<App />);
    await userEvent.click(button('Settings'));
    expect(screen.queryByText('PLUGINS=download')).toBeNull();
  });

  it('has a history of the uploads alone', async () => {
    render(<AppAlone />);
    await screen.findByText('Your library is empty');
    await userEvent.click(button('History'));
    expect(await screen.findByText('up.mp3')).toBeTruthy();
    expect(screen.getAllByRole('radio').map((r) => r.closest('label')!.textContent)).toEqual(['All 1', 'Failed 0']);
  });

  it('without a container either, asks for no setup and still shows every screen', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<AppAlone />);
    expect(await screen.findByRole('region', { name: 'Your files' })).toBeTruthy();
    expect(screen.queryByText('Setup required')).toBeNull();
    await userEvent.click(button('History'));
    expect(await screen.findByText('Nothing yet.')).toBeTruthy();
  });
});

it('shows a plugin by its contract alone, and gives it its own part of the settings', async () => {
  localStorage.setItem('houseparty-settings', JSON.stringify({ app: {}, plugins: { notes: { n: 1 }, other: { n: 9 } } }));
  const notes: PagePlugin = {
    id: 'notes',
    name: 'Notes',
    usePage: ({ settings, saveSettings }) => ({
      Icon: () => null,
      library: {
        label: 'Notes',
        hint: 'or write some',
        open: true,
        toggle: () => undefined,
        changes: null,
        content: (
          <button onClick={() => saveSettings((s) => ({ n: (s as { n: number }).n + 1 }))}>n is {(settings as { n: number }).n}</button>
        ),
      },
      settings: { summary: 'One', content: 'Notes settings' },
      help: { summary: 'Two', content: 'Notes help' },
    }),
  };
  render(<AppAlone plugins={[notes]} />);
  await userEvent.click(await screen.findByRole('button', { name: 'n is 1' }));
  expect(button('n is 2')).toBeTruthy();
  await waitFor(() =>
    expect(JSON.parse(localStorage.getItem('houseparty-settings')!).plugins).toEqual({ notes: { n: 2 }, other: { n: 9 } }),
  );
  await userEvent.click(button('Help'));
  await userEvent.click(menu('Help').getByRole('button', { name: /^Notes/ }));
  expect(screen.getByText('Notes help')).toBeTruthy();
});

const quiet: PagePlugin = {
  id: 'quiet',
  name: 'Quiet',
  usePage: () => ({
    Icon: () => null,
    settings: { summary: 'Three', content: 'Quiet settings' },
    help: { summary: 'Four', content: 'Quiet help' },
  }),
};
const mainTabs = () =>
  within(screen.getByRole('navigation', { name: 'Main' }))
    .getAllByRole('button')
    .map((b) => b.textContent);

it('gives a plugin with nothing for the Library its menus alone', async () => {
  render(<AppAlone plugins={[quiet]} />);
  expect(mainTabs()).toEqual(['Library', 'Party']);
  expect(button('Library').getAttribute('aria-current')).toBe('page');
  await userEvent.click(button('Settings'));
  await userEvent.click(menu('Settings').getByRole('button', { name: /^Quiet/ }));
  expect(screen.getByText('Quiet settings')).toBeTruthy();
  await userEvent.click(button('Settings'));
  expect(button('Library').getAttribute('aria-current')).toBe('page');
});

it('gives no plugin a tab, and keeps what the others need when adding one', async () => {
  const [download] = pagePlugins;
  render(<AppAlone plugins={[quiet, download]} />);
  expect(mainTabs()).toEqual(['Library', 'Party']);
  // One button, closed, is all that it adds to the Library.
  expect((await screen.findAllByRole('button', { name: 'Download' }))[0].getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('textbox', { name: 'Media URL' })).toBeNull();
  cleanup();
  render(<AppAlone plugins={[quiet]} />);
  await userEvent.click(button('Settings'));
  await userEvent.click(menu('Settings').getByRole('button', { name: /^HouseParty/ }));
  expect(screen.getByText('PLUGINS=quiet,download')).toBeTruthy();
});
