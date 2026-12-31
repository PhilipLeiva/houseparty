// A file the browser cannot play: the player asks the server, loads it once more and gives up when that fails too.
import { fireEvent } from '@testing-library/react';
import { expect, vi } from 'vitest';

export const breaks = async (media: () => HTMLMediaElement) => {
  const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
  const before = load.mock.calls.length;
  fireEvent.error(media());
  await vi.waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(before));
  fireEvent.error(media());
};
