// @vitest-environment jsdom
// The title font plugin: its list, its server part with Google played by the test, and the font on the title.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { nearestWeight, readChoice, readFavorites, readFonts, readSize, readSpacing } from '../plugins/title-font/lib/fonts';
import titleFont from '../plugins/title-font/page';
import { pluginFromEnv } from '../plugins/title-font/server';
import type { PluginHost } from '../server/plugin';

const family = (name: string, popularity: number, weights: string[], subsets = ['menu', 'latin']) => ({
  family: name,
  category: 'Display',
  subsets,
  popularity,
  fonts: Object.fromEntries(weights.map((w) => [w, {}])),
});
const LIST = {
  familyMetadataList: [
    family('Second Font', 2, ['400']),
    family('First Font', 1, ['700', '700i', '400', '900']),
    family('No Latin', 3, ['400'], ['menu', 'thai']),
    family('Libre Barcode 39', 4, ['400']),
    family('Only Italic', 5, ['400i']),
  ],
};
const FONTS = [
  { name: 'First Font', kind: 'Display', weights: [400, 700, 900] },
  { name: 'Second Font', kind: 'Display', weights: [400] },
];

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the list of fonts', () => {
  it('has what can write the title, the most used first', () => {
    expect(readFonts(LIST)).toEqual(FONTS);
    expect(() => readFonts({ error: 'no' })).toThrow();
  });

  it('gives the weight nearest to bold', () => {
    expect([nearestWeight([100, 400, 900]), nearestWeight([400]), nearestWeight([300, 700, 800])]).toEqual([900, 400, 700]);
  });

  it('takes only a whole choice from the settings', () => {
    expect(readChoice({ font: { name: 'First Font', weight: 700 } })).toEqual({ name: 'First Font', weight: 700 });
    for (const bad of [undefined, null, 3, {}, { font: null }, { font: { name: '', weight: 400 } }, { font: { name: 'A', weight: '400' } }])
      expect(readChoice(bad)).toBeUndefined();
  });
});

it('takes only a size and favorites that make sense from the settings', () => {
  expect([undefined, { size: 150 }, { size: 900 }, { size: '80' }].map(readSize)).toEqual([100, 150, 100, 100]);
  expect([null, { spacing: -10 }, { spacing: 51 }, { spacing: '5' }].map(readSpacing)).toEqual([0, -10, 0, 0]);
  expect([null, { favorites: 'A' }, { favorites: ['A', 3, 'A', '', 'B'] }].map(readFavorites)).toEqual([[], [], ['A', 'B']]);
});

describe('the server part', () => {
  const ask = async (address: string) => {
    const { handle } = pluginFromEnv().create({} as PluginHost);
    let status = 0;
    let body: unknown;
    const res = {
      writeHead: (code: number) => {
        status = code;
        return res;
      },
      setHeader: () => res,
      end: (data: unknown) => (body = data),
    };
    const url = new URL(address, 'http://localhost');
    const handled = await handle({ method: 'GET', url: address } as IncomingMessage, res as unknown as ServerResponse, url.pathname);
    return { handled, status, body };
  };
  const google = (css: string) =>
    vi.fn(async (url: string) => {
      if (url.includes('/metadata/')) return new Response(JSON.stringify(LIST));
      return url.includes('/css2') ? new Response(css) : new Response('the font');
    });

  it('fetches a font with only the letters of the title', async () => {
    const fetched = google('@font-face { src: url(https://fonts.gstatic.com/l/font?kit=x) }');
    vi.stubGlobal('fetch', fetched);
    const { status, body } = await ask('/api/title-font/file?name=First+Font&weight=900');
    expect([status, String(body)]).toEqual([200, 'the font']);
    expect(fetched.mock.calls.map(([url]) => url)).toEqual([
      'https://fonts.google.com/metadata/fonts',
      'https://fonts.googleapis.com/css2?family=First%20Font:wght@900&text=HouseParty',
      'https://fonts.gstatic.com/l/font?kit=x',
    ]);
  });

  it('asks for nothing that is not on the list, and follows no address elsewhere', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetched = google('@font-face { src: url(https://example.com/x) }');
    vi.stubGlobal('fetch', fetched);
    expect((await ask('/api/title-font/file?name=Other&weight=400')).status).toBe(404);
    expect((await ask('/api/title-font/file?name=First+Font&weight=123')).status).toBe(404);
    expect(fetched.mock.calls.every(([url]) => url.includes('/metadata/'))).toBe(true);
    expect((await ask('/api/title-font/file?name=First+Font&weight=400')).status).toBe(502);
    expect(fetched.mock.calls.some(([url]) => url.includes('example.com'))).toBe(false);
    expect((await ask('/api/other')).handled).toBe(false);
  });
});

it('puts the font picked in Settings on the title, and the original back', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'FontFace',
    class {
      load = async () => this;
    },
  );
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn() } });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/health') return json({ ok: true, authRequired: false, loggedIn: true, plugins: {} });
      if (url === '/api/title-font/fonts') return json({ fonts: FONTS });
      if (url.startsWith('/api/title-font/file'))
        return url.includes('First') ? new Response('font') : json({ error: 'Google is away' }, 502);
      return json({}, 404);
    }),
  );
  render(<App plugins={[titleFont]} />);
  const title = () => screen.getByRole('heading', { level: 1 }).firstElementChild as HTMLElement;
  await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
  await userEvent.click(screen.getByRole('button', { name: /Title font/ }));
  await userEvent.click(await screen.findByRole('radio', { name: 'First Font' }));
  await waitFor(() => expect(title().style.fontFamily).toContain('title First Font 700'));
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Weight' }), '900');
  await waitFor(() => expect(title().style.fontWeight).toBe('900'));

  await userEvent.click(screen.getByRole('radio', { name: 'Second Font' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Second Font: Google is away');
  expect(title().style.fontFamily).toBe('');

  await userEvent.click(screen.getByRole('button', { name: 'Original font' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('The original font')).toBeTruthy();

  // The size is kept with any font, the original too.
  fireEvent.change(screen.getByRole('slider', { name: 'Size' }), { target: { value: '150' } });
  expect(title().style.fontSize).toBe('1.5em');
  await userEvent.click(screen.getByRole('radio', { name: 'First Font' }));
  await waitFor(() => expect(title().style.fontFamily).toContain('First Font'));
  expect(title().style.fontSize).toBe('1.5em');
  await userEvent.click(screen.getByRole('button', { name: 'Reset size' }));
  expect(title().style.fontSize).not.toBe('1.5em');

  expect(title().style.letterSpacing).toBe('-0.025em');
  fireEvent.change(screen.getByRole('slider', { name: 'Spacing' }), { target: { value: '20' } });
  expect(parseFloat(title().style.letterSpacing)).toBeCloseTo(0.175);
  await userEvent.click(screen.getByRole('button', { name: 'Reset spacing' }));
  expect(title().style.letterSpacing).toBe('-0.025em');

  // A star does not pick the font.
  await userEvent.click(screen.getByRole('button', { name: 'Favorite: Second Font' }));
  expect(title().style.fontFamily).toContain('First Font');
  await userEvent.click(screen.getByRole('button', { name: 'Favorites (1)' }));
  expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['Second Font']);
  await userEvent.click(screen.getByRole('button', { name: 'Favorite: Second Font' }));
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByText(/No favorites yet/)).toBeTruthy();
});
