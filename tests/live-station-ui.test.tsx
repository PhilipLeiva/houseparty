// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY_FEEDBACK_MS } from '../components/CopyButton';
import LiveStation from '../components/LiveStation';
import type { PartyRoom } from '../hooks/useParty';
import type { Station } from '../hooks/useStation';
import type { PartyStatus } from '../lib/party';
import type { Playlist } from '../lib/playlists';
import type { StreamHealth } from '../lib/runner';

const station: Station = {
  status: {
    live: false,
    publicUrl: 'https://radio.example.com',
    port: 8002,
    pagePath: '/listen/abc/',
    path: '/abc/live.mp3',
    next: [],
  } as unknown as Station['status'],
  error: '',
  send: vi.fn(),
};

/** Without the room's data: the parts of the listeners are in listener-room.test.tsx. */
const noRoom: PartyRoom = { status: null, error: '', send: vi.fn() };
const onPlaylists = vi.fn();
const Radio = (given: { station: Station; playlists: Playlist[]; room?: PartyRoom }) => (
  <LiveStation room={noRoom} onPlaylists={onPlaylists} {...given} />
);

const stubClipboard = (writeText?: (text: string) => Promise<void>) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: writeText && { writeText } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  stubClipboard();
});

const click = async (name: RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const said = () =>
  screen
    .getAllByRole('status')
    .map((el) => el.textContent)
    .join('');

describe('crossfade', () => {
  it('is off at first, and one press sets it, on air or not', async () => {
    const status = { ...station.status!, crossfade: 0 };
    const view = render(<Radio station={{ ...station, status }} playlists={[]} />);
    const off = screen.getByRole('radio', { name: 'Off' }) as HTMLInputElement;
    expect(off.checked).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: '6 s of crossfade' }));
    });
    expect(station.send).toHaveBeenCalledWith({ action: 'crossfade', seconds: 6 });
    view.rerender(<Radio station={{ ...station, status: { ...status, live: true, crossfade: 6 } }} playlists={[]} />);
    expect((screen.getByRole('radio', { name: '6 s of crossfade' }) as HTMLInputElement).checked).toBe(true);
  });
});

describe('stream health', () => {
  const show = (health: StreamHealth) => {
    const status = { ...station.status!, live: true, name: 'Mix', title: 'Song', health };
    render(<Radio station={{ ...station, status }} playlists={[]} />);
  };
  const levels = [
    { name: 'High', listeners: 2 },
    { name: 'Medium', listeners: 0 },
    { name: 'Low', listeners: 1 },
  ];

  it('says that all is well, and who listens on a lower quality', () => {
    show({ state: 'good', ahead: 7.6, problems: [], levels });
    expect(said()).toBe('Stream is healthy'); // without the seconds, which would be read out again and again
    expect(screen.getByText(/8 s in hand/)).toBeTruthy();
    expect(screen.getByText(/1 on Low/).textContent).not.toMatch(/High|Medium/);
    expect(screen.queryByText(/problem/i)).toBeNull();
  });

  it('warns while it reconnects and lists what went wrong', () => {
    const problems = [
      { text: 'Lost the connection to the streaming server', times: 2, ago: 20 },
      { text: 'Skipped a file that hung: a.mp3', times: 1, ago: 600 },
    ];
    show({ state: 'down', ahead: null, problems, levels: [] });
    expect(said()).toMatch(/^Reconnecting/);
    expect(screen.queryByText(/in hand/)).toBeNull();
    expect(screen.getByText(/Last problem: Lost the connection/).textContent).toMatch(/just now/);
    const items = screen.getByRole('list', { name: /problems/i, hidden: true }).textContent;
    expect(items).toMatch(/2 times/);
    expect(items).toMatch(/a\.mp3 · 10 min ago/);
  });
});

describe('licence notice', () => {
  it.each([false, true])('tells the host that licences are theirs and the link is for invited people (live: %s)', (live) => {
    const status = { ...station.status!, live, name: 'Mix', title: 'Song' };
    render(<Radio station={{ ...station, status }} playlists={[]} />);
    const notice = screen.getByRole('note', { name: /music licences/i }).textContent;
    expect(notice).toMatch(/licences are up to you/);
    expect(notice).toMatch(/only to people you invite/);
    expect(notice).toMatch(/do not post or list it publicly/);
  });
});

describe('listen link', () => {
  it('opens the listener page in a new tab', () => {
    render(<Radio station={station} playlists={[]} />);
    const link = screen.getByRole('link', { name: /open listener page/i });
    expect(link.getAttribute('href')).toBe('https://radio.example.com/listen/abc/');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('confirms the copy on the button that was pressed, then goes back', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    render(<Radio station={station} playlists={[]} />);
    await click(/^copy link$/i);
    expect(writeText).toHaveBeenCalledWith('https://radio.example.com/listen/abc/');
    expect(said()).toBe('Listen link copied');
    expect(screen.getByRole('button', { name: /^copied$/i })).toBeTruthy();
    expect(screen.getByText('Copy audio link')).toBeTruthy();
    act(() => vi.advanceTimersByTime(COPY_FEEDBACK_MS));
    expect(said()).toBe('');
    expect(screen.getByRole('button', { name: /^copy link$/i })).toBeTruthy();
  });

  it('says when nothing was copied, as on a plain http address with no clipboard', async () => {
    stubClipboard();
    render(<Radio station={station} playlists={[]} />);
    fireEvent.click(screen.getByText('Link options'));
    await click(/copy audio link/i);
    expect(said()).toMatch(/could not copy/i);
    expect(screen.getByRole('button', { name: /not copied/i })).toBeTruthy();
  });

  it('asks before it makes a new link, then points at the new one', async () => {
    const send = vi.fn();
    const status = { ...station.status!, live: true, name: 'Mix', title: 'Song', listeners: 3 };
    const view = render(<Radio station={{ ...station, status, send }} playlists={[]} />);
    fireEvent.click(screen.getByText('Link options'));
    await click(/^new link$/i);
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Confirm a new link' }).textContent).toMatch(/cuts off all 3 people/);
    await click(/^keep this one$/i);
    expect(screen.queryByRole('group', { name: 'Confirm a new link' })).toBeNull();

    await click(/^new link$/i);
    await click(/^make a new link$/i);
    expect(send).toHaveBeenCalledWith({ action: 'newLink' });
    expect(screen.queryByText(/This is the new link/)).toBeNull(); // not before there is one
    view.rerender(<Radio station={{ ...station, status: { ...status, pagePath: '/listen/new/' }, send }} playlists={[]} />);
    expect(screen.getByText(/This is the new link/)).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Confirm a new link' })).toBeNull();
    const field = screen.getByRole('textbox', { name: 'Listen link' }) as HTMLInputElement;
    expect([field.value, document.activeElement]).toEqual(['https://radio.example.com/listen/new/', field]);
  });

  it('offers the share sheet where the browser has one, and says when the link works on this computer only', async () => {
    const view = render(<Radio station={station} playlists={[]} />);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.queryByText(/this computer only/)).toBeNull();
    view.unmount();
    const share = vi.fn(() => Promise.reject(new Error('closed')));
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    try {
      render(<Radio station={{ ...station, status: { ...station.status!, publicUrl: null } }} playlists={[]} />);
      await click(/^share$/i);
      expect(share).toHaveBeenCalledWith({ url: expect.stringMatching(/:8002\/listen\/abc\/$/) });
      expect(screen.getByText(/this computer only/)).toBeTruthy();
    } finally {
      delete (navigator as { share?: unknown }).share;
    }
  });
});

describe('going live', () => {
  const playlists = [
    { id: 'empty', name: 'Empty', items: [] },
    { id: 'a', name: 'Evening', items: ['one.mp3'] },
    { id: 'b', name: 'Road trip', items: ['two.mp3'] },
  ];

  it('starts the chosen playlist from one button, offering only playlists with songs', async () => {
    const send = vi.fn();
    render(<Radio station={{ ...station, send }} playlists={playlists} />);
    const picker = screen.getByRole('radiogroup', { name: 'Playlist to play' });
    expect(within(picker).getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Go live with Evening' })).toBeTruthy();
    fireEvent.click(within(picker).getByRole('radio', { name: /Road trip/ }));
    await click(/^go live with road trip$/i);
    expect(send).toHaveBeenCalledWith({ action: 'start', playlistId: 'b' });
  });

  it('plans a start with the playlist that is picked', async () => {
    const send = vi.fn();
    render(<Radio station={{ ...station, send }} playlists={playlists} />);
    fireEvent.click(screen.getByRole('radio', { name: /Road trip/ }));
    await click(/plan a start time/i);
    expect(screen.queryByRole('combobox')).toBeNull();
    await click(/^plan start$/i);
    expect(send).toHaveBeenCalledWith({ action: 'schedule', playlistId: 'b', at: expect.any(Number) });
  });

  it('shows the first playlists, and all of them on request', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, name: `List ${i}`, items: ['a.mp3'] }));
    render(<Radio station={station} playlists={many} />);
    expect(screen.getAllByRole('radio', { name: /^List/ })).toHaveLength(10);
    await click(/^show all 12$/i);
    expect(screen.getAllByRole('radio', { name: /^List/ })).toHaveLength(12);
  });

  it('leads to the playlists of the Library when none has songs', async () => {
    render(<Radio station={station} playlists={[playlists[0]]} />);
    expect(screen.queryByRole('button', { name: /^go live/i })).toBeNull();
    await click(/^go to playlists$/i);
    expect(onPlaylists).toHaveBeenCalled();
  });

  it('shows what is on air with Skip and Stop instead', () => {
    const status = { ...station.status!, live: true, name: 'Radio', title: 'Song', index: 0, count: 3, listeners: 2 };
    render(<Radio station={{ ...station, status }} playlists={playlists} />);
    expect(screen.getByRole('heading', { name: 'Song' })).toBeTruthy();
    expect(screen.getByText('1 of 3')).toBeTruthy(); // without the name "Radio", which says nothing
    expect(screen.getByText('2 listening')).toBeTruthy();
    expect(screen.getByRole('button', { name: /stop stream/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^go live/i })).toBeNull();
  });
});

describe('the track on air', () => {
  const next = [{ title: 'Later', artist: 'Bo', item: 'a/later song.mp3' }];
  const on = { ...station.status!, live: true, name: 'Mix', title: 'Song', artist: 'Ann', item: 'a/song.mp3', next };
  const show = (part: object) => render(<Radio station={{ ...station, status: { ...on, ...part } }} playlists={[]} />);
  const bar = () => screen.getByRole('progressbar', { name: 'Time in the track' });

  it('shows its artist and cover, and what is next with a cover each', () => {
    const { container } = show({});
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Up next' }).textContent).toBe('LaterBo');
    const covers = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(covers).toEqual(['/api/artwork?path=a%2Fsong.mp3', '/api/artwork?path=a%2Flater%20song.mp3']);
  });

  it('counts the time on between two answers, up to the end of the track', () => {
    show({ elapsed: 58, length: 60 });
    expect(bar().getAttribute('aria-valuetext')).toBe('0:58 of 1:00');
    act(() => vi.advanceTimersByTime(1000));
    expect(bar().getAttribute('aria-valuetext')).toBe('0:59 of 1:00');
    act(() => vi.advanceTimersByTime(9000));
    expect(bar().getAttribute('aria-valuetext')).toBe('1:00 of 1:00');
  });

  it('says so while listeners still hear the track before', () => {
    show({ elapsed: -5.2, length: 60 });
    expect(screen.getByText('Listeners hear it in 6 s')).toBeTruthy();
    expect(bar().getAttribute('aria-valuenow')).toBe('0');
  });
});

describe('choosing a track', () => {
  const playlists = [{ id: 'p', name: 'Mix', items: ['a/first.mp3', 'a/second.mp3'] }];
  const status = { ...station.status!, live: true, name: 'Mix', title: 'first', playlistId: 'p', item: 'a/first.mp3' };

  it('lists the tracks of the playlist on air, marks the one on and plays the one pressed', async () => {
    const send = vi.fn();
    render(<Radio station={{ ...station, status, send }} playlists={playlists} />);
    expect(screen.queryByRole('list', { name: 'Tracks to play now' })).toBeNull();
    await click(/choose track/i);
    const first = screen.getByRole('button', { name: /first/ });
    expect(first.getAttribute('aria-current')).toBe('true');
    expect(first.textContent).toContain('first\u00a0'); // the artist's line is there before the artist is known
    await click(/second/);
    expect(send).toHaveBeenCalledWith({ action: 'jump', item: 'a/second.mp3' });
  });

  it('is not offered off air, or when the playlist is gone', () => {
    render(<Radio station={{ ...station, status }} playlists={[]} />);
    expect(screen.queryByRole('button', { name: /choose track/i })).toBeNull();
  });
});

describe('changing the show', () => {
  const playlists = [
    { id: 'p', name: 'Mix', items: ['a.mp3'] },
    { id: 'q', name: 'Slow', items: ['b.mp3'] },
  ];
  const status = { ...station.status!, live: true, name: 'Mix', title: 'a', playlistId: 'p', item: 'a.mp3' };

  it('changes the playlist only once another is picked and confirmed', async () => {
    const send = vi.fn();
    render(<Radio station={{ ...station, status, send }} playlists={playlists} />);
    await click(/^change playlist$/i);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Pick another playlist' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Slow/ }));
    expect(send).not.toHaveBeenCalled();
    await click(/^change to slow$/i);
    expect(send).toHaveBeenCalledWith({ action: 'start', playlistId: 'q' });
    expect(screen.queryByRole('radiogroup', { name: 'Playlist to change to' })).toBeNull();
  });

  it('opens the playlist on air in the Library', async () => {
    render(<Radio station={{ ...station, status }} playlists={playlists} />);
    await click(/^edit the playlist on air$/i);
    expect(onPlaylists).toHaveBeenLastCalledWith('p');
  });
});

describe('the parts of a show on a small screen', () => {
  const status = { ...station.status!, live: true, name: 'Mix', title: 'a', item: 'a.mp3' };
  const message = (id: number, kind: 'person' | 'host') => ({ id, at: id, from: 'Ann', text: `m${id}`, kind });
  const room = (messages: PartyStatus['messages']): PartyRoom => ({
    status: {
      people: ['Ann'],
      guests: 1,
      messages,
      requests: [{ id: 9, at: 1, from: 'Ann', text: 'A song', state: 'waiting', item: 'b.mp3' }],
      settings: { chat: true, requests: true, upNext: true, ratings: true },
    },
    error: '',
    send: vi.fn(),
  });
  const show = (messages: PartyStatus['messages']) => <Radio station={{ ...station, status }} playlists={[]} room={room(messages)} />;

  it('counts waiting requests, and the messages of listeners since the chat was last in view', () => {
    const view = render(show([message(1, 'person')]));
    expect(screen.getByRole('radio', { name: 'Music, 1 new' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Chat' })).toBeTruthy(); // what was there already is not new
    view.rerender(show([message(1, 'person'), message(2, 'person'), message(3, 'host'), message(4, 'person')]));
    fireEvent.click(screen.getByRole('radio', { name: 'Chat, 2 new' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Setup' }));
    expect(screen.getByRole('radio', { name: 'Chat' })).toBeTruthy();
  });

  it('are all there off air while somebody waits, without the choice', () => {
    render(<Radio station={station} playlists={[]} room={room([])} />);
    expect(screen.queryByRole('radiogroup', { name: 'Part of the show' })).toBeNull();
    expect(screen.getByRole('list', { name: 'On the page now' }).textContent).toBe('Ann1 guest');
    expect(screen.getByText(/Go live to play a request/)).toBeTruthy();
  });
});
