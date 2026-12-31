// @vitest-environment jsdom
// The Library player across a restart of the server and a reload of the page.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlayerBar from '../components/PlayerBar';
import { trackFromFile, usePlayer } from '../hooks/usePlayer';
import { CONVERTING_KEY, loadPlace, loadQueue, PLACE_KEY, QUEUE_KEY, saveQueue } from '../lib/queueStore';
import { breaks } from './breaks';

const Harness = ({ files = ['a/one.mp3', 'a/two.mp3'] }) => {
  const player = usePlayer();
  return (
    <>
      <button onClick={() => player.play(files.map(trackFromFile), 0)}>start</button>
      <button onClick={() => player.jump(player.queue.index)}>again</button>
      <PlayerBar player={player} />
    </>
  );
};
const media = () => document.querySelector<HTMLMediaElement>('audio, video')!;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** The file answers with this; there are no tags or lyrics to be had. */
const server = (media: () => number) =>
  vi.fn(async (url: string) => (String(url).startsWith('/api/media') ? json({}, media()) : json({}, 404)));
/** jsdom has no media: what the element would say of itself. */
const pretend = (el: HTMLMediaElement, values: { currentTime?: number; duration?: number; readyState?: number }) => {
  for (const [name, value] of Object.entries(values)) Object.defineProperty(el, name, { configurable: true, writable: true, value });
};

let load: ReturnType<typeof vi.spyOn>;
let play: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
  play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('a server that is away', () => {
  it('waits, then loads the file again and goes on at the same second', async () => {
    let up = false;
    vi.stubGlobal(
      'fetch',
      server(() => {
        if (!up) throw new TypeError('Failed to fetch');
        return 206;
      }),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    const el = media();
    pretend(el, { currentTime: 42, duration: 200 });
    fireEvent.play(el);
    fireEvent.error(el);
    expect((await screen.findByRole('status')).textContent).toMatch(/Cannot reach HouseParty/);
    expect(screen.queryByText(/cannot play/)).toBeNull();
    expect(load).not.toHaveBeenCalled();

    up = true;
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(el.autoplay).toBe(true);
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    pretend(el, { currentTime: 0 });
    fireEvent.loadedMetadata(el);
    expect(el.currentTime).toBe(42);
  });

  it('goes on playing although the browser pauses as it gives up', async () => {
    vi.stubGlobal(
      'fetch',
      server(() => 206),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    pretend(media(), { readyState: 1 });
    fireEvent.play(media());
    Object.defineProperty(media(), 'error', { configurable: true, value: { code: 2 } });
    fireEvent.error(media());
    fireEvent.pause(media());
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    expect(media().autoplay).toBe(true);
  });

  it('notices a server that is gone while the browser still waits for it', async () => {
    vi.stubGlobal(
      'fetch',
      server(() => 502),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    pretend(media(), { readyState: 1 });
    fireEvent.waiting(media());
    expect((await screen.findByRole('status', undefined, { timeout: 7000 })).textContent).toMatch(/Cannot reach/);
  }, 10_000);

  it('stays paused if it was paused', async () => {
    vi.stubGlobal(
      'fetch',
      server(() => 206),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    pretend(media(), { readyState: 4 });
    fireEvent.play(media());
    fireEvent.pause(media());
    fireEvent.error(media());
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    expect(media().autoplay).toBe(false);
  });

  it.each([
    [401, /signed out/i],
    [404, /no longer in the library/],
    [502, /Cannot reach/],
  ])('says what a %i means', async (status, text) => {
    vi.stubGlobal(
      'fetch',
      server(() => status),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    fireEvent.error(media());
    expect((await screen.findByRole('status')).textContent).toMatch(text);
  });
});

describe('a reload of the page', () => {
  it('brings the queue back, paused at the same second, and plays it when asked', async () => {
    vi.stubGlobal(
      'fetch',
      server(() => 404),
    );
    const first = render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    pretend(media(), { currentTime: 37, duration: 200 });
    window.dispatchEvent(new Event('pagehide'));
    first.unmount();

    render(<Harness />);
    const el = media();
    expect(el.getAttribute('src')).toBe('/api/media?path=a%2Fone.mp3');
    expect(el.autoplay).toBe(false);
    pretend(el, { currentTime: 0, duration: 200 });
    fireEvent.loadedMetadata(el);
    expect(el.currentTime).toBe(37);
    expect(play).not.toHaveBeenCalled();

    await userEvent.click(screen.getByText('again'));
    expect(play).toHaveBeenCalled();
  });

  it('forgets a queue that was cleared', async () => {
    vi.stubGlobal(
      'fetch',
      server(() => 404),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(screen.getByRole('button', { name: /^Queue/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear queue' }));
    expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
    expect(localStorage.getItem(PLACE_KEY)).toBeNull();
  });

  it('keeps library files only, with the order from before a shuffle', () => {
    const [a, b, c] = ['a.mp3', 'b.mp3', 'c.mp3'].map(trackFromFile);
    const here = { id: 'x', title: 'x', src: 'blob:x', video: false };
    saveQueue({ tracks: [c, here, a, b], index: 2, unshuffled: [a, b, c, here] }, 'all');
    const back = loadQueue(trackFromFile)!;
    expect(back.queue.tracks.map((t) => t.id)).toEqual(['c.mp3', 'a.mp3', 'b.mp3']);
    expect(back.queue.index).toBe(1);
    expect(back.queue.unshuffled!.map((t) => t.id)).toEqual(['a.mp3', 'b.mp3', 'c.mp3']);
    expect(back.repeat).toBe('all');
    localStorage.setItem(QUEUE_KEY, '{"files":[1]}');
    expect(loadQueue(trackFromFile)).toBeNull();
    expect(loadPlace('a.mp3')).toBe(0);
  });
});

describe('a conversion that was cut off', () => {
  it('is asked for again when the server has forgotten it', async () => {
    const calls: string[] = [];
    const answers = [
      () => json({ state: 'running', percent: 30 }),
      () => {
        throw new TypeError('Failed to fetch');
      },
      () => json({ state: 'none', percent: 0 }),
      () => json({ state: 'done', percent: 100 }),
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).startsWith('/api/media')) return json({}, 206);
        if (!String(url).startsWith('/api/convert') || !init?.method) return json({}, 404);
        // The look for an earlier conversion, before any was asked for.
        if (init.method === 'GET' && !calls.length) return json({ state: 'none', percent: 0 });
        calls.push(init.method);
        return answers.shift()!();
      }),
    );
    render(<Harness files={['clip.mkv']} />);
    await userEvent.click(screen.getByText('start'));
    await breaks(media);
    await userEvent.click(await screen.findByRole('button', { name: 'Play anyway' }));
    expect(localStorage.getItem(CONVERTING_KEY)).toBe('"clip.mkv"');
    expect(await screen.findByText(/Converting goes on when the server is back/, undefined, { timeout: 4000 })).toBeTruthy();
    await vi.waitFor(() => expect(media().getAttribute('src')).toMatch(/&as=mp4$/), { timeout: 5000 });
    expect(calls).toEqual(['POST', 'GET', 'GET', 'POST']);
    expect(localStorage.getItem(CONVERTING_KEY)).toBeNull();
  }, 15_000);

  it('starts again by itself after a reload', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).startsWith('/api/media')) return json({}, 206);
        if (!String(url).startsWith('/api/convert')) return json({}, 404);
        calls.push(init!.method!);
        return json({ state: 'done', percent: 100 });
      }),
    );
    localStorage.setItem(CONVERTING_KEY, '"clip.mkv"');
    render(<Harness files={['clip.mkv']} />);
    await userEvent.click(screen.getByText('start'));
    await breaks(media);
    await vi.waitFor(() => expect(media().getAttribute('src')).toMatch(/&as=mp4$/));
    expect(calls).toEqual(['POST']);

    // The copy goes on where it was too, when the server goes away under it.
    const before = load.mock.calls.length;
    pretend(media(), { currentTime: 90, duration: 200 });
    fireEvent.error(media());
    await vi.waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(before));
    pretend(media(), { currentTime: 0 });
    fireEvent.loadedMetadata(media());
    expect(media().currentTime).toBe(90);
  });
});
