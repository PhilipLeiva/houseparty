// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ListenerRoom from '../components/ListenerRoom';
import type { PartyStatus, SongRequest } from '../lib/party';

afterEach(cleanup);

const asked: SongRequest = { id: 7, at: 1, from: 'Ann', text: 'A song', state: 'waiting', item: 'a.mp3' };
const show = (requests: SongRequest[] = [], live = true, onAir = '') => {
  const status: PartyStatus = {
    people: [],
    guests: 0,
    messages: [],
    requests,
    settings: { chat: false, requests: true, upNext: true, ratings: true },
  };
  const send = vi.fn(async () => true);
  render(<ListenerRoom room={{ status, error: '', send }} live={live} onAir={onAir} />);
  return send;
};

it('lets the host play a requested track next, or decline it', () => {
  const send = show([asked]);
  expect(screen.getByRole('heading', { name: 'Requests 1' })).toBeTruthy();
  expect(screen.getByLabelText(/Take song requests/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Play next' }));
  expect(send).toHaveBeenCalledWith({ action: 'approve', id: 7 });
  fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
  expect(send).toHaveBeenCalledWith({ action: 'decline', id: 7 });
});

it.each([
  ['off air', false, ''],
  ['for the track on air', true, 'a.mp3'],
])('holds Play next back %s, and says why', (_, live, onAir) => {
  show([asked], live, onAir);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Play next' }).disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Decline' }).disabled).toBe(false);
  expect(screen.getByText(live ? /On air now/ : /Go live to play/)).toBeTruthy();
});
